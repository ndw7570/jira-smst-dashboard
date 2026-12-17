from unittest import mock

from django.db.models import ProtectedError
from django.db.models import QuerySet
from django.test import TransactionTestCase, override_settings
from rest_framework.test import APIClient

from core.tests.fixture_app.models import Decision, Dept, Emp, Memo
from sample.models import Category, Item, ItemNote
from sample.tests.helpers import SampleCase, person
from users.models import UserProfile

ITEMS = "/api/sample/items/"


class ToFieldRelationsTest(TransactionTestCase):
    def test_protect_through_to_field_is_honoured(self):
        dept = Dept.objects.create(code="d1")
        Emp.objects.create(dept=dept)

        with self.assertRaises(ProtectedError):
            dept.delete()
        self.assertFalse(Dept.objects.all_with_deleted().get(pk=dept.pk).is_deleted)

    def test_cascade_through_to_field_follows(self):
        dept = Dept.objects.create(code="d2")
        memo = Memo.objects.create(dept=dept)

        dept.delete()

        self.assertTrue(Memo.objects.all_with_deleted().get(pk=memo.pk).is_deleted)


class CascadeIsAllOrNothingTest(TransactionTestCase):
    def test_a_late_protect_leaves_nothing_half_deleted(self):
        editor = person("aon-editor", "role_a")
        category = Category.objects.create(code="aon", name="원자")
        item = Item.objects.create(title="t", category=category, owner=editor, created_by=editor.pk)
        note = ItemNote.objects.create(item=item, body="메모")
        from core.models.common import SoftDeleteQuerySet

        original = SoftDeleteQuerySet.delete

        def fail_on_notes(qs):
            if qs.model is ItemNote:
                raise ProtectedError("손자에서 막힘", set())
            return original(qs)

        with mock.patch.object(SoftDeleteQuerySet, "delete", fail_on_notes):
            with self.assertRaises(ProtectedError):
                Item.objects.filter(pk=item.pk).delete()

        self.assertFalse(Item.objects.all_with_deleted().get(pk=item.pk).is_deleted)
        self.assertFalse(ItemNote.objects.all_with_deleted().get(pk=note.pk).is_deleted)


class RemovedAccountsStayRemovedTest(SampleCase):
    def remove(self, target):
        return self.as_user(self.admin).delete(f"/users/accounts/{target.pk}/")

    def test_a_removed_account_cannot_be_reopened(self):
        target = person("gone", "role_a")
        self.remove(target)

        res = self.as_user(self.admin).patch(
            f"/users/accounts/{target.pk}/active/", {"is_active": True, "reason": "다시"}, format="json",
        )

        self.assertEqual(res.status_code, 409, res.data)

    def test_a_removed_account_gets_no_new_password(self):
        target = person("gone2", "role_a")
        self.remove(target)

        self.assertEqual(self.as_user(self.admin).post(f"/users/accounts/{target.pk}/password/reset/").status_code, 409)

    def test_a_removed_account_gets_no_role(self):
        target = person("gone3", "role_a")
        self.remove(target)

        res = self.as_user(self.admin).patch(f"/users/accounts/{target.pk}/role/", {"role": "role_b"}, format="json")

        self.assertEqual(res.status_code, 409)

    def test_removal_is_recorded_on_the_profile(self):
        target = person("gone4", "role_a")
        self.remove(target)

        self.assertIsNotNone(UserProfile.objects.get(user=target).removed_at)

    def test_the_removed_prefix_cannot_be_issued(self):
        res = self.as_user(self.admin).post("/users/accounts/", {"login_id": "deleted-99", "role": "role_a"}, format="json")

        self.assertEqual(res.status_code, 400)
        self.assertIn("login_id", [e["field"] for e in res.data["errors"]])


class ChildrenCannotJoinDeletedParentsTest(SampleCase):
    def test_saving_a_child_under_a_deleted_parent_is_refused(self):
        from django.core.exceptions import ValidationError

        gone = Category.objects.create(code="gone", name="지움")
        gone.delete()

        with self.assertRaises(ValidationError):
            Item.objects.create(title="x", category_id=gone.pk)

    def test_the_parent_row_is_locked_while_checking(self):
        seen = []
        original = QuerySet.select_for_update

        def spy(qs, *args, **kwargs):
            seen.append(qs.model)
            return original(qs, *args, **kwargs)

        with mock.patch.object(QuerySet, "select_for_update", spy):
            Item.objects.create(title="x", category=self.category)

        self.assertIn(Category, seen)


class WritesWithBadIdsAre404Test(SampleCase):
    def test_patch_with_a_non_number_id(self):
        res = self.as_user(self.editor).patch(f"{ITEMS}abc/", {"title": "x"}, format="json")

        self.assertEqual(res.status_code, 404)


class OrCombinedQuerysetsTest(SampleCase):
    def test_modes_work_on_or_combined_querysets(self):
        a = Category.objects.create(code="a", name="가")
        b = Category.objects.create(code="b", name="나")
        b.delete()
        combined = Category.objects.filter(code="a") | Category.objects.filter(code="b")

        self.assertEqual(set(combined.for_mode("all").values_list("code", flat=True)), {"a", "b"})
        self.assertEqual(list(combined.for_mode("deleted").values_list("code", flat=True)), ["b"])
        self.assertEqual(list(combined.values_list("code", flat=True)), ["a"])


@override_settings(ROOT_URLCONF="core.tests.rollback_urls")
class EveryRequestIsAtomicTest(TransactionTestCase):
    def test_a_plain_api_view_rolls_back_on_error(self):
        client = APIClient()
        client.force_authenticate(person("atomic-user", "role_a"))

        res = client.post("/write-then-fail/", {}, format="json")

        self.assertEqual(res.status_code, 400)
        self.assertFalse(Decision.objects.filter(title="half").exists())
