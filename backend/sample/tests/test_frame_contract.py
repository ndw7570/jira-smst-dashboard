from unittest import mock, skipUnless

from django.contrib import admin
from django.db import connection, transaction
from django.test import RequestFactory, TransactionTestCase
from rest_framework.request import Request
from rest_framework.test import APIClient, APIRequestFactory

from core.views.common import BaseCommonViewSet

from core.tests.fixture_app.models import Decision
from sample.models import Category, Item
from sample.serializers import ItemListSerializer, ItemWriteSerializer
from sample.services import item_flow
from sample.tests.helpers import SampleCase, person


class SoftDeleteEveryPathTest(SampleCase):
    def test_instance_delete_is_soft(self):
        row = Decision.objects.create(title="a")

        row.delete()

        self.assertTrue(Decision.objects.all_with_deleted().get(pk=row.pk).is_deleted)

    def test_queryset_delete_is_soft(self):
        row = Decision.objects.create(title="b")

        Decision.objects.filter(pk=row.pk).delete()

        self.assertTrue(Decision.objects.all_with_deleted().get(pk=row.pk).is_deleted)

    def test_queryset_delete_does_not_cascade(self):
        item = self.make_item()
        item.notes.create(body="메모", created_by=self.editor.pk)

        Item.objects.filter(pk=item.pk).delete()

        self.assertEqual(item.notes.model.objects.all_with_deleted().filter(item_id=item.pk).count(), 1)

    def test_admin_bulk_delete_is_soft(self):
        row = Category.objects.create(code="adm", name="관리 삭제", sort_order=9)
        model_admin = admin.site._registry[Category]
        request = RequestFactory().post("/admin/")
        request.user = self.admin

        model_admin.delete_queryset(request, Category.objects.filter(pk=row.pk))

        self.assertTrue(Category.objects.all_with_deleted().get(pk=row.pk).is_deleted)

    def test_hard_delete_is_explicit(self):
        row = Decision.objects.create(title="c")

        Decision.objects.all_with_deleted().filter(pk=row.pk).hard_delete()

        self.assertFalse(Decision.objects.all_with_deleted().filter(pk=row.pk).exists())


class WritesIgnoreDeleteModeTest(SampleCase):
    def deleted_item(self):
        item = self.make_item()
        item.delete()
        return item

    def test_patch_on_deleted_row_is_404(self):
        item = self.deleted_item()

        res = self.as_user(self.admin).patch(
            f"/api/sample/items/{item.pk}/?soft_delete_mode=all", {"title": "되살림"}, format="json",
        )

        self.assertEqual(res.status_code, 404)
        self.assertEqual(Item.objects.all_with_deleted().get(pk=item.pk).title, "항목")

    def test_action_on_deleted_row_is_404(self):
        item = self.deleted_item()

        res = self.as_user(self.admin).post(f"/api/sample/items/{item.pk}/submit/?soft_delete_mode=all")

        self.assertEqual(res.status_code, 404)


class DeletedRowsNeedPermissionTest(SampleCase):
    def setUp(self):
        super().setUp()
        self.gone = self.make_item(title="지운 것")
        self.gone.delete()

    def test_plain_role_cannot_list_deleted(self):
        res = self.as_user(self.reader).get("/api/sample/items/?soft_delete_mode=deleted")

        self.assertEqual(res.status_code, 403)

    def test_admin_lists_deleted(self):
        res = self.as_user(self.admin).get("/api/sample/items/?soft_delete_mode=deleted")

        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual([row["id"] for row in res.data["results"]], [self.gone.pk])

    def test_operator_cannot_list_deleted(self):
        operator = person("op", "role_c", tier="operator")

        res = self.as_user(operator).get("/api/sample/items/?soft_delete_mode=all")

        self.assertEqual(res.status_code, 403)

    def test_plain_list_still_works(self):
        res = self.as_user(self.reader).get("/api/sample/items/")

        self.assertEqual(res.status_code, 200)



def viewset_for(cls, user, action, query=""):
    view = cls()
    raw = APIRequestFactory().get(f"/{query}")
    raw.user = user
    view.request = Request(raw)
    view.request.user = user
    view.action = action
    view.format_kwarg = None
    view.kwargs = {}
    return view


class DeclaredQuerysetIsKeptTest(SampleCase):
    class KeepView(BaseCommonViewSet):
        queryset = Decision.objects.filter(title="keep")
        serializer_class = ItemWriteSerializer
        allowed_roles = {"*": ("role_a",)}

    def setUp(self):
        super().setUp()
        self.kept = Decision.objects.create(title="keep")
        self.other = Decision.objects.create(title="drop")
        self.kept_gone = Decision.objects.create(title="keep")
        self.kept_gone.delete()

    def ids(self, query=""):
        return set(viewset_for(self.KeepView, self.admin, "list", query).get_queryset().values_list("id", flat=True))

    def test_default_mode_keeps_the_declared_filter(self):
        self.assertEqual(self.ids(), {self.kept.pk})

    def test_all_mode_keeps_the_declared_filter(self):
        self.assertEqual(self.ids("?soft_delete_mode=all"), {self.kept.pk, self.kept_gone.pk})

    def test_deleted_mode_keeps_the_declared_filter(self):
        self.assertEqual(self.ids("?soft_delete_mode=deleted"), {self.kept_gone.pk})

    def test_declared_joins_survive(self):
        class JoinView(BaseCommonViewSet):
            queryset = Item.objects.select_related("category")
            serializer_class = ItemWriteSerializer
            allowed_roles = {"*": ("role_a",)}

        qs = viewset_for(JoinView, self.admin, "list").get_queryset()

        self.assertIn("category", qs.query.select_related)


class WriteSerializerContractTest(SampleCase):
    class WriteView(BaseCommonViewSet):
        queryset = Item.objects.all()
        serializer_class = ItemListSerializer
        list_serializer_class = ItemListSerializer
        write_serializer_class = ItemWriteSerializer
        allowed_roles = {"*": ("role_a",)}

    def test_write_actions_use_the_write_serializer(self):
        for action in ("create", "update", "partial_update"):
            view = viewset_for(self.WriteView, self.admin, action)
            self.assertIs(view.get_serializer_class(), ItemWriteSerializer, action)

    def test_list_keeps_the_list_serializer(self):
        self.assertIs(viewset_for(self.WriteView, self.admin, "list").get_serializer_class(), ItemListSerializer)


class LockedUpdateTest(SampleCase):
    def test_a_patch_reads_the_row_after_taking_the_lock(self):
        item = self.make_item()
        item_flow.submit(item.pk, self.editor)
        item_flow.approve(item.pk, self.reviewer)

        res = self.as_user(self.editor).patch(f"/api/sample/items/{item.pk}/", {"title": "늦은 수정"}, format="json")

        self.assertEqual(res.status_code, 400)
        self.assertEqual(Item.objects.get(pk=item.pk).status, Item.Status.APPROVED)

    def test_reads_do_not_lock(self):
        from sample.views import ItemViewSet

        self.assertFalse(viewset_for(ItemViewSet, self.editor, "list").get_queryset().query.select_for_update)


class DestroyAndAuditAreOneTest(SampleCase):
    def test_audit_failure_rolls_back_the_delete(self):
        item = self.make_item()
        self.client.raise_request_exception = False

        with mock.patch("core.audit.record", side_effect=RuntimeError("audit down")):
            res = self.as_user(self.editor).delete(f"/api/sample/items/{item.pk}/")

        self.assertEqual(res.status_code, 500)
        self.assertTrue(Item.objects.filter(pk=item.pk).exists())



class WritesRunInsideATransactionTest(TransactionTestCase):
    def setUp(self):
        self.editor = person("tx-editor", "role_a")
        self.category = Category.objects.create(code="tx", name="트랜잭션")
        self.item = Item.objects.create(title="t", category=self.category, owner=self.editor, created_by=self.editor.pk)
        self.client = APIClient()
        self.client.force_authenticate(self.editor)

    def test_custom_write_actions_fetch_the_row_inside_a_transaction(self):
        from sample.views import ItemViewSet

        seen = []
        original = ItemViewSet.get_object

        def spy(view):
            seen.append(transaction.get_connection().in_atomic_block)
            return original(view)

        with mock.patch.object(ItemViewSet, "get_object", spy):
            res = self.client.post(f"/api/sample/items/{self.item.pk}/submit/")

        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(seen, [True])

    @skipUnless(connection.vendor == "postgresql", "PostgreSQL 에서만 행 잠금이 실제로 걸린다")
    def test_submit_works_on_a_real_locking_database(self):
        res = self.client.post(f"/api/sample/items/{self.item.pk}/submit/")

        self.assertEqual(res.status_code, 200, res.data)


class IsDeletedIsNeverWritableTest(SampleCase):
    def test_soft_delete_mode_does_not_open_is_deleted_for_writes(self):
        from core.serializers.soft_exclusion import SoftDeleteSerializer

        class LooseCategorySerializer(SoftDeleteSerializer):
            class Meta:
                model = Category
                fields = ("id", "code", "name", "is_deleted")

        raw = APIRequestFactory().patch("/?soft_delete_mode=all", {"is_deleted": True}, format="json")
        body = LooseCategorySerializer(self.category, data={"is_deleted": True}, partial=True,
                                       context={"request": Request(raw)})
        body.is_valid(raise_exception=True)
        body.save()

        self.category.refresh_from_db()
        self.assertFalse(self.category.is_deleted)

    def test_all_mode_still_shows_is_deleted(self):
        from core.serializers.soft_exclusion import SoftDeleteSerializer

        class LooseCategorySerializer(SoftDeleteSerializer):
            class Meta:
                model = Category
                fields = ("id", "is_deleted")

        raw = APIRequestFactory().get("/?soft_delete_mode=all")
        data = LooseCategorySerializer(self.category, context={"request": Request(raw)}).data

        self.assertIn("is_deleted", data)


class SoftDeleteCascadesToChildrenTest(SampleCase):
    def test_instance_delete_soft_deletes_cascade_children(self):
        item = self.make_item()
        note = item.notes.create(body="메모")

        item.delete()

        self.assertTrue(type(note).objects.all_with_deleted().get(pk=note.pk).is_deleted)

    def test_queryset_delete_soft_deletes_cascade_children(self):
        item = self.make_item()
        note = item.notes.create(body="메모")

        Item.objects.filter(pk=item.pk).delete()

        self.assertTrue(type(note).objects.all_with_deleted().get(pk=note.pk).is_deleted)

    def test_protected_parents_are_not_touched_through_children(self):
        item = self.make_item()

        item.delete()

        self.assertFalse(Category.objects.all_with_deleted().get(pk=self.category.pk).is_deleted)
