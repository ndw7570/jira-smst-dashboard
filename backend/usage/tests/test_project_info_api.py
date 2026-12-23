from datetime import UTC, date, datetime, timedelta

from django.test import override_settings

from usage.models import CollectRun, JiraIssue, JiraProject, MetricDay, SsSheet
from usage.tests.factories import make_activity, make_issue, make_jira_user, make_project, make_run
from usage.tests.table_data import ALPHA, BETA, TODAY, make_jira_table, make_ss_table
from usage.tests.test_api import ApiCase, succeed

DASHBOARD = "/api/usage/dashboard/?from=2026-12-11&to=2026-12-17"
UNIT = "/api/usage/unit/?from=2026-12-11&to=2026-12-17&id="
INFO_KEYS = {"owner", "progress", "created", "first_activity"}


def top_node(tree, node_id):
    return next(node for node in tree if node["id"] == node_id)


@override_settings(ACTIVITY_BACKFILL_DAYS=30)
class JiraProjectInfoApiTest(ApiCase):
    def setUp(self):
        super().setUp()
        make_jira_table()
        JiraProject.objects.filter(id=ALPHA).update(
            lead_id="A", issue_total=40, done_total=25,
            created_at=datetime(2026, 3, 13, 16, tzinfo=UTC), created_estimated=True,
        )
        JiraProject.objects.filter(id=BETA).update(issue_total=0, done_total=0)

    def test_tree_node_has_owner_progress_created_first_activity(self):
        tree = self.results(DASHBOARD)["tools"]["jira"]["tree"]
        alpha = top_node(tree, f"j:{ALPHA}")
        self.assertEqual(alpha["owner"], {"name": "user A", "email": "a@x.test"})
        self.assertEqual(alpha["progress"], {"done": 25, "total": 40})
        self.assertEqual(alpha["created"], {"day": "2026-03-14", "estimated": True})
        self.assertEqual(alpha["first_activity"], {"day": "2026-12-05", "before_history": False})
        self.assertTrue(all(set(child) & INFO_KEYS == set() for child in alpha["children"]))

    def test_quiet_space_has_info_and_zero_tickets_has_no_progress(self):
        quiet = self.results(DASHBOARD)["tools"]["jira"]["quiet"]
        beta = next(unit for unit in quiet if unit["id"] == f"j:{BETA}")
        self.assertEqual(
            {key: beta[key] for key in INFO_KEYS},
            {"owner": None, "progress": None, "created": None, "first_activity": None},
        )

    def test_activity_on_history_start_reads_before_history(self):
        make_activity("jira", "A", date(2026, 10, 20), 1, BETA)
        quiet = self.results(DASHBOARD)["tools"]["jira"]["quiet"]
        beta = next(unit for unit in quiet if unit["id"] == f"j:{BETA}")
        self.assertEqual(beta["first_activity"], {"day": "2026-11-01", "before_history": True})

    def test_unit_matches_tree_node(self):
        tree = self.results(DASHBOARD)["tools"]["jira"]["tree"]
        unit = self.results(UNIT + f"j:{ALPHA}")
        for key in INFO_KEYS:
            self.assertEqual(unit[key], top_node(tree, f"j:{ALPHA}")[key])
        quiet = self.results(UNIT + f"j:{BETA}")
        self.assertEqual(quiet["progress"], None)


@override_settings(ACTIVITY_BACKFILL_DAYS=30)
class SmartsheetInfoApiTest(ApiCase):
    def setUp(self):
        super().setUp()
        make_ss_table()
        SsSheet.objects.filter(id=11).update(
            owner_id="b@x.test", created_at=datetime(2026, 5, 1, 1, tzinfo=UTC), row_total=8, done_total=3,
        )
        SsSheet.objects.filter(id=12).update(row_total=0, done_total=0)
        SsSheet.objects.filter(id=14).update(row_total=5, done_total=0)

    def test_sheet_has_owner_created_and_progress(self):
        tree = self.results(DASHBOARD)["tools"]["smartsheet"]["tree"]
        workspace = top_node(tree, "w:1")
        sheet = top_node(workspace["children"], "s:11")
        self.assertEqual(sheet["owner"], {"name": "user b", "email": "b@x.test"})
        self.assertEqual(sheet["progress"], {"done": 3, "total": 8})
        self.assertIsNone(top_node(top_node(tree, "w:2")["children"], "s:12")["progress"])
        self.assertIsNone(top_node(top_node(tree, "w:other")["children"], "s:13")["progress"])
        self.assertEqual(sheet["created"], {"day": "2026-05-01", "estimated": False})
        self.assertEqual(sheet["first_activity"], {"day": "2026-12-08", "before_history": False})
        self.assertEqual((workspace["owner"], workspace["progress"], workspace["created"]), (None, None, None))
        self.assertEqual(workspace["first_activity"], {"day": "2026-12-08", "before_history": False})

    def test_unit_sheet_and_workspace(self):
        sheet = self.results(UNIT + "s:11")
        self.assertEqual(sheet["owner"], {"name": "user b", "email": "b@x.test"})
        self.assertEqual(sheet["progress"], {"done": 3, "total": 8})
        quiet_sheet = self.results(UNIT + "s:14")
        self.assertEqual((quiet_sheet["owner"], quiet_sheet["first_activity"]), (None, None))
        self.assertEqual(quiet_sheet["progress"], {"done": 0, "total": 5})
        self.assertIsNone(self.results(UNIT + "s:12")["progress"])
        self.assertIsNone(self.results(UNIT + "w:1")["progress"])
        other = self.results(UNIT + "w:other")
        self.assertIsNone(other["progress"])
        self.assertEqual(other["first_activity"], {"day": "2026-12-03", "before_history": False})


@override_settings(ACTIVITY_BACKFILL_DAYS=30, JIRA_BASE_URL="https://site.example.test/")
class JiraRiskApiTest(ApiCase):
    def setUp(self):
        super().setUp()
        make_run("jira", "full", "ok", datetime(2026, 12, 1, tzinfo=UTC))
        succeed("smartsheet")
        hong = make_jira_user("acc-hong", "홍길동", email="hong@x.test")
        project = make_project("ABC", "에이비씨", project_id=10001)
        moment = datetime(2026, 12, 16, 1, tzinfo=UTC)
        make_issue(1, project, moment, assignee=hong)
        make_issue(2, project, moment)
        make_issue(3, project, moment)
        make_issue(4, project, moment)
        make_issue(5, project, moment)
        JiraIssue.objects.filter(id=1).update(
            is_risk=True, issue_key="ABC-1", summary="가" * 150, due_date=date(2026, 12, 10), priority="High",
        )
        JiraIssue.objects.filter(id=2).update(
            is_risk=True, issue_key="ABC-2", summary="깃발", due_date=None, priority="Low", flagged=True,
        )
        JiraIssue.objects.filter(id=3).update(
            is_risk=True, issue_key="ABC-3", summary="이른 기한", due_date=date(2026, 11, 30), priority="Highest",
        )
        JiraIssue.objects.filter(id=4).update(is_risk=True, issue_key="ABC-4", is_deleted=True)
        JiraIssue.objects.filter(id=5).update(issue_key="ABC-5", due_date=date(2026, 12, 1), priority="High")
        for day, open_total, overdue in ((date(2026, 12, 16), 900, 700), (TODAY, 1200, 803)):
            MetricDay.objects.create(day=day, tool="jira", name="open_total", value=open_total)
            MetricDay.objects.create(day=day, tool="jira", name="overdue_open", value=overdue)
        MetricDay.objects.create(day=TODAY, tool="jira", name="seats_bought", value=150)

    def test_risk_rows_sorted_by_due_with_total(self):
        results = self.results(DASHBOARD)
        rows = results["risk_jira"]
        self.assertEqual([row["key"] for row in rows], ["ABC-3", "ABC-1", "ABC-2"])
        self.assertEqual(rows[1], {
            "key": "ABC-1", "project": "에이비씨", "summary": "가" * 100, "assignee": "홍길동", "due": "2026-12-10",
            "overdue_days": 7, "priority": "High", "flagged": False, "status": "진행 중", "updated": "2026-12-16",
            "url": "https://site.example.test/browse/ABC-1",
        })
        self.assertEqual((rows[2]["due"], rows[2]["overdue_days"], rows[2]["flagged"], rows[2]["assignee"]),
                         (None, None, True, ""))
        self.assertEqual(results["risk_jira_total"], {"overdue_open": 803, "open_total": 1200, "day": "2026-12-17"})

    def test_period_does_not_change_risk(self):
        older = self.results("/api/usage/dashboard/?from=2026-11-01&to=2026-11-07")
        self.assertEqual([row["key"] for row in older["risk_jira"]], ["ABC-3", "ABC-1", "ABC-2"])

    def test_no_metric_gives_null_total(self):
        MetricDay.objects.all().delete()
        self.assertIsNone(self.results(DASHBOARD)["risk_jira_total"])

    def test_jira_error_nulls_jira_risk(self):
        CollectRun.objects.filter(tool="jira").delete()
        make_run("jira", "incremental", "failed", datetime(2026, 12, 17, 2, tzinfo=UTC))
        results = self.results(DASHBOARD)
        self.assertIsNone(results["risk_jira"])
        self.assertIsNone(results["risk_jira_total"])

    def test_tv_has_no_project_owner_or_jira_risk(self):
        response = self.get("/api/usage/tv/", now=datetime(2026, 12, 17, 3, tzinfo=UTC))
        self.assertEqual(response.status_code, 200)
        body = response.content.decode()
        self.assertNotIn("risk_jira", body)
        self.assertNotIn("hong@x.test", body)
        self.assertNotIn("\"owner\"", body)

    def test_old_issue_due_today_has_zero_days(self):
        JiraIssue.objects.filter(id=1).update(due_date=TODAY)
        row = next(row for row in self.results(DASHBOARD)["risk_jira"] if row["key"] == "ABC-1")
        self.assertEqual(row["overdue_days"], 0)
        JiraIssue.objects.filter(id=1).update(due_date=TODAY + timedelta(days=3))
        row = next(row for row in self.results(DASHBOARD)["risk_jira"] if row["key"] == "ABC-1")
        self.assertIsNone(row["overdue_days"])
