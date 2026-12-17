from django.core.exceptions import ValidationError
from django.db import models, transaction
from django.db.models.lookups import Exact
from django.db.models.sql.where import WhereNode

from core.text import josa
from core.constants.soft_delete import MODE_ALL, MODE_DELETED, MODES_INCLUDING_DELETED


def _is_alive_leaf(node, alias) -> bool:
    return (
        isinstance(node, Exact)
        and getattr(node.lhs, "alias", None) == alias
        and getattr(getattr(node.lhs, "target", None), "name", None) == "is_deleted"
        and node.rhs is False
    )


def _strip_alive(where: WhereNode, alias) -> None:
    kept = []
    for child in where.children:
        if isinstance(child, WhereNode):
            _strip_alive(child, alias)
            kept.append(child)
        elif not _is_alive_leaf(child, alias):
            kept.append(child)
    where.children = kept


def _target_values(model, relation, pks: list) -> list:
    attname = relation.field.target_field.attname
    if attname == model._meta.pk.attname:
        return pks
    return list(model._base_manager.filter(pk__in=pks).values_list(attname, flat=True))


def _protecting_rows(model, relation, values: list) -> None:
    users = _live_rows(model).filter(**{f"{relation.field.name}__in": values})
    if users.exists():
        name = str(model._meta.verbose_name)
        raise models.ProtectedError(f"{name}{josa(name, '이/가')} 쓰고 있어 지울 수 없습니다.", set(users[:10]))


class SoftDeleteQuerySet(models.QuerySet):
    def _without_alive_filter(self):
        clone = self.all()
        _strip_alive(clone.query.where, clone.query.get_initial_alias())
        return clone

    def for_mode(self, mode):
        if mode == MODE_DELETED:
            return self._without_alive_filter().deleted()
        if mode == MODE_ALL:
            return self._without_alive_filter()
        return self.all()

    def reference_for_mode(self, mode):
        if mode in MODES_INCLUDING_DELETED:
            return self._without_alive_filter()
        return self.all()

    def alive(self):
        return self.filter(is_deleted=False)

    def deleted(self):
        return self.filter(is_deleted=True)

    def delete(self):
        with transaction.atomic(using=self.db):
            return self._soft_delete()

    def _soft_delete(self):
        pks = list(self.filter(is_deleted=False).values_list("pk", flat=True))
        if not pks:
            return 0, {self.model._meta.label: 0}
        relations = [
            r for r in self.model._meta.related_objects
            if (r.one_to_many or r.one_to_one) and not r.many_to_many
        ]
        for relation in relations:
            if relation.on_delete in (models.PROTECT, models.RESTRICT):
                _protecting_rows(relation.related_model, relation, _target_values(self.model, relation, pks))
        cascades = [
            (relation, _target_values(self.model, relation, pks)) for relation in relations
            if relation.on_delete is models.CASCADE
            and isinstance(getattr(relation.related_model, "objects", None), SoftDeleteManager)
        ]
        count = self.model._base_manager.filter(pk__in=pks).update(is_deleted=True)
        for relation, values in cascades:
            relation.related_model.objects.filter(**{f"{relation.field.name}__in": values}).delete()
        return count, {self.model._meta.label: count}

    def hard_delete(self):
        return super().delete()

def _live_rows(model):
    manager = getattr(model, "objects", None)
    return manager.all() if isinstance(manager, SoftDeleteManager) else model._base_manager.all()


class SoftDeleteManager(models.Manager):
    def get_queryset(self):
        return SoftDeleteQuerySet(self.model, using=self._db).alive()

    def all_with_deleted(self):
        return SoftDeleteQuerySet(self.model, using=self._db)

    def deleted_only(self):
        return SoftDeleteQuerySet(self.model, using=self._db).deleted()

    def for_mode(self, mode):
        if mode == MODE_DELETED:
            return self.deleted_only()
        if mode == MODE_ALL:
            return self.all_with_deleted()
        return self.all()

    def reference_for_mode(self, mode):
        if mode in MODES_INCLUDING_DELETED:
            return self.all_with_deleted()
        return self.all()


class SoftDeleteModel(models.Model):
    is_deleted = models.BooleanField(default=False)

    objects = SoftDeleteManager()

    class Meta:
        abstract = True

    LIVE_PARENT_RULES = (models.CASCADE, models.PROTECT, models.RESTRICT)

    @classmethod
    def from_db(cls, db, field_names, values):
        instance = super().from_db(db, field_names, values)
        instance._loaded_links = {
            f.attname: getattr(instance, f.attname, None) for f in cls._meta.concrete_fields if f.is_relation
        }
        return instance

    def _changed_parent_links(self):
        loaded = getattr(self, "_loaded_links", None)
        for field in self._meta.concrete_fields:
            if not (field.is_relation and (field.many_to_one or field.one_to_one)):
                continue
            if field.remote_field.on_delete not in self.LIVE_PARENT_RULES:
                continue
            if not isinstance(getattr(field.related_model, "objects", None), SoftDeleteManager):
                continue
            value = getattr(self, field.attname)
            if value is None or (loaded is not None and loaded.get(field.attname) == value):
                continue
            yield field, value

    def _require_live_parents(self):
        for field, value in self._changed_parent_links():
            parent = field.related_model._base_manager.select_for_update()
            if not parent.filter(**{field.target_field.attname: value, "is_deleted": False}).exists():
                raise ValidationError({field.name: "삭제된 대상에는 연결할 수 없습니다."})

    def save(self, *args, **kwargs):
        with transaction.atomic(using=kwargs.get("using")):
            if not self.is_deleted:
                self._require_live_parents()
            super().save(*args, **kwargs)
        self._loaded_links = {
            f.attname: getattr(self, f.attname, None) for f in self._meta.concrete_fields if f.is_relation
        }

    def delete(self, using=None, keep_parents=False):
        type(self).objects.all_with_deleted().filter(pk=self.pk).delete()
        self.is_deleted = True

    def hard_delete(self, using=None, keep_parents=False):
        return super().delete(using=using, keep_parents=keep_parents)
