import base64
import json
from pathlib import Path
from unittest import mock

import requests
from django.test import SimpleTestCase

from usage.services import http as http_module
from usage.services.http import ApiCallError, Http
from usage.services.jira_api import JiraApi, jira_http
from usage.services.settings_view import CollectConfig
from usage.services.smartsheet_api import SmartsheetApi, smartsheet_http

FIXTURES = Path(__file__).parent / "fixtures"
SECRET = "tok-SECRET-123"


def fixture(name):
    return json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))


def response(status=200, body=None, headers=None):
    reply = mock.Mock()
    reply.status_code = status
    reply.headers = headers or {}
    reply.json.return_value = body if body is not None else {}
    reply.text = "BODY-SECRET"
    return reply


def make_http(*replies):
    sleeps = mock.Mock()
    client = Http("https://example.test/api", {"Authorization": f"Bearer {SECRET}"}, sleep=sleeps)
    request = mock.patch.object(http_module.requests, "request", side_effect=list(replies)).start()
    return client, request, sleeps


class HttpTests(SimpleTestCase):
    def tearDown(self):
        mock.patch.stopall()

    def test_retries_429_then_returns(self):
        client, _, sleeps = make_http(
            response(429, headers={"Retry-After": "5"}),
            response(429),
            response(200, {"ok": 1}),
        )
        self.assertEqual(client.get("/x", {"a": 1}), {"ok": 1})
        self.assertEqual(client.calls, 3)
        self.assertEqual([c.args[0] for c in sleeps.call_args_list], [5, 2])

    def test_retry_after_capped_at_sixty_seconds(self):
        client, _, sleeps = make_http(response(429, headers={"Retry-After": "600"}), response(200, {}))
        client.get("/x", {})
        self.assertEqual(sleeps.call_args.args[0], 60)

    def test_gives_up_after_three_retries(self):
        client, _, _ = make_http(*[response(429)] * 4)
        with self.assertRaises(ApiCallError) as caught:
            client.get("/x", {})
        self.assertEqual(caught.exception.status, 429)
        self.assertEqual(client.calls, 4)

    def test_server_error_has_safe_message(self):
        client, _, _ = make_http(response(500))
        with self.assertRaises(ApiCallError) as caught:
            client.get("/rest/api/3/project/search", {"expand": "insight"})
        error = caught.exception
        self.assertEqual(str(error), "HTTP 500 GET /rest/api/3/project/search")
        self.assertEqual(error.status, 500)
        self.assertEqual(error.endpoint, "/rest/api/3/project/search")
        for secret in (SECRET, "BODY-SECRET", "Bearer", "Authorization"):
            self.assertNotIn(secret, str(error))
            self.assertNotIn(secret, repr(error.args))

    def test_client_error_not_retried(self):
        client, _, sleeps = make_http(response(403))
        with self.assertRaises(ApiCallError) as caught:
            client.post("/x", {"a": 1})
        self.assertEqual(caught.exception.status, 403)
        self.assertEqual(str(caught.exception), "HTTP 403 POST /x")
        sleeps.assert_not_called()

    def test_timeout_becomes_api_call_error(self):
        client, _, _ = make_http(requests.Timeout(f"boom {SECRET}"))
        with self.assertRaises(ApiCallError) as caught:
            client.get("/x", {})
        self.assertIsNone(caught.exception.status)
        self.assertEqual(str(caught.exception), "TIMEOUT GET /x")

    def test_connection_error_becomes_api_call_error(self):
        client, _, _ = make_http(requests.ConnectionError(f"boom {SECRET}"))
        with self.assertRaises(ApiCallError) as caught:
            client.get("/x", {})
        self.assertEqual(str(caught.exception), "NETWORK GET /x")

    def test_request_arguments(self):
        client, request, _ = make_http(response(200, {}))
        client.get("/x", {"a": 1})
        request.assert_called_once_with(
            "GET",
            "https://example.test/api/x",
            headers={"Authorization": f"Bearer {SECRET}"},
            params={"a": 1},
            json=None,
            timeout=30,
        )

    def test_non_json_body_is_error(self):
        reply = response(200)
        reply.json.side_effect = ValueError("bad")
        client, _, _ = make_http(reply)
        with self.assertRaises(ApiCallError) as caught:
            client.get("/x", {})
        self.assertEqual(str(caught.exception), "BAD_JSON GET /x")


class FakeHttp:
    def __init__(self, *bodies):
        self.bodies = list(bodies)
        self.requests = []

    def get(self, path, params):
        self.requests.append(("GET", path, dict(params)))
        return self.next()

    def post(self, path, json):
        self.requests.append(("POST", path, dict(json)))
        return self.next()

    def next(self):
        if not self.bodies:
            raise AssertionError("예상보다 많은 요청")
        body = self.bodies.pop(0)
        if isinstance(body, Exception):
            raise body
        return body


class JiraApiTests(SimpleTestCase):
    def test_search_jql_follows_next_page_token(self):
        http = FakeHttp(fixture("jira_search_page1"), fixture("jira_search_page2"))
        issues = list(JiraApi(http).search_jql("updated >= -2m"))
        self.assertEqual([i["id"] for i in issues], ["10068", "10069", "10070"])
        first, second = http.requests
        self.assertEqual(first[:2], ("POST", "/rest/api/3/search/jql"))
        self.assertEqual(first[2]["jql"], "updated >= -2m")
        self.assertEqual(first[2]["maxResults"], 100)
        self.assertEqual(
            first[2]["fields"],
            [
                "assignee", "reporter", "project", "updated", "created", "status", "statuscategorychangedate",
                "summary", "duedate", "priority", "issuetype", "parent", "customfield_10021",
            ],
        )
        self.assertNotIn("nextPageToken", first[2])
        self.assertEqual(second[2]["nextPageToken"], "CAEaAggD")

    def test_approximate_count(self):
        http = FakeHttp(fixture("jira_count"))
        self.assertEqual(JiraApi(http).approximate_count("updated >= -30d"), 3512)
        self.assertEqual(
            http.requests[0],
            ("POST", "/rest/api/3/search/approximate-count", {"jql": "updated >= -30d"}),
        )

    def test_projects_paginate_by_fifty(self):
        http = FakeHttp(fixture("jira_projects_page1"), fixture("jira_projects_page2"))
        projects = list(JiraApi(http).projects())
        self.assertEqual(len(projects), 51)
        self.assertEqual(
            http.requests[0],
            ("GET", "/rest/api/3/project/search", {"expand": "insight", "startAt": 0, "maxResults": 50}),
        )
        self.assertEqual(http.requests[1][2]["startAt"], 50)

    def test_projects_page_without_is_last_is_error(self):
        page = fixture("jira_projects_page1")
        del page["isLast"]
        http = FakeHttp(page)
        with self.assertRaises(ApiCallError) as caught:
            list(JiraApi(http).projects())
        self.assertEqual(str(caught.exception), "BAD_RESPONSE GET /rest/api/3/project/search")

    def test_assignable(self):
        http = FakeHttp(fixture("jira_assignable"))
        users = JiraApi(http).assignable("ABC")
        self.assertEqual(len(users), 2)
        self.assertEqual(
            http.requests[0],
            ("GET", "/rest/api/3/user/assignable/search", {"project": "ABC", "maxResults": 1000}),
        )

    def test_myself(self):
        http = FakeHttp(fixture("jira_myself"))
        self.assertEqual(JiraApi(http).myself()["accountId"], "acc-bot")
        self.assertEqual(http.requests[0][:2], ("GET", "/rest/api/3/myself"))


class SmartsheetApiTests(SimpleTestCase):
    def test_report_requests_second_page_for_12000_rows(self):
        http = FakeHttp(fixture("ss_report_page1"), fixture("ss_report_page2"))
        rows = list(SmartsheetApi(http).report("123"))
        self.assertEqual([r["id"] for r in rows], [7001, 7002, 7003])
        self.assertEqual(len(http.requests), 2)
        self.assertEqual(
            http.requests[0],
            ("GET", "/reports/123", {"pageSize": 10000, "page": 1, "include": "objectValue"}),
        )
        self.assertEqual(http.requests[1][2]["page"], 2)

    def test_report_single_page(self):
        body = dict(fixture("ss_report_page1"), totalRowCount=2)
        http = FakeHttp(body)
        self.assertEqual(len(list(SmartsheetApi(http).report("123"))), 2)
        self.assertEqual(len(http.requests), 1)

    def test_report_without_total_row_count_is_error(self):
        page = fixture("ss_report_page1")
        del page["totalRowCount"]
        http = FakeHttp(page)
        with self.assertRaises(ApiCallError) as caught:
            list(SmartsheetApi(http).report("123"))
        self.assertEqual(str(caught.exception), "BAD_RESPONSE GET /reports/{id}")

    def test_report_pages_keep_columns(self):
        http = FakeHttp(fixture("ss_report_page1"), fixture("ss_report_page2"))
        pages = list(SmartsheetApi(http).report_pages("123"))
        self.assertEqual(len(pages), 2)
        self.assertEqual(pages[0]["columns"][0]["title"], "Sheet Name")

    def test_report_columns(self):
        http = FakeHttp(fixture("ss_report_page1"))
        columns = SmartsheetApi(http).report_columns("123")
        self.assertEqual([c["title"] for c in columns], ["Sheet Name", "Modified By", "Assigned"])
        self.assertEqual(http.requests[0][1], "/reports/123")
        self.assertEqual(http.requests[0][2]["pageSize"], 1)

    def test_report_head_reads_one_small_page(self):
        http = FakeHttp(fixture("ss_report_page1"))
        page = SmartsheetApi(http).report_head("123")
        self.assertIn("totalRowCount", page)
        self.assertEqual(len(http.requests), 1)
        self.assertEqual(http.requests[0][2]["pageSize"], 1)

    def test_report_head_without_total_is_bad_response(self):
        with self.assertRaises(ApiCallError):
            SmartsheetApi(FakeHttp({"columns": []})).report_head("123")

    def test_plan_users_page_through(self):
        http = FakeHttp(fixture("ss_users_page1"), fixture("ss_users_page2"))
        users = list(SmartsheetApi(http).plan_users("77"))
        self.assertEqual(len(users), 3)
        self.assertEqual(
            http.requests[0],
            ("GET", "/users", {"planId": "77", "include": "lastLogin", "page": 1, "pageSize": 100}),
        )
        self.assertEqual(http.requests[1][2]["page"], 2)

    def test_plan_users_403_propagates(self):
        http = FakeHttp(ApiCallError(403, "GET", "/users"))
        with self.assertRaises(ApiCallError) as caught:
            list(SmartsheetApi(http).plan_users("77"))
        self.assertEqual(caught.exception.status, 403)

    def test_workspace_shares_follow_last_key(self):
        http = FakeHttp(fixture("ss_shares_page1"), fixture("ss_shares_page2"))
        shares = list(SmartsheetApi(http).workspace_shares(555))
        self.assertEqual([s["id"] for s in shares], ["AQ1", "AQ2"])
        self.assertEqual(
            http.requests[0],
            ("GET", "/shares", {"assetType": "workspace", "assetId": 555, "maxItems": 100}),
        )
        self.assertEqual(http.requests[1][2]["lastKey"], "KEY2")

    def test_workspace_metadata(self):
        http = FakeHttp(fixture("ss_workspace_meta"))
        self.assertEqual(SmartsheetApi(http).workspace_metadata(11)["name"], "샘플 워크스페이스")
        self.assertEqual(http.requests[0], ("GET", "/workspaces/11/metadata", {}))

    def test_workspace_children_follow_last_key(self):
        first = {**fixture("ss_workspace_children"), "lastKey": "K2"}
        http = FakeHttp(first, fixture("ss_folder_children"))
        items = list(SmartsheetApi(http).workspace_children(11))
        self.assertEqual(len(items), 3)
        expected = {"childrenResourceTypes": "sheets,folders", "maxItems": 100}
        self.assertEqual(http.requests[0], ("GET", "/workspaces/11/children", expected))
        self.assertEqual(http.requests[1][2], {**expected, "lastKey": "K2"})

    def test_folder_children_path(self):
        http = FakeHttp(fixture("ss_folder_children"))
        self.assertEqual([i["id"] for i in SmartsheetApi(http).folder_children(55)], [333344456])
        self.assertEqual(http.requests[0][1], "/folders/55/children")

    def test_me(self):
        http = FakeHttp(fixture("ss_me"))
        self.assertEqual(SmartsheetApi(http).me()["email"], "bot@example.com")
        self.assertEqual(http.requests[0][:2], ("GET", "/users/me"))


def config():
    return CollectConfig(
        jira_base_url="https://site.atlassian.net/",
        jira_email="bot@example.com",
        jira_token=SECRET,
        jira_site_label="site",
        ss_token="ss-SECRET",
        ss_plan_id="1",
        ss_plan_label="plan",
        ss_report_30d="1",
        ss_report_risk="2",
        ss_report_90d="3",
        ss_workspaces=(1,),
        interval_sec=20,
        daily_at=None,
    )


class HelperTests(SimpleTestCase):
    def test_jira_http_uses_basic_auth(self):
        client = jira_http(config())
        expected = base64.b64encode(f"bot@example.com:{SECRET}".encode()).decode()
        self.assertEqual(client.auth_headers["Authorization"], f"Basic {expected}")
        self.assertEqual(client.base_url, "https://site.atlassian.net")

    def test_smartsheet_http_uses_bearer(self):
        client = smartsheet_http(config())
        self.assertEqual(client.auth_headers["Authorization"], "Bearer ss-SECRET")
        self.assertEqual(client.base_url, "https://api.smartsheet.com/2.0")
