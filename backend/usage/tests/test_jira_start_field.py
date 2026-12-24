from io import StringIO
from unittest import mock

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase, override_settings

from usage.services.http import ApiCallError
from usage.tests.test_clients import FakeHttp

COMMAND = "usage.management.commands.jira_start_field"
SECRET = "tok-SECRET-123"
JIRA_SETTINGS = override_settings(
    JIRA_BASE_URL="https://corp.example.test", JIRA_EMAIL="who@example.test", JIRA_API_TOKEN=SECRET,
)
FIELDS = [
    {"id": "summary", "name": "Summary"},
    {"id": "customfield_10015", "name": "Start date"},
    {"id": "customfield_10300", "name": "Planned start date"},
    {"id": "duedate", "name": "Due date"},
]
SECRET_DAY = "2026-12-03"


def issues(*values):
    return {"issues": [
        {"id": str(n), "key": f"SECRETKEY-{n}", "fields": {"customfield_10015": value}}
        for n, value in enumerate(values, start=1)
    ]}


def run(http, *args):
    out = StringIO()
    with mock.patch(f"{COMMAND}.jira_http", return_value=http):
        call_command("jira_start_field", *args, stdout=out)
    return out.getvalue()


@JIRA_SETTINGS
class JiraStartFieldTests(SimpleTestCase):
    def test_lists_start_date_fields_and_filled_percent_without_values(self):
        http = FakeHttp(FIELDS, issues(SECRET_DAY, None, "2026-12-04T09:00:00.000+0900", ""))
        text = run(http)
        self.assertIn("customfield_10015 Start date", text)
        self.assertIn("customfield_10300 Planned start date", text)
        self.assertNotIn("Due date", text)
        self.assertIn("customfield_10015: 채워진 비율 50%", text)
        self.assertIn("customfield_10300: 채워진 비율 0%", text)
        for leaked in (SECRET_DAY, "2026-12-04", "SECRETKEY", SECRET, "who@example.test"):
            self.assertNotIn(leaked, text)

    def test_reads_field_list_then_samples_only_found_fields(self):
        http = FakeHttp(FIELDS, issues(SECRET_DAY))
        run(http, "--sample", "30")
        (field_method, field_path, _), (search_method, search_path, body) = http.requests
        self.assertEqual((field_method, field_path), ("GET", "/rest/api/3/field"))
        self.assertEqual((search_method, search_path), ("POST", "/rest/api/3/search/jql"))
        self.assertEqual(body["fields"], ["customfield_10015", "customfield_10300"])
        self.assertEqual(body["maxResults"], 30)
        self.assertIn("ORDER BY", body["jql"])

    def test_default_sample_is_200_over_pages(self):
        first = {**issues(*[SECRET_DAY] * 100), "nextPageToken": "N1"}
        second = {**issues(*[None] * 100), "nextPageToken": "N2"}
        http = FakeHttp(FIELDS[:2], first, second)
        text = run(http)
        self.assertEqual(len(http.requests), 3)
        self.assertEqual(http.requests[1][2]["maxResults"], 100)
        self.assertIn("customfield_10015: 채워진 비율 50% (최근 티켓 200건)", text)

    def test_stops_at_the_sample_size(self):
        http = FakeHttp(FIELDS[:2], {**issues(*[SECRET_DAY] * 3), "nextPageToken": "N1"})
        text = run(http, "--sample", "2")
        self.assertEqual(len(http.requests), 2)
        self.assertIn("채워진 비율 100% (최근 티켓 2건)", text)

    def test_no_start_field_says_so_and_skips_sampling(self):
        http = FakeHttp(FIELDS[:1])
        text = run(http)
        self.assertEqual(len(http.requests), 1)
        self.assertIn("이름에 「Start date」 가 든 칸이 없습니다", text)

    def test_no_tickets_says_so(self):
        text = run(FakeHttp(FIELDS[:2], {"issues": []}))
        self.assertIn("받은 티켓이 없어 비율을 셀 수 없습니다", text)

    def test_http_error_fails_with_status_only(self):
        http = FakeHttp(ApiCallError(403, "GET", "/rest/api/3/field"))
        with self.assertRaisesMessage(CommandError, "HTTP 403 GET /rest/api/3/field"):
            run(http)

    def test_sample_must_be_positive(self):
        for value in ("0", "-1", "x"):
            with self.subTest(value=value), self.assertRaises(CommandError):
                run(FakeHttp(), "--sample", value)

    @override_settings(JIRA_BASE_URL="", JIRA_API_TOKEN="")
    def test_missing_config_fails_without_network(self):
        http = FakeHttp()
        with self.assertRaisesMessage(CommandError, "Jira 설정 없음: JIRA_BASE_URL, JIRA_API_TOKEN"):
            run(http)
        self.assertEqual(http.requests, [])
