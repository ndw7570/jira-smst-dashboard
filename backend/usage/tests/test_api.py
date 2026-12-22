from datetime import datetime, timedelta, timezone
from unittest import mock

from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from usage.models import CollectRun
from usage.tests import factories
from usage.tests.base import PostgresTestCase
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
NO_RUN_MESSAGE = "아직 수집 전입니다"
NOW = datetime(2026, 12, 17, 3, 0, tzinfo=timezone.utc)
NOW_MS = int(NOW.timestamp() * 1000)


def person(name, tier):
    user = User.objects.create_user(username=name, password="x")
    UserProfile.objects.create(user=user, role=None)
    tier_svc.set_tier(user, tier)
    user.refresh_from_db()
    return user


def succeed(*tools):
    for tool in tools:
        factories.make_run(tool, CollectRun.Kind.INCREMENTAL, CollectRun.Status.OK, NOW)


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
        for path in (DASHBOARD,):
            self.assertEqual(APIClient().get(path).status_code, 401)

    def test_plain_user_gets_403(self):
        client = APIClient()
        client.force_authenticate(person("plain", Tier.USER))
        for path in (DASHBOARD,):
            self.assertEqual(client.get(path).status_code, 403)

    def test_operator_and_admin_get_200(self):
        for path in (DASHBOARD,):
            self.assertEqual(self.get(path).status_code, 200)
        self.client.force_authenticate(person("boss", Tier.ADMIN))
        self.assertEqual(self.get(DASHBOARD).status_code, 200)


class DashboardShapeTest(ApiCase):
    def test_dashboard_has_period_tools_and_tool_states(self):
        succeed(JIRA, SMARTSHEET)
        results = self.results(DASHBOARD)
        self.assertEqual(set(results), {
            "today", "period", "prev", "max_days", "tools", "reclaim_total", "persons", "risk", "risk_jira",
            "risk_jira_total", "J", "S", "site", "tv_enabled",
        })
        for tool in ("J", "S"):
            self.assertEqual(set(results[tool]), {"at", "error", "stale", "last_run", "fill_error"})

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


class ErrorAndStaleTest(ApiCase):
    def test_no_success_run_gives_error_and_no_stale(self):
        results = self.results(DASHBOARD)
        for tool in ("J", "S"):
            self.assertEqual(results[tool]["error"], NO_RUN_MESSAGE)
            self.assertIsNone(results[tool]["stale"])
            self.assertIsNone(results[tool]["at"])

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


class LastRunTest(ApiCase):
    def test_last_run_includes_running_and_empty_tool_is_null(self):
        succeed(JIRA)
        running = factories.make_run(JIRA, CollectRun.Kind.FULL, CollectRun.Status.RUNNING, NOW + timedelta(minutes=1))
        results = self.results(DASHBOARD, NOW + timedelta(minutes=2))
        self.assertEqual(results["J"]["last_run"], {
            "kind": "full", "status": "running", "started_at": int(running.started_at.timestamp() * 1000),
            "finished_at": None, "error": None,
        })
        self.assertIsNone(results["S"]["last_run"])

    def test_failed_error_is_one_short_line(self):
        factories.make_run(JIRA, INCREMENTAL, FAILED, NOW)
        CollectRun.objects.update(error="첫 줄 오류\n두 번째 줄 " + "x" * 500)
        error = self.results(DASHBOARD)["J"]["last_run"]["error"]
        self.assertEqual(error, "첫 줄 오류")


class FillErrorTest(ApiCase):
    def fill(self, status, started_at, error=""):
        return CollectRun.objects.create(
            tool=JIRA, kind=CollectRun.Kind.FILL, status=status, started_at=started_at, error=error,
            fill_day=datetime(2026, 12, 16).date(),
        )

    def test_null_without_fill_runs_and_always_null_for_smartsheet(self):
        succeed(JIRA, SMARTSHEET)
        results = self.results(DASHBOARD)
        self.assertIsNone(results["J"]["fill_error"])
        self.assertIsNone(results["S"]["fill_error"])

    def test_last_fill_failed_gives_error_and_start_in_ms_without_touching_state(self):
        succeed(JIRA)
        failed = self.fill(FAILED, NOW + timedelta(minutes=1), "채우기 오류\n둘째 줄")
        results = self.results(DASHBOARD, NOW + timedelta(minutes=2))
        self.assertEqual(results["J"]["fill_error"], {"error": "채우기 오류", "at": int(failed.started_at.timestamp() * 1000)})
        self.assertEqual(results["J"]["at"], NOW_MS)
        self.assertIsNone(results["J"]["error"])
        self.assertIsNone(results["J"]["stale"])
        self.assertEqual(results["J"]["last_run"]["kind"], "incremental")

    def test_null_when_last_fill_run_is_ok_even_if_an_older_one_failed(self):
        succeed(JIRA)
        self.fill(FAILED, NOW + timedelta(minutes=1), "옛 오류")
        self.fill(OK, NOW + timedelta(minutes=2))
        self.assertIsNone(self.results(DASHBOARD, NOW + timedelta(minutes=3))["J"]["fill_error"])

    def test_failed_fill_is_present_before_any_collection(self):
        self.fill(FAILED, NOW, "채우기 오류")
        results = self.results(DASHBOARD)
        self.assertEqual(results["J"]["error"], NO_RUN_MESSAGE)
        self.assertEqual(results["J"]["fill_error"]["error"], "채우기 오류")


class SecretTest(ApiCase):
    def test_responses_carry_no_env_values(self):
        succeed(JIRA, SMARTSHEET)
        secrets = ("tok-secret-1", "mail-secret@example.com", "plan-secret-id")
        with self.settings(JIRA_API_TOKEN=secrets[0], JIRA_EMAIL=secrets[1], SMARTSHEET_TOKEN="sm-secret-2",
                           SMARTSHEET_PLAN_ID=secrets[2]):
            for path in (DASHBOARD,):
                body = self.get(path).content.decode()
                for secret in (*secrets, "sm-secret-2"):
                    self.assertNotIn(secret, body)
