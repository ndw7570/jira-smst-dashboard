from datetime import date, datetime, timezone
from unittest import mock

from usage.models import AccountEvent, CollectRun, JiraAudit, JiraProject
from usage.services import full_jira, jira_api, runner
from usage.services.http import Http
from usage.services.jira_api import JiraApi
from usage.tests.base import PostgresTestCase
from usage.tests.factories import make_account_days, make_issue, make_jira_user, make_project
from usage.tests.fake_remote import JIRA_BASE, JIRA_TOKEN, NOW, collect_settings, reply, without_fill
from usage.tests.test_full_jira import FullRemote

AUTHOR = "acc-author-g"
TARGET = "acc-target-f"
DAY = date(2026, 12, 21)
MOMENT = "2026-12-21T01:00:00.000+0000"


def record(record_id, summary, created=MOMENT, object_item=None, items=None, changed=None):
    return {
        "id": record_id,
        "summary": summary,
        "remoteAddress": "198.51.100.7",
        "authorAccountId": AUTHOR,
        "created": created,
        "category": "group management",
        "eventSource": "",
        "objectItem": object_item or {},
        "associatedItems": items or [],
        "changedValues": changed or [],
    }


def user_item(account_id=TARGET, name="합성 대상"):
    return {"id": account_id, "name": name, "typeName": "USER"}


def group_added(record_id=1, created=MOMENT):
    return record(
        record_id, "User added to group", created,
        object_item={"id": "jira-admins", "name": "jira-admins", "typeName": "GROUP"}, items=[user_item()],
    )


def run_full(remote, now=NOW):
    with remote:
        return full_jira.run(JiraApi(Http(JIRA_BASE, {})), now)


@collect_settings
class AuditCollectTests(PostgresTestCase):
    def test_group_added_becomes_audit_permission_event(self):
        remote = FullRemote()
        remote.audit = [group_added()]
        self.assertIsNone(run_full(remote))
        event = AccountEvent.objects.get(user_key=TARGET)
        self.assertEqual(
            (event.day, event.tool, event.kind, event.reason, event.source, event.actor_key, event.changed_at),
            (DAY, "jira", "changed", "permission", "audit", AUTHOR, datetime(2026, 12, 21, 1, 0, tzinfo=timezone.utc)),
        )
        self.assertEqual(event.detail, "User added to group jira-admins")
        self.assertNotIn("합성 대상", event.detail)
        row = JiraAudit.objects.get(id=1)
        self.assertEqual((row.object_type, row.author_key, row.items[0]["id"]), ("GROUP", AUTHOR, TARGET))

    def test_audit_replaces_snapshot_permission_of_same_day(self):
        AccountEvent.objects.create(
            day=DAY, tool="jira", user_key=TARGET, kind="changed", prev_day=date(2026, 12, 20), reason="permission",
            detail="assignable: false → true",
        )
        remote = FullRemote()
        remote.audit = [group_added()]
        run_full(remote)
        event = AccountEvent.objects.get(user_key=TARGET)
        self.assertEqual((event.source, event.actor_key), ("audit", AUTHOR))

    def test_lifecycle_row_of_same_day_wins_over_audit(self):
        AccountEvent.objects.create(
            day=DAY, tool="jira", user_key=TARGET, kind="changed", prev_day=date(2026, 12, 20), reason="inactive",
        )
        remote = FullRemote()
        remote.audit = [group_added()]
        run_full(remote)
        event = AccountEvent.objects.get(user_key=TARGET)
        self.assertEqual((event.reason, event.source), ("inactive", "snapshot"))

    def test_two_audit_rows_same_day_keep_earliest(self):
        remote = FullRemote()
        later = record(
            2, "User removed from group", "2026-12-21T05:00:00.000+0000",
            object_item={"id": "x", "name": "devs", "typeName": "GROUP"}, items=[user_item()],
        )
        remote.audit = [later, group_added()]
        run_full(remote)
        event = AccountEvent.objects.get(user_key=TARGET)
        self.assertEqual(event.detail, "User added to group jira-admins")
        self.assertEqual(JiraAudit.objects.count(), 2)

    def test_user_updated_name_or_email_only_is_skipped(self):
        remote = FullRemote()
        remote.audit = [
            record(3, "User updated", object_item=user_item(), changed=[
                {"fieldName": "Full name", "changedFrom": "합성 옛이름", "changedTo": "합성 새이름"},
                {"fieldName": "Email", "changedFrom": "a@x.test", "changedTo": "b@x.test"},
            ]),
            record(4, "User updated", object_item=user_item("acc-other"), changed=[
                {"fieldName": "Active", "changedFrom": "true", "changedTo": "false"},
            ]),
        ]
        run_full(remote)
        self.assertEqual(list(AccountEvent.objects.values_list("user_key", flat=True)), ["acc-other"])
        self.assertEqual(JiraAudit.objects.count(), 2)

    def test_secret_values_are_not_stored(self):
        remote = FullRemote()
        remote.audit = [record(5, "User updated", object_item=user_item(), changed=[
            {"fieldName": "Password", "changedFrom": "old-SECRET", "changedTo": "new-SECRET"},
            {"fieldName": "API token", "changedTo": "tok-SECRET"},
        ])]
        run_full(remote)
        self.assertNotIn("SECRET", str(JiraAudit.objects.get(id=5).changed))

    def test_record_without_user_is_kept_but_no_event(self):
        remote = FullRemote()
        remote.audit = [record(6, "Deleted Jira issue", object_item={"id": "77", "name": "K-1", "typeName": "ISSUE"})]
        run_full(remote)
        self.assertTrue(JiraAudit.objects.filter(id=6).exists())
        self.assertFalse(AccountEvent.objects.filter(source="audit").exists())

    def test_incremental_from_last_created_plus_one_second(self):
        JiraAudit.objects.create(
            id=9, created=datetime(2026, 12, 20, 2, 3, 4, tzinfo=timezone.utc), category="c", summary="s",
        )
        remote = FullRemote()
        remote.audit = [record(9, "s"), group_added(10)]
        run_full(remote)
        params = [p for _, url, p, _ in remote.requests if url.endswith("/auditing/record")]
        self.assertEqual(params[0]["from"], "2026-12-20T02:03:05.000+0000")
        self.assertEqual(JiraAudit.objects.count(), 2)

    def test_first_run_has_no_from_and_reads_all_pages(self):
        remote = FullRemote()
        remote.audit = [group_added(n, f"2026-12-{n:02d}T01:00:00.000+0000") for n in range(1, 4)]
        with mock.patch.object(jira_api, "AUDIT_PAGE_SIZE", 2):
            run_full(remote)
        params = [p for _, url, p, _ in remote.requests if url.endswith("/auditing/record")]
        self.assertEqual([p["offset"] for p in params], [0, 2])
        self.assertNotIn("from", params[0])
        self.assertEqual(JiraAudit.objects.count(), 3)

    def test_failure_is_reported_and_other_collection_kept(self):
        remote = FullRemote()
        remote.queue("/auditing/record", reply(500))
        with self.assertLogs("usage.services.jira_audit", level="ERROR"):
            notice = run_full(remote)
        self.assertEqual(notice, "감사 로그 받기 실패: HTTP 500 GET /rest/api/3/auditing/record")
        self.assertTrue(JiraProject.objects.filter(key="P01").exists())

    @without_fill
    def test_failure_text_lands_in_ok_run_without_token(self):
        remote = FullRemote()
        remote.queue("/auditing/record", reply(500))
        with remote, self.assertLogs("usage.services.jira_audit", level="ERROR"):
            runs = runner.run_once(NOW)
        run = next(run for run in runs if run.tool == "jira")
        self.assertEqual(run.status, CollectRun.Status.OK)
        self.assertIn("감사 로그 받기 실패", run.error)
        self.assertNotIn(JIRA_TOKEN, run.error)


@collect_settings
class ProjectCreatedTests(PostgresTestCase):
    def test_project_created_fixes_creation_and_estimate_flag(self):
        remote = FullRemote()
        p01 = make_project("P01", project_id=10001)
        q = make_project("P02", project_id=10002)
        make_issue(1, p01, datetime(2026, 12, 1, tzinfo=timezone.utc), created_at=datetime(2026, 1, 5, tzinfo=timezone.utc))
        make_issue(2, q, datetime(2026, 12, 1, tzinfo=timezone.utc), created_at=datetime(2026, 2, 7, tzinfo=timezone.utc))
        remote.audit = [record(
            11, "Project created", "2026-12-20T03:00:00.000+0000",
            object_item={"id": "10001", "name": "샘플 P01", "typeName": "PROJECT"},
        )]
        run_full(remote)
        fixed = JiraProject.objects.get(id=10001)
        guessed = JiraProject.objects.get(id=10002)
        self.assertEqual(
            (fixed.created_at, fixed.created_estimated), (datetime(2026, 12, 20, 3, 0, tzinfo=timezone.utc), False),
        )
        self.assertEqual(
            (guessed.created_at, guessed.created_estimated), (datetime(2026, 2, 7, tzinfo=timezone.utc), True),
        )
        run_full(FullRemote())
        self.assertFalse(JiraProject.objects.get(id=10001).created_estimated)

    def test_user_created_time_on_added_event(self):
        make_jira_user("acc-hong", "홍")
        make_account_days("jira", [date(2026, 12, 16)], ["acc-hong"])
        remote = FullRemote()
        remote.audit = [record(12, "User created", "2026-12-16T22:00:00.000+0000", object_item=user_item("acc-kim"))]
        run_full(remote)
        run_full(remote)
        event = AccountEvent.objects.get(user_key="acc-kim")
        self.assertEqual((event.kind, event.changed_at), ("added", datetime(2026, 12, 16, 22, 0, tzinfo=timezone.utc)))
