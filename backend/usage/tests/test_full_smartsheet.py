from datetime import datetime, timedelta, timezone
from unittest import mock

from django.test import override_settings

from usage.models import SsRow, SsSheet, SsUser
from usage.services import full_smartsheet, runner
from usage.services.http import Http
from usage.services.smartsheet_api import SmartsheetApi
from usage.tests.base import PostgresTestCase
from usage.tests.factories import make_row, make_sheet, make_ss_user
from usage.tests.fake_remote import NOW, SS_BASE, FakeRemote, capture, collect_settings, reply, writes_to

FALLBACK_TEXT = "users 권한 없음, 대체 사용"


def run_full(remote, now=NOW):
    with remote:
        return full_smartsheet.run(SmartsheetApi(Http(SS_BASE, {})), now)


def run_cycle(remote, now=NOW):
    with remote, mock.patch.object(runner.full_jira, "run"):
        runs = runner.run_once(now)
    return next(run for run in runs if run.tool == "smartsheet")


def seat_values():
    return dict(SsUser.objects.values_list("email", "seat_type"))


def share_page(*items, last_key=""):
    return {"lastKey": last_key, "items": list(items)}


def share(email, name, kind="USER"):
    return {"id": f"S-{email}", "type": kind, "email": email, "name": name, "accessLevel": "EDITOR"}


@collect_settings
class PlanUserTests(PostgresTestCase):
    def test_plan_users_upserted_over_pages(self):
        make_ss_user("hong@example.com", "예전 이름", seat_type="VIEWER", status="INACTIVE")
        SsUser.objects.filter(email="hong@example.com").update(is_deleted=True)
        remote = FakeRemote()
        remote.plan_user_pages[0]["data"][0]["email"] = "HONG@Example.com"
        self.assertIsNone(run_full(remote))
        hong = SsUser.objects.get(email="hong@example.com")
        self.assertEqual(
            (hong.name, hong.seat_type, hong.status, hong.last_login_at, hong.is_deleted),
            ("홍길동", "MEMBER", "ACTIVE", datetime(2026, 12, 16, 23, 10, tzinfo=timezone.utc), False),
        )
        self.assertEqual(SsUser.objects.get(email="lee@example.com").seat_type, "MEMBER")
        asked = [params for _, url, params, _ in remote.requests if url == f"{SS_BASE}/users"]
        self.assertEqual([params["page"] for params in asked], [1, 2])
        self.assertEqual(
            {(params["planId"], params["include"], params["pageSize"]) for params in asked}, {("77", "lastLogin", 100)},
        )

    def test_users_403_run_ok_with_fallback_text_and_seat_type_untouched(self):
        make_ss_user("hong@example.com", "홍길동", seat_type="MEMBER")
        make_ss_user("old@example.com", "예전", seat_type="PROVISIONAL_MEMBER")
        remote = FakeRemote()
        remote.queue("/2.0/users", reply(403))
        before = seat_values()
        smartsheet = run_cycle(remote)
        self.assertEqual((smartsheet.kind, smartsheet.status, smartsheet.error), ("full", "ok", FALLBACK_TEXT))
        after = seat_values()
        self.assertEqual({email: after[email] for email in before}, before)
        self.assertFalse(SsUser.objects.get(email="old@example.com").is_deleted)
        self.assertIsNone(after["kim@example.com"])

    def test_users_500_fails_run_without_writes(self):
        make_ss_user("hong@example.com", "홍길동", seat_type="MEMBER")
        remote = FakeRemote()
        remote.queue("/2.0/users", reply(500))
        with capture() as queries:
            smartsheet = run_cycle(remote)
        self.assertEqual((smartsheet.status, smartsheet.error), ("failed", "HTTP 500 GET /users"))
        self.assertEqual(writes_to(["ss_user", "ss_row", "ss_sheet"], queries.captured_queries), [])


@collect_settings
class ShareNameTests(PostgresTestCase):
    @override_settings(SMARTSHEET_WORKSPACES="11,12")
    def test_share_names_overwrite_and_add_missing_people(self):
        make_ss_user("hong@example.com", "길동 홍")
        remote = FakeRemote()
        remote.shares = {
            11: {
                None: share_page(share("hong@example.com", "홍길동(공유)"), last_key="KEY2"),
                "KEY2": share_page(share("New@Example.com", "새사람")),
            },
            12: {None: share_page(share("team@example.com", "팀 그룹", kind="GROUP"))},
        }
        run_full(remote)
        self.assertEqual(SsUser.objects.get(email="hong@example.com").name, "홍길동(공유)")
        newcomer = SsUser.objects.get(email="new@example.com")
        self.assertEqual((newcomer.name, newcomer.seat_type), ("새사람", None))
        self.assertFalse(SsUser.objects.filter(email="team@example.com").exists())
        asked = [
            (params["assetType"], params["assetId"], params["maxItems"], params.get("lastKey"))
            for _, url, params, _ in remote.requests
            if url == f"{SS_BASE}/shares"
        ]
        self.assertEqual(
            asked, [("workspace", 11, 100, None), ("workspace", 11, 100, "KEY2"), ("workspace", 12, 100, None)],
        )


@collect_settings
class GonePeopleTests(PostgresTestCase):
    def setUp(self):
        sheet = make_sheet("시트")
        make_ss_user("gone@example.com", "떠남")
        make_row(9001, sheet, NOW - timedelta(days=3), modifier=make_ss_user("mod@example.com", "수정자"))
        make_row(9002, sheet, NOW - timedelta(days=3), creator=make_ss_user("cre@example.com", "작성자"))
        make_ss_user("asg@example.com", "담당자")
        make_row(9003, sheet, NOW - timedelta(days=3), assignees=[{"email": "asg@example.com", "name": "담당자"}])
        make_row(9004, sheet, NOW - timedelta(days=40), modifier=make_ss_user("old@example.com", "예전"))

    def test_people_missing_from_list_and_recent_rows_marked_deleted(self):
        run_full(FakeRemote())
        deleted = set(SsUser.objects.filter(is_deleted=True).values_list("email", flat=True))
        self.assertEqual(deleted, {"gone@example.com", "old@example.com"})

    def test_deleted_person_in_recent_row_is_revived(self):
        SsUser.objects.filter(email__in=["mod@example.com", "asg@example.com"]).update(is_deleted=True)
        run_full(FakeRemote())
        alive = set(SsUser.objects.filter(is_deleted=False).values_list("email", flat=True))
        self.assertTrue({"mod@example.com", "asg@example.com"} <= alive)

    def test_nothing_marked_deleted_when_users_403(self):
        remote = FakeRemote()
        remote.queue("/2.0/users", reply(403))
        self.assertEqual(run_full(remote), FALLBACK_TEXT)
        self.assertFalse(SsUser.objects.filter(is_deleted=True).exists())

    def test_rows_and_sheets_missing_from_reports_stay(self):
        run_full(FakeRemote())
        self.assertFalse(SsRow.objects.filter(is_deleted=True).exists())
        self.assertFalse(SsSheet.objects.filter(is_deleted=True).exists())
        self.assertEqual(SsRow.objects.filter(id__in=[9001, 9002, 9003, 9004]).count(), 4)


@collect_settings
class FirstDeployTests(PostgresTestCase):
    def test_first_full_run_loads_report_rows_older_than_now(self):
        smartsheet = run_cycle(FakeRemote())
        self.assertEqual((smartsheet.kind, smartsheet.status, smartsheet.error), ("full", "ok", None))
        self.assertEqual(sorted(SsRow.objects.values_list("id", flat=True)), [8001, 8002, 8003, 8004])
        old_row = SsRow.objects.get(id=8002)
        self.assertEqual(old_row.modifier_id, "kim@example.com")
        self.assertEqual(old_row.modified_at, datetime(2026, 12, 1, tzinfo=timezone.utc))
        self.assertTrue(SsRow.objects.get(id=8003).is_risk)
        self.assertEqual(SsRow.objects.get(id=8004).assignees, [{"email": "", "name": "외부인"}])
