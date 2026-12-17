from unittest import mock, skipUnless

from django.db import connection
from django.db.models import Count, ProtectedError, QuerySet
from django.test import TransactionTestCase, override_settings
from rest_framework.exceptions import ValidationError
from rest_framework.test import APIClient

from core.models.audit import AuditEntry
from sample.models import Category, Item, ItemNote
from sample.tests.helpers import SampleCase, person

ITEMS = "/api/sample/items/"
CATEGORIES = "/api/sample/categories/"


class FailedWritesRollBackTest(TransactionTestCase):
    def setUp(self):
        self.editor = person("rb-editor", "role_a")
        self.category = Category.objects.create(code="rb", name="롤백")
        self.client = APIClient()
        self.client.force_authenticate(self.editor)
        self.client.raise_request_exception = False

    def half_done(self, error):
        def perform_create(view, serializer):
            item = serializer.save(owner=view.request.user, created_by=view.request.user.pk)
            ItemNote.objects.create(item=item, body="반쯤")
            raise error
        return perform_create

    def test_validation_error_rolls_back(self):
        from sample.views import ItemViewSet

        with mock.patch.object(ItemViewSet, "perform_create", self.half_done(ValidationError("멈춤"))):
            res = self.client.post(ITEMS, {"title": "x", "category": self.category.pk}, format="json")

        self.assertEqual(res.status_code, 400)
        self.assertEqual((Item.objects.count(), ItemNote.objects.count()), (0, 0))

    def test_server_error_rolls_back(self):
        from sample.views import ItemViewSet

        with mock.patch.object(ItemViewSet, "perform_create", self.half_done(RuntimeError("멈춤"))):
            res = self.client.post(ITEMS, {"title": "x", "category": self.category.pk}, format="json")

        self.assertEqual(res.status_code, 500)
        self.assertEqual(Item.objects.count(), 0)

    def test_unlocked_viewsets_roll_back_too(self):
        from sample.views import CategoryViewSet

        def perform_create(view, serializer):
            serializer.save()
            raise ValidationError("멈춤")

        with mock.patch.object(CategoryViewSet, "perform_create", perform_create):
            res = self.client.post(CATEGORIES, {"code": "c2", "name": "둘"}, format="json")

        self.assertEqual(res.status_code, 400)
        self.assertFalse(Category.objects.filter(code="c2").exists())

    @skipUnless(connection.vendor == "postgresql", "PostgreSQL 에서만 행 잠금이 실제로 걸린다")
    def test_locked_patch_works_with_an_annotated_queryset(self):
        from sample.views import ItemViewSet

        item = Item.objects.create(title="t", category=self.category, owner=self.editor, created_by=self.editor.pk)
        annotated = Item.objects.annotate(note_count=Count("notes")).distinct()

        with mock.patch.object(ItemViewSet, "queryset", annotated):
            res = self.client.patch(f"{ITEMS}{item.pk}/", {"title": "바뀜"}, format="json")

        self.assertEqual(res.status_code, 200, res.data)


class SaveComputedFieldsTest(SampleCase):
    def test_fields_set_inside_model_save_survive_a_patch(self):
        item = self.make_item()
        original = Item.save

        def save(instance, *args, **kwargs):
            instance.body = f"derived-{instance.title}"
            return original(instance, *args, **kwargs)

        with mock.patch.object(Item, "save", save):
            res = self.as_user(self.editor).patch(f"{ITEMS}{item.pk}/", {"title": "new"}, format="json")

        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(Item.objects.get(pk=item.pk).body, "derived-new")

    def test_writes_lock_the_row_by_default(self):
        from core.views.common import BaseCommonViewSet

        self.assertTrue(BaseCommonViewSet.lock_on_write)

    def test_the_lock_query_has_no_joins_or_grouping(self):
        item = self.make_item()
        seen = []
        original = QuerySet.select_for_update

        def spy(qs, *args, **kwargs):
            locked = original(qs, *args, **kwargs)
            seen.append(str(locked.query))
            return locked

        with mock.patch.object(QuerySet, "select_for_update", spy):
            self.as_user(self.editor).patch(f"{ITEMS}{item.pk}/", {"title": "x"}, format="json")

        self.assertTrue(seen)
        self.assertTrue(all("JOIN" not in q and "GROUP BY" not in q and "DISTINCT" not in q for q in seen), seen)


class AuditCannotBeForgedTest(SampleCase):
    def test_saving_with_an_existing_pk_does_not_overwrite(self):
        from django.db import IntegrityError, transaction

        row = AuditEntry.objects.create(actor_name="a", actor_role="system", action="원본")

        with self.assertRaises(IntegrityError), transaction.atomic():
            AuditEntry(pk=row.pk, occurred_at=row.occurred_at, actor_name="a", actor_role="system", action="FORGED").save()

        self.assertEqual(AuditEntry.objects.get(pk=row.pk).action, "원본")

    def test_base_manager_cannot_delete(self):
        from core.models.audit import AuditImmutable

        AuditEntry.objects.create(actor_name="a", actor_role="system", action="x")

        with self.assertRaises(AuditImmutable):
            AuditEntry._base_manager.all().delete()


class ProtectIsHonouredTest(SampleCase):
    def test_a_category_in_use_cannot_be_deleted(self):
        self.make_item()

        res = self.as_user(self.editor).delete(f"{CATEGORIES}{self.category.pk}/")

        self.assertEqual(res.status_code, 409)
        self.assertEqual(res.data["code"], "IN_USE")
        self.assertFalse(Category.objects.all_with_deleted().get(pk=self.category.pk).is_deleted)

    def test_once_its_items_are_deleted_it_can_go(self):
        self.make_item().delete()

        self.assertEqual(self.as_user(self.editor).delete(f"{CATEGORIES}{self.category.pk}/").status_code, 200)

    def test_queryset_delete_raises_protected_error(self):
        self.make_item()

        with self.assertRaises(ProtectedError):
            Category.objects.filter(pk=self.category.pk).delete()


class UnpagedViewHasAnEscapeTest(SampleCase):
    @override_settings(NO_PAGE_MAX_ROWS=1)
    def test_over_the_cap_the_page_param_paginates(self):
        Category.objects.create(code="c2", name="둘")

        res = self.as_user(self.reader).get(f"{CATEGORIES}?page=1")

        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["meta"]["count"], 2)

    @override_settings(NO_PAGE_MAX_ROWS=1)
    def test_the_error_says_how_to_escape(self):
        Category.objects.create(code="c3", name="셋")

        res = self.as_user(self.reader).get(CATEGORIES)

        self.assertEqual(res.status_code, 400)
        self.assertIn("page", str(res.data["errors"]))
