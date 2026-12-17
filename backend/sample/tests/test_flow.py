from django.core import checks
from django.test import override_settings

from core.models.audit import AuditEntry
from sample.models import Item
from sample.tests.helpers import SampleCase

ITEMS = "/api/sample/items/"


class CreateAndEditTests(SampleCase):
    def test_create_stamps_owner_and_creator(self):
        res = self.as_user(self.editor).post(
            ITEMS, {"title": "새 항목", "category": self.category.pk}, format="json",
        )
        item = Item.objects.get(pk=res.data["results"]["id"])
        self.assertEqual(item.owner, self.editor)
        self.assertEqual(item.created_by, self.editor.pk)
        self.assertEqual(item.status, Item.Status.DRAFT)

    def test_status_cannot_be_written_directly(self):
        item = self.make_item()
        self.as_user(self.editor).patch(f"{ITEMS}{item.pk}/", {"status": "approved"}, format="json")
        item.refresh_from_db()
        self.assertEqual(item.status, Item.Status.DRAFT)

    def test_submitted_item_is_locked(self):
        item = self.make_item(status="submitted")
        res = self.as_user(self.editor).patch(f"{ITEMS}{item.pk}/", {"title": "바꿈"}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_deleted_category_is_not_selectable(self):
        self.category.delete()
        res = self.as_user(self.editor).post(
            ITEMS, {"title": "x", "category": self.category.pk}, format="json",
        )
        self.assertEqual(res.status_code, 400)


class TransitionTests(SampleCase):
    def test_full_path_with_audit(self):
        item = self.make_item()
        self.as_user(self.editor).post(f"{ITEMS}{item.pk}/submit/")
        res = self.as_user(self.reviewer).post(f"{ITEMS}{item.pk}/approve/")
        self.assertEqual(res.data["results"]["status"], "approved")
        item.refresh_from_db()
        self.assertEqual(item.approved_by, self.reviewer.pk)
        actions = list(
            AuditEntry.objects.filter(target_type="sample.Item", target_id=str(item.pk))
            .order_by("id").values_list("action", flat=True)
        )
        self.assertEqual(actions, ["샘플 제출", "샘플 승인"])

    def test_wrong_state_is_refused(self):
        item = self.make_item()
        res = self.as_user(self.reviewer).post(f"{ITEMS}{item.pk}/approve/")
        self.assertEqual(res.status_code, 400)

    def test_reject_needs_reason_and_records_it(self):
        item = self.make_item(status="submitted")
        client = self.as_user(self.reviewer)
        self.assertEqual(client.post(f"{ITEMS}{item.pk}/reject/").status_code, 400)
        client.post(f"{ITEMS}{item.pk}/reject/", {"reason": "자료 부족"}, format="json")
        self.assertEqual(AuditEntry.objects.get(action="샘플 반려").detail, "자료 부족")

    def test_rejected_item_can_be_resubmitted(self):
        item = self.make_item(status="rejected")
        res = self.as_user(self.editor).post(f"{ITEMS}{item.pk}/submit/")
        self.assertEqual(res.data["results"]["status"], "submitted")

    def test_summary_counts_by_status(self):
        self.make_item()
        self.make_item(status="submitted")
        self.make_item(status="submitted")
        res = self.as_user(self.reader).get(f"{ITEMS}summary/")
        self.assertEqual(
            {r["status"]: r["count"] for r in res.data["results"]},
            {"draft": 1, "submitted": 2},
        )


class FrameHookTests(SampleCase):
    def test_role_check_passes_when_roles_are_declared(self):
        self.assertEqual([m for m in checks.run_checks() if m.id == "sample.W001"], [])

    @override_settings(ROLES={})
    def test_role_check_warns_when_roles_are_missing(self):
        self.assertTrue([m for m in checks.run_checks() if m.id == "sample.W001"])
