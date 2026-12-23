import copy
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock

from django.db import connection
from django.test.utils import CaptureQueriesContext, override_settings

from usage.models import CollectRun
from usage.services import http as http_module
from usage.services import runner

FIXTURES = Path(__file__).parent / "fixtures"
JIRA_TOKEN = "jira-SECRET-token-123"
SS_TOKEN = "ss-SECRET-token-456"
JIRA_BASE = "https://site.example.test"
SS_BASE = "https://api.smartsheet.com/2.0"
REPORT_IDS = {"30d": "301", "risk": "302", "90d": "303"}
SHEET_PATH = re.compile(r"/sheets/(\d+)(/columns)?")
BASE_TIME = datetime(2026, 12, 17, 1, 0, tzinfo=timezone.utc)
NOW = datetime(2026, 12, 17, 1, 30, tzinfo=timezone.utc)

collect_settings = override_settings(
    JIRA_BASE_URL=JIRA_BASE,
    JIRA_EMAIL="bot@example.com",
    JIRA_API_TOKEN=JIRA_TOKEN,
    SMARTSHEET_TOKEN=SS_TOKEN,
    SMARTSHEET_PLAN_ID="77",
    SMARTSHEET_REPORT_30D=REPORT_IDS["30d"],
    SMARTSHEET_REPORT_RISK=REPORT_IDS["risk"],
    SMARTSHEET_REPORT_90D=REPORT_IDS["90d"],
    SMARTSHEET_WORKSPACES="",
    COLLECT_INTERVAL_SEC=20,
    COLLECT_DAILY_AT="03:00",
)

without_fill = mock.patch.object(runner, "run_fill", lambda now, config: None)


def fixture(name):
    return json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))


def reply(status=200, body=None, headers=None):
    answer = mock.Mock()
    answer.status_code = status
    answer.headers = headers or {}
    answer.json.return_value = body if body is not None else {}
    answer.text = "BODY-SECRET"
    return answer


class FakeRemote:
    def __init__(self):
        self.jira_pages = [fixture("jira_search_page1"), fixture("jira_search_page2")]
        self.reports = {
            REPORT_IDS["30d"]: fixture("ss_report_30d"),
            REPORT_IDS["risk"]: fixture("ss_report_risk"),
            REPORT_IDS["90d"]: fixture("ss_report_90d"),
        }
        self.plan_user_pages = [fixture("ss_users_page1"), fixture("ss_users_page2")]
        self.shares = {}
        self.workspace_names = {}
        self.children = {}
        self.sheet_pages = [{"pageNumber": 1, "totalPages": 1, "data": []}]
        self.groups = []
        self.sheet_columns = {}
        self.sheet_rows = {}
        self.queued = {}
        self.requests = []
        self.patcher = mock.patch.object(http_module.requests, "request", side_effect=self.handle)

    def __enter__(self):
        self.patcher.start()
        return self

    def __exit__(self, *exc):
        self.patcher.stop()

    def queue(self, url_part, *replies):
        self.queued.setdefault(url_part, []).extend(replies)

    def jira_issues(self):
        return [issue for page in self.jira_pages for issue in page["issues"]]

    def handle(self, method, url, headers=None, params=None, json=None, timeout=None):
        self.requests.append((method, url, copy.deepcopy(params), copy.deepcopy(json)))
        for url_part, replies in self.queued.items():
            if url_part in url and replies:
                return replies.pop(0)
        if url == f"{JIRA_BASE}/rest/api/3/search/jql":
            index = 1 if json.get("nextPageToken") else 0
            return reply(200, copy.deepcopy(self.jira_pages[index]))
        for report_id, body in self.reports.items():
            if url == f"{SS_BASE}/reports/{report_id}":
                return reply(200, copy.deepcopy(body))
        if url == f"{SS_BASE}/users":
            return reply(200, copy.deepcopy(self.plan_user_pages[params["page"] - 1]))
        if url == f"{SS_BASE}/sheets":
            return reply(200, copy.deepcopy(self.sheet_pages[params["page"] - 1]))
        sheet = SHEET_PATH.fullmatch(url[len(SS_BASE):]) if url.startswith(SS_BASE) else None
        if sheet and sheet[2]:
            return reply(200, {"pageNumber": 1, "totalPages": 1,
                               "data": copy.deepcopy(self.sheet_columns.get(int(sheet[1]), []))})
        if sheet:
            return self.sheet_reply(int(sheet[1]), params)
        if url == f"{SS_BASE}/groups":
            listed = [{"id": group["id"], "name": group["name"]} for group in self.groups]
            return reply(200, {"pageNumber": params["page"], "totalPages": 1, "data": listed})
        if url.startswith(f"{SS_BASE}/groups/"):
            group_id = int(url.rsplit("/", 1)[1])
            return reply(200, copy.deepcopy(next(group for group in self.groups if group["id"] == group_id)))
        if url == f"{SS_BASE}/shares":
            return reply(200, copy.deepcopy(self.shares[params["assetId"]][params.get("lastKey")]))
        if url.startswith(f"{SS_BASE}/workspaces/") and url.endswith("/metadata"):
            workspace_id = int(url.split("/")[-2])
            return reply(200, {**fixture("ss_workspace_meta"), "id": workspace_id, "name": self.workspace_names[workspace_id]})
        if url.startswith(SS_BASE) and url.endswith("/children"):
            path = url[len(SS_BASE):]
            return reply(200, copy.deepcopy(self.children[path][(params or {}).get("lastKey")]))
        raise AssertionError(f"예상 밖 요청 {method} {url}")

    def sheet_reply(self, sheet_id, params):
        wanted = {int(column_id) for column_id in params["columnIds"].split(",")}
        columns = [column for column in self.sheet_columns.get(sheet_id, []) if column["id"] in wanted]
        rows = [
            {**row, "cells": [cell for cell in row["cells"] if cell["columnId"] in wanted]}
            for row in self.sheet_rows.get(sheet_id, [])
        ]
        return reply(200, copy.deepcopy({"id": sheet_id, "columns": columns, "rows": rows}))

    def jql_requests(self):
        return [body for method, url, _, body in self.requests if url.endswith("/search/jql")]


def seed_runs(started_at=BASE_TIME):
    for tool in (CollectRun.Tool.JIRA, CollectRun.Tool.SMARTSHEET):
        CollectRun.objects.create(
            tool=tool, kind=CollectRun.Kind.FULL, status=CollectRun.Status.OK,
            started_at=started_at, finished_at=started_at,
        )


def writes_to(tables, queries):
    found = []
    for query in queries:
        sql = query["sql"].upper()
        if not sql.startswith(("INSERT", "UPDATE", "DELETE")):
            continue
        if any(f'"{table.upper()}"' in sql for table in tables):
            found.append(query["sql"])
    return found


def capture():
    return CaptureQueriesContext(connection)
