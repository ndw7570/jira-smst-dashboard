from datetime import datetime, timedelta, timezone

from django.db import connection
from django.test.utils import CaptureQueriesContext

from usage.models import CollectRun, JiraIssue, JiraProject, JiraUser, SsRow, SsSheet, SsUser
from usage.services.snapshot import load_inputs
from usage.tests import factories
from usage.tests.base import PostgresTestCase

NOW = datetime(2026, 12, 17, 3, 0, tzinfo=timezone.utc)
NOW_MS = int(NOW.timestamp() * 1000)
DAY_MS = 86_400_000
JIRA = CollectRun.Tool.JIRA
SMARTSHEET = CollectRun.Tool.SMARTSHEET


def succeed(*tools):
    for tool in tools:
        factories.make_run(tool, CollectRun.Kind.INCREMENTAL, CollectRun.Status.OK, NOW)


def populate(scale):
    project = factories.make_project("PAY", "결제 플랫폼")
    users = [factories.make_jira_user(f"acc-{n}", f"사람{n}", f"p{n}@example.com") for n in range(scale)]
    JiraIssue.objects.bulk_create([
        JiraIssue(
            id=n + 1, project=project, assignee=users[n % scale], reporter=users[(n + 1) % scale],
            updated_at=NOW - timedelta(hours=n), created_at=NOW - timedelta(days=40),
            status_category="done", editor_account_ids_7d=[users[n % scale].account_id],
            editor_account_ids_30d=[users[n % scale].account_id, users[(n + 1) % scale].account_id],
        )
        for n in range(scale * 5)
    ])
    sheet = factories.make_sheet("시트")
    ss_users = [factories.make_ss_user(f"s{n}@example.com", f"시트{n}") for n in range(scale)]
    SsRow.objects.bulk_create([
        SsRow(
            id=n + 1, sheet=sheet, modifier=ss_users[n % scale], creator=ss_users[(n + 1) % scale],
            modified_at=NOW - timedelta(hours=n), created_at=NOW - timedelta(days=3), status="In Progress",
            assignees=[{"email": ss_users[n % scale].email, "name": "x"}], is_risk=n % 3 == 0,
            risk_title="r", risk_status="Open", risk_note="d", risk_assignee="a",
        )
        for n in range(scale * 5)
    ])


def wipe():
    for model in (SsRow, JiraIssue, SsUser, SsSheet, JiraProject, JiraUser):
        model.objects.all().delete()


class SuccessRunGateTest(PostgresTestCase):
    def test_no_run_gives_none_for_both(self):
        self.assertEqual(load_inputs(NOW_MS), (None, None))

    def test_failed_and_running_runs_do_not_count(self):
        factories.make_run(JIRA, CollectRun.Kind.FULL, CollectRun.Status.FAILED, NOW)
        factories.make_run(SMARTSHEET, CollectRun.Kind.FULL, CollectRun.Status.RUNNING, NOW)
        self.assertEqual(load_inputs(NOW_MS), (None, None))

    def test_each_tool_is_gated_by_its_own_success(self):
        succeed(JIRA)
        J_data, S_data = load_inputs(NOW_MS)
        self.assertIsNotNone(J_data)
        self.assertIsNone(S_data)

    def test_any_kind_of_ok_run_counts(self):
        factories.make_run(SMARTSHEET, CollectRun.Kind.FULL, CollectRun.Status.OK, NOW)
        self.assertIsNotNone(load_inputs(NOW_MS)[1])


class JiraInputTest(PostgresTestCase):
    def setUp(self):
        succeed(JIRA)

    def J(self):
        return load_inputs(NOW_MS)[0]

    def test_users_only_assignable_atlassian_active_alive_sorted_by_name_then_id(self):
        factories.make_jira_user("b", "나", "n@example.com")
        factories.make_jira_user("a", "나")
        factories.make_jira_user("c", "가", "g@example.com")
        factories.make_jira_user("app", "봇", account_type="app")
        factories.make_jira_user("off", "퇴사", active=False)
        factories.make_jira_user("free", "비배정", assignable=False)
        factories.make_jira_user("gone", "삭제")
        JiraUser.objects.filter(account_id="gone").update(is_deleted=True)
        users = self.J()["users"]
        self.assertEqual(list(users), ["c", "a", "b"])
        self.assertEqual(users["a"], {"id": "a", "name": "나", "email": ""})
        self.assertEqual(users["c"]["email"], "g@example.com")

    def test_issue_shape_window_order_and_null_rules(self):
        project = factories.make_project("PAY", "결제")
        nameless = factories.make_project("NONAME", "")
        person = factories.make_jira_user("acc-1", "홍", "h@example.com", account_type="", assignable=False)
        factories.make_issue(30, project, NOW - timedelta(days=1), person, None, NOW - timedelta(days=5), "done", None)
        factories.make_issue(5, nameless, NOW - timedelta(days=30), None, person, NOW - timedelta(days=9),
                             "new", NOW - timedelta(days=2))
        factories.make_issue(6, project, NOW - timedelta(days=30, milliseconds=1))
        factories.make_issue(7, project, NOW - timedelta(days=1))
        JiraIssue.objects.filter(id=7).update(is_deleted=True)
        issues = self.J()["issues"]
        self.assertEqual([issue["id"] for issue in issues], ["5", "30"])
        self.assertEqual(issues[0], {
            "id": "5", "p": "NONAME", "a": None,
            "r": {"id": "acc-1", "name": "홍", "email": "h@example.com", "type": "", "active": True},
            "u": NOW_MS - 30 * DAY_MS, "c": NOW_MS - 9 * DAY_MS, "sc": "new", "scd": NOW_MS - 2 * DAY_MS,
        })
        self.assertEqual(issues[1]["a"]["email"], "h@example.com")
        self.assertIsNone(issues[1]["scd"])
        self.assertIsNone(issues[1]["r"])
        self.assertEqual(issues[1]["p"], "결제")
        self.assertIsInstance(issues[1]["u"], int)

    def test_extra_lists_per_editor_newest_first_including_old_issues(self):
        project = factories.make_project("PAY", "결제")
        factories.make_issue(1, project, NOW - timedelta(days=2), editors_7d=["x"], editors_30d=["x", "y"])
        factories.make_issue(2, project, NOW - timedelta(days=1), editors_7d=["x"], editors_30d=["x"])
        factories.make_issue(3, project, NOW - timedelta(days=60), editors_30d=["y"])
        factories.make_issue(4, project, NOW - timedelta(days=1), editors_30d=["z"])
        JiraIssue.objects.filter(id=4).update(is_deleted=True)
        factories.make_issue(5, project, NOW - timedelta(days=1))
        extra = self.J()["extra"]
        self.assertEqual(sorted(extra), ["x", "y"])
        self.assertEqual([item["id"] for item in extra["x"]["u7"]], ["2", "1"])
        self.assertEqual([item["id"] for item in extra["x"]["u30"]], ["2", "1"])
        self.assertEqual(extra["y"]["u7"], [])
        self.assertEqual([item["id"] for item in extra["y"]["u30"]], ["1", "3"])
        self.assertEqual(extra["x"]["u7"][0], {"id": "2", "p": "결제", "u": NOW_MS - DAY_MS})

    def test_projects_alive_sorted_by_key_with_null_total_and_last(self):
        factories.make_project("ZED", "제드", total=3, last_issue_update_at=NOW)
        factories.make_project("ABC", "에이")
        JiraProject.objects.create(id=99, key="DEL", name="삭제", is_deleted=True)
        self.assertEqual(self.J()["projects"], [
            {"key": "ABC", "name": "에이", "total": None, "last": None},
            {"key": "ZED", "name": "제드", "total": 3, "last": NOW_MS},
        ])

    def test_constant_keys(self):
        J_data = self.J()
        self.assertEqual((J_data["assignFail"], J_data["partial"]), (0, 0))
        self.assertEqual(set(J_data), {"users", "issues", "extra", "projects", "assignFail", "partial"})


class SmartsheetInputTest(PostgresTestCase):
    def setUp(self):
        succeed(SMARTSHEET)

    def S(self):
        return load_inputs(NOW_MS)[1]

    def test_seats_only_member_types_alive_sorted_by_email(self):
        factories.make_ss_user("b@example.com", "비", "MEMBER", "ACTIVE")
        factories.make_ss_user("a@example.com", "에이", "PROVISIONAL_MEMBER", None)
        factories.make_ss_user("v@example.com", "뷰어", "VIEWER")
        factories.make_ss_user("d@example.com", "삭제", "MEMBER")
        SsUser.objects.filter(email="d@example.com").update(is_deleted=True)
        S_data = self.S()
        self.assertEqual(S_data["seats"], [
            {"email": "a@example.com", "name": "에이", "status": None, "lastPaidActivity": None, "components": None},
            {"email": "b@example.com", "name": "비", "status": "ACTIVE", "lastPaidActivity": None,
             "components": None},
        ])
        self.assertEqual(S_data["names"], {
            "a@example.com": "에이", "b@example.com": "비", "v@example.com": "뷰어",
        })

    def test_all_seat_types_empty_makes_every_alive_user_a_seat(self):
        factories.make_ss_user("b@example.com", "비", None)
        factories.make_ss_user("a@example.com", "에이", None)
        factories.make_ss_user("d@example.com", "삭제", None)
        SsUser.objects.filter(email="d@example.com").update(is_deleted=True)
        self.assertEqual([seat["email"] for seat in self.S()["seats"]], ["a@example.com", "b@example.com"])

    def test_rows_window_modifier_required_order_and_null_rules(self):
        sheet = factories.make_sheet("시트")
        modifier = factories.make_ss_user("m@example.com", "엠")
        factories.make_row(1, sheet, NOW - timedelta(days=1), modifier)
        factories.make_row(3, sheet, NOW - timedelta(days=1), modifier, modifier, NOW - timedelta(days=2), "Done")
        factories.make_row(2, sheet, NOW - timedelta(hours=1), modifier)
        factories.make_row(4, sheet, NOW - timedelta(days=30), modifier)
        factories.make_row(5, sheet, NOW - timedelta(days=30, milliseconds=1), modifier)
        factories.make_row(6, sheet, NOW - timedelta(hours=1))
        factories.make_row(7, sheet, NOW - timedelta(hours=1), modifier)
        SsRow.objects.filter(id=7).update(is_deleted=True)
        rows = self.S()["rows"]
        self.assertEqual([row["m"] for row in rows], [
            NOW_MS - 3_600_000, NOW_MS - DAY_MS, NOW_MS - DAY_MS, NOW_MS - 30 * DAY_MS,
        ])
        self.assertEqual(rows[0], {"sh": "시트", "mb": "m@example.com", "m": NOW_MS - 3_600_000, "cr": None,
                                   "st": "", "cb": ""})
        self.assertEqual(rows[2], {"sh": "시트", "mb": "m@example.com", "m": NOW_MS - DAY_MS,
                                   "cr": NOW_MS - 2 * DAY_MS, "st": "Done", "cb": "m@example.com"})

    def test_asg_any_age_nonempty_assignees_passthrough(self):
        sheet = factories.make_sheet("시트")
        who = [{"email": "", "name": "홍"}]
        factories.make_row(1, sheet, NOW - timedelta(days=90), assignees=who)
        factories.make_row(2, sheet, NOW - timedelta(days=1), assignees=who)
        factories.make_row(3, sheet, NOW, assignees=[])
        self.assertEqual(self.S()["asg"], [
            {"sh": "시트", "who": who, "st": "", "m": NOW_MS - DAY_MS},
            {"sh": "시트", "who": who, "st": "", "m": NOW_MS - 90 * DAY_MS},
        ])

    def test_risk_rows_map_columns_and_null_to_empty(self):
        sheet = factories.make_sheet("시트")
        factories.make_row(1, sheet, NOW - timedelta(days=1), is_risk=True, risk_title="제목", risk_assignee="담당",
                           risk_status="Open", risk_note="메모", status="진행")
        factories.make_row(2, sheet, NOW, is_risk=True)
        factories.make_row(3, sheet, NOW, is_risk=False, risk_title="아님")
        risk = self.S()["risk"]
        self.assertEqual(len(risk), 2)
        self.assertEqual(risk[0], {"t": "", "sh": "시트", "as": "", "ro": "", "desc": "", "st": "", "m": NOW_MS})
        self.assertEqual(risk[1], {"t": "제목", "sh": "시트", "as": "담당", "ro": "Open", "desc": "메모", "st": "진행",
                                   "m": NOW_MS - DAY_MS})

    def test_constant_keys(self):
        S_data = self.S()
        self.assertEqual(
            (S_data["asgDone"], S_data["asgError"], S_data["riskError"], S_data["partial"]), (True, None, None, 0),
        )


class QueryCountTest(PostgresTestCase):
    def count_queries(self):
        with CaptureQueriesContext(connection) as queries:
            load_inputs(NOW_MS)
        return len(queries)

    def test_query_count_does_not_grow_with_data(self):
        succeed(JIRA, SMARTSHEET)
        populate(3)
        small = self.count_queries()
        wipe()
        populate(30)
        self.assertEqual(self.count_queries(), small)


class GoldenRoundTripTest(PostgresTestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.golden_input = factories.golden_input()

    def loaded(self):
        inserted = factories.load_golden()
        self.assertGreater(inserted, 0)
        return load_inputs(self.golden_input["now_ms"])

    def test_load_golden_makes_one_ok_run_per_tool(self):
        self.loaded()
        self.assertEqual(sorted(CollectRun.objects.filter(status="ok").values_list("tool", flat=True)),
                         ["jira", "smartsheet"])

    def test_jira_representable_parts_equal_input(self):
        J_data, _ = self.loaded()
        expected = self.golden_input["J_data"]
        now_ms = self.golden_input["now_ms"]
        self.assertEqual(J_data["users"], expected["users"])
        self.assertEqual(J_data["projects"], expected["projects"])
        self.assertEqual((J_data["assignFail"], J_data["partial"]), (0, 0))
        self.assertEqual(sorted(J_data["extra"]), sorted(expected["extra"]))
        for account_id, lists in expected["extra"].items():
            for bucket in ("u7", "u30"):
                self.assertEqual(
                    J_data["extra"][account_id][bucket],
                    sorted(lists[bucket], key=lambda item: -item["u"]),
                )
        in_window = [issue for issue in expected["issues"] if issue["u"] >= now_ms - 30 * DAY_MS]
        loaded_by_id = {issue["id"]: issue for issue in J_data["issues"]}
        for issue in in_window:
            self.assertEqual(loaded_by_id[issue["id"]], issue)
        self.assertEqual([issue["id"] for issue in J_data["issues"]], sorted(loaded_by_id, key=int))

    def test_smartsheet_representable_parts_equal_input(self):
        _, S_data = self.loaded()
        expected = self.golden_input["S_data"]
        now_ms = self.golden_input["now_ms"]
        self.assertEqual(S_data["seats"], expected["seats"])
        self.assertEqual(S_data["rows"], [row for row in expected["rows"] if row["m"] >= now_ms - 30 * DAY_MS])
        self.assertEqual(S_data["asg"], expected["asg"])
        self.assertEqual(S_data["risk"], expected["risk"])
        self.assertEqual(S_data["names"]["yoon.seoyeon@example.com"], expected["names"]["yoon.seoyeon@example.com"])
        for key in ("asgDone", "asgError", "riskError", "partial"):
            self.assertEqual(S_data[key], expected[key])
