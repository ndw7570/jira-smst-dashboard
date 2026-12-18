from datetime import date

from django.db import connection
from django.test import override_settings
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from usage.tests.factories import make_account_days, make_activity, make_jira_user
from usage.tests.table_data import ALPHA, make_jira_table, make_ss_table
from usage.tests.test_api import ApiCase, Tier, person
from usage.tests.test_tool_summary import clear, grow

DAY = "/api/usage/day/"
DASHBOARD = "/api/usage/dashboard/"
DAY_KEYS = {"tool", "day", "items", "people", "persons", "outsiders", "units"}


def day_path(tool, day):
    return f"{DAY}?tool={tool}&day={day}"


@override_settings(ACTIVITY_BACKFILL_DAYS=30)
class JiraDayTest(ApiCase):
    def setUp(self):
        super().setUp()
        make_jira_table()

    def test_outsider_only_day(self):
        results = self.results(day_path("jira", "2026-12-17"))
        self.assertEqual(set(results), DAY_KEYS)
        self.assertEqual(results, {
            "tool": "jira", "day": "2026-12-17", "items": 1, "people": 1, "persons": [], "outsiders": 1,
            "units": [{"id": f"j:{ALPHA}", "name": "Alpha", "value": 1, "people": 1}],
        })

    def test_listed_person_day(self):
        results = self.results(day_path("jira", "2026-12-15"))
        self.assertEqual(results["persons"], [{"name": "user A", "email": "a@x.test", "count": 1}])
        self.assertEqual((results["items"], results["people"], results["outsiders"]), (1, 1, 0))

    def test_items_match_dashboard_daily(self):
        daily = self.results(DASHBOARD + "?from=2026-12-01&to=2026-12-17")["tools"]["jira"]["daily"]
        for point in daily:
            with self.subTest(day=point["day"]):
                self.assertEqual(self.results(day_path("jira", point["day"]))["items"], point["value"])

    def test_persons_use_that_days_list(self):
        make_activity("jira", "B", date(2026, 12, 12), 5, ALPHA)
        make_activity("jira", "B", date(2026, 12, 13), 6, ALPHA)
        self.assertEqual([p["name"] for p in self.results(day_path("jira", "2026-12-12"))["persons"]], ["user B"])
        results = self.results(day_path("jira", "2026-12-13"))
        self.assertEqual((results["persons"], results["outsiders"]), ([], 1))

    def test_persons_merge_and_sort(self):
        make_jira_user("A2", "user A second", email="A@x.test")
        make_account_days("jira", [date(2026, 12, 14)], ["A2"])
        for user_key, item in (("A", 7), ("A2", 8), ("C", 9), ("C", 10), ("E", 11)):
            make_activity("jira", user_key, date(2026, 12, 14), item, ALPHA)
        results = self.results(day_path("jira", "2026-12-14"))
        self.assertEqual(results["persons"], [
            {"name": "user A", "email": "a@x.test", "count": 2},
            {"name": "user C", "email": "c@x.test", "count": 2},
        ])
        self.assertEqual((results["items"], results["people"], results["outsiders"]), (5, 4, 1))

    def test_quiet_day_is_empty(self):
        self.assertEqual(self.results(day_path("jira", "2026-12-10")), {
            "tool": "jira", "day": "2026-12-10", "items": 0, "people": 0, "persons": [], "outsiders": 0,
            "units": [],
        })

    @override_settings(DASHBOARD_MAX_DAYS=10)
    def test_bad_requests_are_400(self):
        self.assertEqual(self.get(day_path("jira", "2026-12-08")).status_code, 200)
        for query in ("tool=jira&day=2026-12-19", "tool=jira&day=2026-12-18", "tool=jira&day=2026-12-07",
                      "tool=jira&day=2026-13-01", "tool=jira&day=20261215", "tool=jira", "tool=github&day=2026-12-15",
                      "day=2026-12-15"):
            with self.subTest(query=query):
                response = self.get(f"{DAY}?{query}")
                self.assertEqual(response.status_code, 400)
                body = response.json()
                self.assertEqual(body["code"], "INVALID_DAY")
                self.assertEqual(body["code_no"], 40007)

    def test_permissions(self):
        self.assertEqual(APIClient().get(day_path("jira", "2026-12-15")).status_code, 401)
        client = APIClient()
        client.force_authenticate(person("plain", Tier.USER))
        self.assertEqual(client.get(day_path("jira", "2026-12-15")).status_code, 403)


@override_settings(ACTIVITY_BACKFILL_DAYS=30)
class SmartsheetDayTest(ApiCase):
    def setUp(self):
        super().setUp()
        make_ss_table()

    def test_units_are_sheets(self):
        results = self.results(day_path("smartsheet", "2026-12-17"))
        self.assertEqual(results["units"], [
            {"id": "s:12", "name": "S2", "value": 1, "people": 1},
            {"id": "s:13", "name": "S3", "value": 1, "people": 1},
        ])
        self.assertEqual(results["persons"], [{"name": "user a", "email": "a@x.test", "count": 1}])
        self.assertEqual((results["items"], results["people"], results["outsiders"]), (2, 2, 1))

    def test_two_people_on_one_sheet(self):
        results = self.results(day_path("smartsheet", "2026-12-16"))
        self.assertEqual(results["units"], [{"id": "s:11", "name": "S1", "value": 2, "people": 2}])
        self.assertEqual(results["persons"], [
            {"name": "user a", "email": "a@x.test", "count": 1},
            {"name": "user b", "email": "b@x.test", "count": 1},
        ])

    def test_items_match_dashboard_daily(self):
        daily = self.results(DASHBOARD + "?from=2026-12-01&to=2026-12-17")["tools"]["smartsheet"]["daily"]
        for point in daily:
            with self.subTest(day=point["day"]):
                self.assertEqual(self.results(day_path("smartsheet", point["day"]))["items"], point["value"])


@override_settings(ACTIVITY_BACKFILL_DAYS=30)
class DayQueryCountTest(ApiCase):
    def query_count(self, tool, factor):
        clear()
        grow(factor)
        with CaptureQueriesContext(connection) as ctx:
            self.results(day_path(tool, "2026-12-16"))
        return len(ctx.captured_queries)

    def test_query_count_fixed(self):
        self.get(day_path("jira", "2026-12-16"))
        for tool in ("jira", "smartsheet"):
            with self.subTest(tool=tool):
                self.assertEqual(self.query_count(tool, 10), self.query_count(tool, 1))
