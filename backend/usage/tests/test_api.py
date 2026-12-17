import json
import time
from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from usage.models import CollectRun, JiraIssue, SsRow
from usage.services.judge import build
from usage.services.snapshot import load_inputs
from usage.tests import factories
from usage.tests.base import PostgresTestCase
from usage.tests.test_snapshot import NOW, NOW_MS, populate, succeed, wipe
from users import tier as tier_svc
from users.models import UserProfile

User = get_user_model()
Tier = UserProfile.Tier
JIRA = CollectRun.Tool.JIRA
SMARTSHEET = CollectRun.Tool.SMARTSHEET
OK = CollectRun.Status.OK
FAILED = CollectRun.Status.FAILED
INCREMENTAL = CollectRun.Kind.INCREMENTAL
DASHBOARD = "/api/usage/dashboard/"
STATUS = "/api/usage/status/"
NO_RUN_MESSAGE = "아직 수집 전입니다"


def person(name, tier):
    user = User.objects.create_user(username=name, password="x")
    UserProfile.objects.create(user=user, role=None)
    tier_svc.set_tier(user, tier)
    user.refresh_from_db()
    return user


class ApiCase(PostgresTestCase):
    def setUp(self):
        self.operator = person("operator", Tier.OPERATOR)
        self.client = APIClient()
        self.client.force_authenticate(self.operator)

    def get(self, path, now=NOW):
        with mock.patch("django.utils.timezone.now", return_value=now):
            return self.client.get(path)

    def results(self, path, now=NOW):
        response = self.get(path, now)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()["results"]


class PermissionTest(ApiCase):
    def test_anonymous_gets_401(self):
        for path in (DASHBOARD, STATUS):
            self.assertEqual(APIClient().get(path).status_code, 401)

    def test_plain_user_gets_403(self):
        client = APIClient()
        client.force_authenticate(person("plain", Tier.USER))
        for path in (DASHBOARD, STATUS):
            self.assertEqual(client.get(path).status_code, 403)

    def test_operator_and_admin_get_200(self):
        for path in (DASHBOARD, STATUS):
            self.assertEqual(self.get(path).status_code, 200)
        self.client.force_authenticate(person("boss", Tier.ADMIN))
        self.assertEqual(self.get(DASHBOARD).status_code, 200)


class DashboardShapeTest(ApiCase):
    def test_r_equals_build_of_load_inputs(self):
        factories.load_golden()
        now_ms = factories.golden_input()["now_ms"]
        results = self.results(DASHBOARD, factories.from_ms(now_ms))
        J_data, S_data = load_inputs(now_ms)
        expected = json.loads(json.dumps(build(J_data, S_data, now_ms)))
        self.assertEqual(results["R"], expected)
        self.assertEqual(set(results), {"R", "J", "S", "site"})
        self.assertEqual(set(results["J"]), {"at", "error", "stale", "last_run"})

    def test_at_is_latest_ok_start_in_ms_and_site_labels(self):
        succeed(JIRA, SMARTSHEET)
        with self.settings(
            JIRA_BASE_URL="https://acme.atlassian.net", JIRA_SITE_LABEL="", SMARTSHEET_PLAN_LABEL="INTERX 플랜",
        ):
            results = self.results(DASHBOARD)
        self.assertEqual(results["J"]["at"], NOW_MS)
        self.assertEqual(results["site"], {"jira": "acme", "smartsheet": "INTERX 플랜"})

    def test_bad_collect_format_does_not_break_dashboard(self):
        succeed(JIRA, SMARTSHEET)
        with self.settings(
            JIRA_BASE_URL="https://acme.atlassian.net", JIRA_SITE_LABEL="", SMARTSHEET_PLAN_LABEL="INTERX 플랜",
            COLLECT_DAILY_AT="3:00", SMARTSHEET_WORKSPACES="12a", COLLECT_INTERVAL_SEC="x",
        ):
            results = self.results(DASHBOARD)
        self.assertEqual(results["site"], {"jira": "acme", "smartsheet": "INTERX 플랜"})

    def test_tool_with_success_has_data_block_and_other_is_null(self):
        succeed(JIRA)
        results = self.results(DASHBOARD)
        self.assertIsNotNone(results["R"]["J"])
        self.assertIsNone(results["R"]["S"])


class ErrorAndStaleTest(ApiCase):
    def test_no_success_run_gives_error_and_no_stale_and_null_r(self):
        results = self.results(DASHBOARD)
        for tool in ("J", "S"):
            self.assertEqual(results[tool]["error"], NO_RUN_MESSAGE)
            self.assertIsNone(results[tool]["stale"])
            self.assertIsNone(results[tool]["at"])
            self.assertIsNone(results["R"][tool])
        self.assertEqual(results["R"]["persons"], [])

    def test_only_failed_runs_still_count_as_never_collected(self):
        factories.make_run(JIRA, INCREMENTAL, FAILED, NOW)
        results = self.results(DASHBOARD)
        self.assertEqual(results["J"]["error"], NO_RUN_MESSAGE)
        self.assertIsNone(results["J"]["stale"])

    def test_last_run_failed_gives_stale_not_error(self):
        succeed(SMARTSHEET)
        factories.make_run(SMARTSHEET, INCREMENTAL, FAILED, NOW + timedelta(minutes=1))
        results = self.results(DASHBOARD, NOW + timedelta(minutes=2))
        self.assertIsNone(results["S"]["error"])
        self.assertEqual(results["S"]["stale"], "Smartsheet 갱신 지연: 마지막 성공 12:00(KST)")
        self.assertIsNotNone(results["R"]["S"])

    def test_old_base_time_gives_stale(self):
        succeed(JIRA)
        fresh = self.results(DASHBOARD, NOW + timedelta(seconds=300))
        self.assertIsNone(fresh["J"]["stale"])
        late = self.results(DASHBOARD, NOW + timedelta(seconds=301))
        self.assertEqual(late["J"]["stale"], "Jira 갱신 지연: 마지막 성공 12:00(KST)")
        self.assertIsNone(late["J"]["error"])

    def test_running_run_is_not_the_last_run_for_stale(self):
        succeed(JIRA)
        factories.make_run(JIRA, INCREMENTAL, CollectRun.Status.RUNNING, NOW + timedelta(minutes=1))
        results = self.results(DASHBOARD, NOW + timedelta(minutes=2))
        self.assertIsNone(results["J"]["stale"])


class StatusTest(ApiCase):
    def test_no_r_and_same_values_as_dashboard(self):
        succeed(JIRA)
        factories.make_run(SMARTSHEET, INCREMENTAL, FAILED, NOW)
        status = self.results(STATUS)
        dashboard = self.results(DASHBOARD)
        self.assertEqual(set(status), {"J", "S"})
        for tool in ("J", "S"):
            self.assertEqual(set(status[tool]), {"at", "error", "stale", "last_run"})
            for key in ("at", "error", "stale", "last_run"):
                self.assertEqual(status[tool][key], dashboard[tool][key])
        self.assertNotIn("R", status)

    def test_last_run_includes_running_and_empty_tool_is_null(self):
        succeed(JIRA)
        running = factories.make_run(JIRA, CollectRun.Kind.FULL, CollectRun.Status.RUNNING, NOW + timedelta(minutes=1))
        status = self.results(STATUS, NOW + timedelta(minutes=2))
        self.assertEqual(status["J"]["last_run"], {
            "kind": "full", "status": "running", "started_at": int(running.started_at.timestamp() * 1000),
            "finished_at": None, "error": None,
        })
        self.assertIsNone(status["S"]["last_run"])

    def test_failed_error_is_one_short_line(self):
        factories.make_run(JIRA, INCREMENTAL, FAILED, NOW)
        CollectRun.objects.update(error="첫 줄 오류\n두 번째 줄 " + "x" * 500)
        error = self.results(STATUS)["J"]["last_run"]["error"]
        self.assertEqual(error, "첫 줄 오류")


class SecretTest(ApiCase):
    def test_responses_carry_no_env_values(self):
        factories.load_golden()
        secrets = ("tok-secret-1", "mail-secret@example.com", "plan-secret-id")
        with self.settings(JIRA_API_TOKEN=secrets[0], JIRA_EMAIL=secrets[1], SMARTSHEET_TOKEN="sm-secret-2",
                           SMARTSHEET_PLAN_ID=secrets[2]):
            for path in (DASHBOARD, STATUS):
                body = self.get(path).content.decode()
                for secret in (*secrets, "sm-secret-2"):
                    self.assertNotIn(secret, body)


class QueryCountTest(ApiCase):
    def count(self, path):
        with CaptureQueriesContext(connection) as seen:
            self.get(path)
        return len(seen)

    def test_query_count_same_for_1x_and_10x(self):
        succeed(JIRA, SMARTSHEET)
        populate(2)
        self.count(DASHBOARD)
        small = {path: self.count(path) for path in (DASHBOARD, STATUS)}
        wipe()
        populate(20)
        large = {path: self.count(path) for path in (DASHBOARD, STATUS)}
        self.assertEqual(small, large)


class VolumeTest(ApiCase):
    def test_3500_issues_and_3000_rows_answer_within_2_seconds(self):
        succeed(JIRA, SMARTSHEET)
        project = factories.make_project("PAY", "결제")
        users = [factories.make_jira_user(f"acc-{n}", f"사람{n}", f"p{n}@example.com") for n in range(100)]
        JiraIssue.objects.bulk_create([
            JiraIssue(
                id=n + 1, project=project, assignee=users[n % 100], reporter=users[(n + 1) % 100],
                updated_at=NOW - timedelta(minutes=n), created_at=NOW - timedelta(days=40),
                status_category="indeterminate", editor_account_ids_7d=[users[n % 100].account_id],
                editor_account_ids_30d=[users[(n + 1) % 100].account_id],
            )
            for n in range(3500)
        ])
        sheet = factories.make_sheet("시트")
        ss_users = [factories.make_ss_user(f"s{n}@example.com", f"시트{n}") for n in range(100)]
        SsRow.objects.bulk_create([
            SsRow(
                id=n + 1, sheet=sheet, modifier=ss_users[n % 100], creator=ss_users[(n + 1) % 100],
                modified_at=NOW - timedelta(minutes=n), created_at=NOW - timedelta(days=3), status="In Progress",
                assignees=[{"email": ss_users[n % 100].email, "name": "x"}], is_risk=n % 10 == 0,
                risk_title="r", risk_status="Open", risk_note="d", risk_assignee="a",
            )
            for n in range(3000)
        ])
        started = time.perf_counter()
        results = self.results(DASHBOARD)
        elapsed = time.perf_counter() - started
        print(f"dashboard 3500 issues / 3000 rows: {elapsed:.3f}s")
        self.assertEqual(len(results["R"]["J"]["issues"]), 3500)
        self.assertLess(elapsed, 2.0)
