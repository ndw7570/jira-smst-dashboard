from datetime import datetime, timedelta, timezone
from unittest import mock

from django.test import override_settings

from usage.models import AccountDay, AccountEvent, AccountState, SsRow, SsSheet, SsUser, SsWorkspace
from usage.services import full_smartsheet, runner
from usage.services.http import Http
from usage.services.smartsheet_api import SmartsheetApi
from usage.tests.base import PostgresTestCase
from usage.tests.factories import make_account_days, make_row, make_sheet, make_ss_user, make_workspace
from usage.tests.fake_remote import NOW, SS_BASE, FakeRemote, capture, collect_settings, reply, writes_to

FALLBACK_TEXT = "users 권한 없음, 대체 사용"


def run_full(remote, now=NOW):
    with remote:
        return full_smartsheet.run(SmartsheetApi(Http(SS_BASE, {})), now)


def run_cycle(remote, now=NOW):
    with remote, mock.patch.object(runner.full_jira, "run", return_value=None):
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
        make_ss_user("hong@example.com", "예전 이름", seat_type="VIEWER", status="DEACTIVATED")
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
        remote.workspace_names = {11: "첫째", 12: "둘째"}
        remote.children = {"/workspaces/11/children": children(), "/workspaces/12/children": children()}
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


def sheet_item(sheet_id, name="시트"):
    return {"id": sheet_id, "name": name, "resourceType": "sheet"}


def folder_item(folder_id):
    return {"id": folder_id, "name": "폴더", "resourceType": "folder"}


def children(*items):
    return {None: {"lastKey": "", "data": list(items)}}


def workspace_remote(**tree):
    remote = FakeRemote()
    remote.workspace_names = {11: "첫째", 12: "둘째"}
    remote.shares = {11: {None: share_page()}, 12: {None: share_page()}}
    remote.children = {path.replace("_", "/"): value for path, value in tree.items()}
    return remote


@override_settings(SMARTSHEET_WORKSPACES="11")
@collect_settings
class WorkspaceTests(PostgresTestCase):
    def test_folder_sheet_gets_workspace(self):
        remote = workspace_remote(**{
            "_workspaces_11_children": children(folder_item(1)),
            "_folders_1_children": children(folder_item(2)),
            "_folders_2_children": children(sheet_item(500, "깊은 시트")),
        })
        run_full(remote)
        sheet = SsSheet.objects.get(id=500)
        self.assertEqual((sheet.workspace_id, sheet.name), (11, "깊은 시트"))
        self.assertEqual(SsWorkspace.objects.get(id=11).name, "첫째")

    def test_sheet_nowhere_null(self):
        sheet = make_sheet("떠돌이")
        SsSheet.objects.filter(id=sheet.id).update(workspace=make_workspace(11, "첫째"))
        run_full(workspace_remote(_workspaces_11_children=children()))
        self.assertIsNone(SsSheet.objects.get(id=sheet.id).workspace_id)

    def test_removed_workspace_deleted(self):
        make_workspace(12, "빠진 곳")
        run_full(workspace_remote(_workspaces_11_children=children()))
        self.assertTrue(SsWorkspace.objects.get(id=12).is_deleted)
        self.assertFalse(SsWorkspace.objects.get(id=11).is_deleted)

    def test_workspace_404_deleted(self):
        make_workspace(11, "첫째")
        remote = workspace_remote()
        remote.queue("/workspaces/11/metadata", reply(404))
        run_full(remote)
        self.assertTrue(SsWorkspace.objects.get(id=11).is_deleted)

    @override_settings(SMARTSHEET_WORKSPACES="11,12")
    def test_workspace_failure_changes_nothing(self):
        make_workspace(11, "첫째")
        sheet = make_sheet("옛 시트")
        SsSheet.objects.filter(id=sheet.id).update(workspace_id=11)
        remote = workspace_remote(_workspaces_11_children=children(sheet_item(500)))
        remote.queue("/workspaces/12/metadata", reply(500))
        smartsheet = run_cycle(remote)
        self.assertEqual(smartsheet.status, "failed")
        self.assertEqual(set(SsSheet.objects.values_list("id", "workspace_id")), {(sheet.id, 11)})

    def test_folder_visited_once(self):
        remote = workspace_remote(
            _workspaces_11_children=children(folder_item(1), folder_item(1)),
            _folders_1_children=children(sheet_item(500)),
        )
        run_full(remote)
        folder_calls = [url for _, url, _, _ in remote.requests if url.endswith("/folders/1/children")]
        self.assertEqual(len(folder_calls), 1)


@collect_settings
class AccountDayTests(PostgresTestCase):
    def test_unlisted_user_cleared(self):
        modifier = make_ss_user("x@example.com", "엑스")
        make_row(9100, make_sheet("시트"), NOW - timedelta(days=10), modifier=modifier)
        make_account_days("smartsheet", [NOW.date() - timedelta(days=1)], ["x@example.com"])
        run_full(FakeRemote())
        user = SsUser.objects.get(email="x@example.com")
        self.assertEqual((user.seat_type, user.status, user.is_deleted), (None, None, False))
        self.assertFalse(AccountDay.objects.filter(tool="smartsheet", day=NOW.date(), user_key="x@example.com").exists())
        event = AccountEvent.objects.get(tool="smartsheet", user_key="x@example.com")
        self.assertEqual((event.kind, event.reason), ("removed", "deleted"))

    def test_seat_change_event(self):
        make_account_days("smartsheet", [NOW.date() - timedelta(days=1)], ["hong@example.com"])
        remote = FakeRemote()
        remote.plan_user_pages[0]["data"][0]["seatType"] = "GUEST"
        remote.plan_user_pages[0]["data"][0]["seatTypeLastChangedAt"] = "2026-12-10T05:00:00Z"
        run_full(remote)
        event = AccountEvent.objects.get(tool="smartsheet", user_key="hong@example.com")
        self.assertEqual((event.kind, event.reason), ("changed", "seat_changed"))
        self.assertEqual(event.changed_at, datetime(2026, 12, 10, 5, 0, tzinfo=timezone.utc))

    def test_plan_403_no_account_day(self):
        make_ss_user("hong@example.com", "홍길동", seat_type="MEMBER")
        remote = FakeRemote()
        remote.queue("/2.0/users", reply(403))
        self.assertEqual(run_full(remote), FALLBACK_TEXT)
        self.assertEqual(SsUser.objects.get(email="hong@example.com").seat_type, "MEMBER")
        self.assertFalse(AccountDay.objects.filter(tool="smartsheet", day=NOW.date()).exists())
        self.assertFalse(AccountEvent.objects.filter(tool="smartsheet", day=NOW.date()).exists())

    def test_account_day_written_after_plan_success(self):
        run_full(FakeRemote())
        keys = set(AccountDay.objects.filter(tool="smartsheet", day=NOW.date()).values_list("user_key", flat=True))
        self.assertEqual(keys, {"hong@example.com", "kim@example.com", "lee@example.com"})


@collect_settings
class AccountStateTests(PostgresTestCase):
    def remote_with_groups(self):
        remote = FakeRemote()
        remote.plan_user_pages[0]["data"][0].update({"admin": True, "licensedSheetCreator": True})
        remote.groups = [
            {"id": 7, "name": "운영", "members": [{"email": "HONG@example.com"}, {"email": "kim@example.com"}]},
            {"id": 3, "name": "개발", "members": [{"email": "hong@example.com"}]},
        ]
        return remote

    def test_state_saved_with_permission_fields_and_groups(self):
        self.assertIsNone(run_full(self.remote_with_groups()))
        saved = dict(AccountState.objects.filter(tool="smartsheet", day=NOW.date()).values_list("user_key", "state"))
        self.assertEqual(set(saved), {"hong@example.com", "kim@example.com", "lee@example.com"})
        self.assertEqual(saved["hong@example.com"], {
            "status": "ACTIVE", "seat_type": "MEMBER", "admin": True, "licensed_sheet_creator": True,
            "group_admin": False, "resource_viewer": False, "groups": [3, 7],
        })
        self.assertEqual(saved["lee@example.com"]["groups"], [])

    def test_group_change_from_yesterday_is_permission_event(self):
        yesterday = NOW.date() - timedelta(days=1)
        make_account_days("smartsheet", [yesterday], ["hong@example.com", "kim@example.com", "lee@example.com"])
        AccountState.objects.create(
            day=yesterday, tool="smartsheet", user_key="kim@example.com",
            state={"admin": False, "licensed_sheet_creator": False, "group_admin": False, "resource_viewer": False,
                   "groups": []},
        )
        run_full(self.remote_with_groups())
        event = AccountEvent.objects.get(tool="smartsheet", user_key="kim@example.com")
        self.assertEqual((event.kind, event.reason, event.detail), ("changed", "permission", "그룹 추가 운영"))

    def test_groups_failure_keeps_run_and_skips_group_compare(self):
        remote = FakeRemote()
        remote.queue("/2.0/groups", reply(403))
        with self.assertLogs("usage.services.full_smartsheet", level="ERROR"):
            notice = run_full(remote)
        self.assertEqual(notice, "그룹 구성원 받기 실패, 그룹 비교 건너뜀")
        saved = AccountState.objects.get(tool="smartsheet", day=NOW.date(), user_key="hong@example.com").state
        self.assertNotIn("groups", saved)
        self.assertEqual(AccountDay.objects.filter(tool="smartsheet", day=NOW.date()).count(), 3)

    def test_plan_403_writes_no_state(self):
        remote = FakeRemote()
        remote.queue("/2.0/users", reply(403))
        run_full(remote)
        self.assertFalse(AccountState.objects.exists())
