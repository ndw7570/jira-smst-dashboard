from datetime import date, datetime, timezone
from unittest import mock

from usage.models import AccountEvent, CollectRun, JiraAudit, JiraProject
from usage.services import full_jira, jira_api, runner
from usage.services.http import Http
from usage.services.jira_api import JiraApi
from usage.tests.base import PostgresTestCase
from usage.tests.factories import make_account_days, make_issue, make_jira_user, make_project
from usage.tests.fake_remote import JIRA_BASE, JIRA_TOKEN, NOW, collect_settings, reply, without_fill
from usage.tests.test_full_jira import FullRemote, person

AUTHOR = "acc-author-g"
TARGET = "acc-target-f"
DAY = date(2026, 12, 21)
MOMENT = "2026-12-21T01:00:00.000+0000"
DIRECTORY = {"parentId": "10000", "parentName": "합성 디렉터리"}


def record(record_id, summary, created=MOMENT, object_item=None, items=None, changed=None, category="user management"):
    return {
        "id": record_id,
        "summary": summary,
        "remoteAddress": "198.51.100.7",
        "authorKey": "synthetic-author-key",
        "authorAccountId": AUTHOR,
        "created": created,
        "category": category,
        "eventSource": "",
        "objectItem": object_item or {},
        "associatedItems": items or [],
        "changedValues": changed or [],
    }


def user_item(account_id=TARGET, name="합성 대상"):
    return {"id": account_id, "name": name, "typeName": "USER", **DIRECTORY}


def group_item(name="grp-synthetic"):
    return {"name": name, "typeName": "GROUP", **DIRECTORY}


def status_value(before, after):
    return {"fieldName": "Active / Inactive", "changedFrom": before, "changedTo": after}


def group_added(record_id=1, created=MOMENT):
    return record(
        record_id, "User added to group", created, category="group management",
        object_item=group_item("jira-admins"), items=[user_item()],
    )


def group_removed(record_id=2, created=MOMENT):
    return record(
        record_id, "User removed from group", created, category="group management",
        object_item=user_item(), items=[group_item()],
    )


def user_updated(record_id, created, before="Active", after="Inactive", account_id=TARGET):
    return record(record_id, "User updated", created, object_item=user_item(account_id),
                  changed=[status_value(before, after)])


def roles_changed(record_id=7):
    return record(
        record_id, "Project roles changed", category="projects",
        object_item={"id": "10002", "name": "Developers", "typeName": "PROJECT_ROLE"},
        items=[{"id": "10001", "name": "합성 프로젝트", "typeName": "PROJECT"}],
        changed=[{"fieldName": "Users", "changedFrom": "", "changedTo": "합성 이름 하나, 합성 이름 둘"}],
    )


def run_full(remote, now=NOW):
    with remote:
        return full_jira.run(JiraApi(Http(JIRA_BASE, {})), now)


def audit_calls(remote):
    return [params for _, url, params, _ in remote.requests if url.endswith("/auditing/record")]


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
        row = JiraAudit.objects.get(id=1)
        self.assertEqual((row.object_type, row.author_key, row.items[0]["id"]), ("GROUP", AUTHOR, TARGET))

    def test_group_removed_with_user_object_names_the_group_not_the_person(self):
        remote = FullRemote()
        remote.audit = [group_removed()]
        run_full(remote)
        event = AccountEvent.objects.get(user_key=TARGET)
        self.assertEqual((event.reason, event.source), ("permission", "audit"))
        self.assertEqual(event.detail, "User removed from group grp-synthetic")
        self.assertNotIn("합성 대상", event.detail)

    def test_project_roles_changed_is_kept_without_event(self):
        remote = FullRemote()
        remote.audit = [roles_changed()]
        run_full(remote)
        row = JiraAudit.objects.get(id=7)
        self.assertEqual((row.object_type, row.changed[0]["fieldName"]), ("PROJECT_ROLE", "Users"))
        self.assertFalse(AccountEvent.objects.filter(source="audit").exists())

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
        remote.audit = [group_removed(2, "2026-12-21T05:00:00.000+0000"), group_added()]
        run_full(remote)
        event = AccountEvent.objects.get(user_key=TARGET)
        self.assertEqual(event.detail, "User added to group jira-admins")
        self.assertEqual(JiraAudit.objects.count(), 2)

    def test_user_updated_name_or_email_only_is_skipped(self):
        remote = FullRemote()
        remote.audit = [record(3, "User updated", object_item=user_item(), changed=[
            {"fieldName": "Full name", "changedFrom": "합성 옛이름", "changedTo": "합성 새이름"},
            {"fieldName": "Email", "changedFrom": "a@x.test", "changedTo": "b@x.test"},
        ])]
        run_full(remote)
        self.assertFalse(AccountEvent.objects.exists())
        self.assertEqual(JiraAudit.objects.count(), 1)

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
        remote.audit = [record(6, "Deleted Jira issue", category="issue management",
                               object_item={"id": "77", "name": "K-1", "typeName": "ISSUE"})]
        run_full(remote)
        self.assertTrue(JiraAudit.objects.filter(id=6).exists())
        self.assertFalse(AccountEvent.objects.filter(source="audit").exists())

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
class AuditIncrementTests(PostgresTestCase):
    def newest_first(self, count):
        return [
            group_added(n, f"2026-12-{n:02d}T01:00:00.000+0000") for n in range(count, 0, -1)
        ]

    def test_first_run_reads_every_page_without_from(self):
        remote = FullRemote()
        remote.audit = self.newest_first(5)
        with mock.patch.object(jira_api, "AUDIT_PAGE_SIZE", 2):
            run_full(remote)
        calls = audit_calls(remote)
        self.assertEqual([p["offset"] for p in calls], [0, 2, 4])
        self.assertTrue(all("from" not in p for p in calls))
        self.assertEqual(JiraAudit.objects.count(), 5)

    def test_second_run_keeps_only_new_rows_and_stops_early(self):
        remote = FullRemote()
        remote.audit = self.newest_first(5)
        with mock.patch.object(jira_api, "AUDIT_PAGE_SIZE", 2):
            run_full(remote)
            again = FullRemote()
            again.audit = [group_added(9, "2026-12-09T01:00:00.000+0000"), *self.newest_first(5)]
            run_full(again)
        self.assertEqual([p["offset"] for p in audit_calls(again)], [0])
        self.assertEqual(sorted(JiraAudit.objects.values_list("id", flat=True)), [1, 2, 3, 4, 5, 9])

    def test_stops_at_a_known_id_even_with_a_later_time(self):
        JiraAudit.objects.create(
            id=4, created=datetime(2026, 12, 1, tzinfo=timezone.utc), category="c", summary="s",
        )
        remote = FullRemote()
        remote.audit = [group_added(5, "2026-12-05T01:00:00.000+0000"), group_added(4, "2026-12-04T01:00:00.000+0000"),
                        group_added(3, "2026-12-03T01:00:00.000+0000")]
        run_full(remote)
        self.assertEqual(sorted(JiraAudit.objects.values_list("id", flat=True)), [4, 5])


@collect_settings
class UserStatusTests(PostgresTestCase):
    def setUp(self):
        make_account_days("jira", [date(2026, 12, 16)], [TARGET])

    def remote(self, *records, active=False):
        remote = FullRemote()
        remote.assignable_people["P01"] = [*remote.assignable_people["P01"], person(TARGET, active=active)]
        remote.audit = list(records)
        return remote

    def test_status_update_fills_that_day_inactive_row(self):
        run_full(self.remote(user_updated(20, "2026-12-16T23:00:00.000+0000")))
        event = AccountEvent.objects.get(user_key=TARGET)
        self.assertEqual(
            (event.kind, event.reason, event.source, event.actor_key, event.changed_at),
            ("changed", "inactive", "audit", AUTHOR, datetime(2026, 12, 16, 23, 0, tzinfo=timezone.utc)),
        )

    def test_status_update_without_that_day_row_makes_no_row(self):
        run_full(self.remote(user_updated(21, "2026-12-16T23:00:00.000+0000"), active=True))
        self.assertFalse(AccountEvent.objects.filter(user_key=TARGET).exists())
        self.assertTrue(JiraAudit.objects.filter(id=21).exists())

    def test_status_update_in_the_other_direction_does_not_fill(self):
        run_full(self.remote(user_updated(22, "2026-12-16T23:00:00.000+0000", before="Inactive", after="Active")))
        self.assertEqual(AccountEvent.objects.get(user_key=TARGET).source, "snapshot")

    def test_status_update_outside_the_row_window_does_not_fill(self):
        run_full(self.remote(user_updated(23, "2026-12-10T01:00:00.000+0000")))
        self.assertIsNone(AccountEvent.objects.get(user_key=TARGET).changed_at)

    def test_fill_survives_a_rerun_of_the_same_day(self):
        run_full(self.remote(user_updated(24, "2026-12-16T23:00:00.000+0000")))
        run_full(self.remote(user_updated(24, "2026-12-16T23:00:00.000+0000")))
        self.assertEqual(AccountEvent.objects.get(user_key=TARGET).source, "audit")


@collect_settings
class ProjectCreatedTests(PostgresTestCase):
    def test_project_created_fixes_creation_and_estimate_flag(self):
        remote = FullRemote()
        p01 = make_project("P01", project_id=10001)
        q = make_project("P02", project_id=10002)
        make_issue(1, p01, datetime(2026, 12, 1, tzinfo=timezone.utc), created_at=datetime(2026, 1, 5, tzinfo=timezone.utc))
        make_issue(2, q, datetime(2026, 12, 1, tzinfo=timezone.utc), created_at=datetime(2026, 2, 7, tzinfo=timezone.utc))
        remote.audit = [record(
            11, "Project created", "2026-12-20T03:00:00.000+0000", category="projects",
            object_item={"id": "10001", "name": "샘플 P01", "typeName": "PROJECT"},
            items=[user_item("acc-lead", "합성 리더")],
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
        self.assertFalse(AccountEvent.objects.filter(source="audit").exists())
        run_full(FullRemote())
        self.assertFalse(JiraProject.objects.get(id=10001).created_estimated)

    def test_user_created_time_on_added_event(self):
        make_jira_user("acc-hong", "홍")
        make_account_days("jira", [date(2026, 12, 16)], ["acc-hong"])
        remote = FullRemote()
        remote.audit = [record(12, "User created", "2026-12-16T22:00:00.000+0000", object_item=user_item("acc-kim"),
                               changed=[status_value("", "Active")])]
        run_full(remote)
        run_full(remote)
        event = AccountEvent.objects.get(user_key="acc-kim")
        self.assertEqual((event.kind, event.changed_at), ("added", datetime(2026, 12, 16, 22, 0, tzinfo=timezone.utc)))
