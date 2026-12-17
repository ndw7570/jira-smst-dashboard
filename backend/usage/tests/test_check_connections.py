from io import StringIO
from unittest import mock

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase, override_settings

from usage.services import http as http_module
from usage.services.http import ApiCallError

SECRET = "tok-SECRET-123"
COMMAND = "usage.management.commands.check_connections"
FULL_SETTINGS = dict(
    JIRA_BASE_URL="https://corp.example.test",
    JIRA_EMAIL="who@example.test",
    JIRA_API_TOKEN=SECRET,
    SMARTSHEET_TOKEN=SECRET,
    SMARTSHEET_PLAN_ID="777",
    SMARTSHEET_REPORT_30D="111",
    SMARTSHEET_REPORT_RISK="222",
    SMARTSHEET_REPORT_90D="333",
    SMARTSHEET_WORKSPACES="55,66",
)
BLANK_SETTINGS = {key: "" for key in FULL_SETTINGS}


def column(virtual_id, title, **extra):
    return {"virtualId": virtual_id, "title": title, **extra}


def head(columns, total=12):
    return {"totalRowCount": total, "columns": columns, "rows": []}


COLUMNS_30D = [
    column(1, "Sheet", sheetNameColumn=True),
    column(2, "Modified By", systemColumnType="MODIFIED_BY"),
    column(3, "Created By", systemColumnType="CREATED_BY"),
    column(4, "Status"),
]
COLUMNS_RISK = [
    column(1, "Sheet", sheetNameColumn=True),
    column(2, "Task", primary=True),
    column(3, "R/O Status"),
    column(4, "R/O Desc"),
    column(5, "Assigned To"),
]
COLUMNS_90D = [column(1, "Sheet", sheetNameColumn=True), column(2, "Assigned To")]


def build_jira(users=None):
    api = mock.Mock()
    api.myself.return_value = {"accountId": "x"}
    api.projects.return_value = iter([{"key": "AAA"}, {"key": "BBB"}])
    api.assignable.return_value = users if users is not None else [
        {"emailAddress": "a@example.test"},
        {"emailAddress": "b@example.test"},
        {},
        {"emailAddress": "c@example.test"},
    ]
    return api


def build_smartsheet(failing_report=None):
    api = mock.Mock()
    api.me.return_value = {"email": "who@example.test"}
    heads = {"111": head(COLUMNS_30D), "222": head(COLUMNS_RISK), "333": head(COLUMNS_90D)}

    def report_head(report_id):
        if report_id == failing_report:
            raise ApiCallError(403, "GET", f"/reports/{report_id}")
        return heads[report_id]

    api.report_head.side_effect = report_head
    api.plan_users.side_effect = lambda plan_id: iter([{"email": "u@example.test"}])
    api.workspace_shares.side_effect = lambda workspace_id: iter([{"id": "s"}])
    return api


def run(jira, smartsheet, **overrides):
    out = StringIO()
    settings_for_run = {**FULL_SETTINGS, **overrides}
    with override_settings(**settings_for_run), \
            mock.patch(f"{COMMAND}.JiraApi", return_value=jira), \
            mock.patch(f"{COMMAND}.SmartsheetApi", return_value=smartsheet), \
            mock.patch(f"{COMMAND}.jira_http"), \
            mock.patch(f"{COMMAND}.smartsheet_http"):
        try:
            call_command("check_connections", stdout=out)
            failed = False
        except CommandError:
            failed = True
    return out.getvalue(), failed


class CheckConnectionsTests(SimpleTestCase):
    def test_all_pass(self):
        text, failed = run(build_jira(), build_smartsheet())
        self.assertFalse(failed)
        self.assertNotIn("[실패]", text)
        self.assertIn("[통과] Jira 인증", text)
        self.assertIn("보이는 스페이스: 2개", text)
        self.assertIn("이메일이 보이는 비율 75% (3/4)", text)
        self.assertIn("[통과] Smartsheet 인증", text)
        self.assertIn("[통과] 보고서 30D: 행 12개", text)
        self.assertIn("[통과] 플랜 사용자 조회", text)
        self.assertEqual(text.count("워크스페이스 공유 조회"), 2)
        self.assertIn("실제 수집 전 확인: 보안부서(전용 계정) · CPIO(보관 기간) 승인", text)

    def test_report_403_fails_that_line_and_exits_nonzero(self):
        text, failed = run(build_jira(), build_smartsheet(failing_report="222"))
        self.assertTrue(failed)
        self.assertIn("[실패] 보고서 RISK: HTTP 403 GET /reports/{id}", text)
        self.assertIn("[통과] 보고서 30D", text)
        self.assertIn("[통과] 보고서 90D", text)

    def test_output_has_no_secrets_or_identity(self):
        text, _ = run(build_jira(), build_smartsheet(failing_report="222"))
        for leaked in (SECRET, "who@example.test", "a@example.test", "u@example.test", "777", "AAA", "55", "222", "111"):
            self.assertNotIn(leaked, text)

    def test_missing_report_column_fails_with_collector_wording(self):
        smartsheet = build_smartsheet()
        smartsheet.report_head.side_effect = lambda report_id: head(COLUMNS_90D[:1])
        text, failed = run(build_jira(), smartsheet)
        self.assertTrue(failed)
        self.assertIn("[실패] 보고서 30D: 보고서 칸 없음: modified_by, created_by, status", text)

    def test_missing_config_skips_network_but_checks_other_tool(self):
        jira = build_jira()
        text, failed = run(jira, build_smartsheet(), JIRA_BASE_URL="", JIRA_API_TOKEN="")
        self.assertTrue(failed)
        self.assertIn("[실패] Jira 설정 없음: JIRA_BASE_URL, JIRA_API_TOKEN", text)
        jira.myself.assert_not_called()
        self.assertIn("[통과] Smartsheet 인증", text)

    def test_missing_smartsheet_config_still_checks_jira(self):
        smartsheet = build_smartsheet()
        text, failed = run(build_jira(), smartsheet, SMARTSHEET_REPORT_RISK="")
        self.assertTrue(failed)
        self.assertIn("[실패] Smartsheet 설정 없음: SMARTSHEET_REPORT_RISK", text)
        smartsheet.me.assert_not_called()
        self.assertIn("[통과] Jira 인증", text)

    def test_bad_workspaces_format_fails_smartsheet_without_value(self):
        smartsheet = build_smartsheet()
        text, failed = run(build_jira(), smartsheet, SMARTSHEET_WORKSPACES="9x9")
        self.assertTrue(failed)
        self.assertIn("[실패] Smartsheet 설정 형식 오류: SMARTSHEET_WORKSPACES", text)
        self.assertNotIn("9x9", text)
        smartsheet.me.assert_not_called()
        self.assertIn("[통과] Jira 인증", text)

    def test_jira_auth_failure_reports_status(self):
        jira = build_jira()
        jira.myself.side_effect = ApiCallError(401, "GET", "/rest/api/3/myself")
        text, failed = run(jira, build_smartsheet())
        self.assertTrue(failed)
        self.assertIn("[실패] Jira 인증: HTTP 401 GET /rest/api/3/myself", text)

    def test_no_visible_emails_fails(self):
        text, failed = run(build_jira(users=[{}, {}]), build_smartsheet())
        self.assertTrue(failed)
        self.assertIn("[실패] Jira 배정 가능 인원(첫 스페이스): 이메일이 보이는 비율 0%", text)

    def test_empty_workspaces_is_skipped_not_failed(self):
        text, failed = run(build_jira(), build_smartsheet(), SMARTSHEET_WORKSPACES="")
        self.assertFalse(failed)
        self.assertIn("[건너뜀] 워크스페이스 공유 조회", text)

    def test_workspace_share_403_fails(self):
        smartsheet = build_smartsheet()
        smartsheet.workspace_shares.side_effect = ApiCallError(403, "GET", "/shares")
        text, failed = run(build_jira(), smartsheet)
        self.assertTrue(failed)
        self.assertIn("[실패] 워크스페이스 공유 조회 #1: HTTP 403 GET /shares", text)


    def test_real_http_403_keeps_report_id_out_of_error_and_output(self):
        reply = mock.Mock(status_code=403, headers={})
        reply.json.return_value = {}
        out = StringIO()
        with override_settings(**FULL_SETTINGS),                 mock.patch(f"{COMMAND}.JiraApi", return_value=build_jira()),                 mock.patch(f"{COMMAND}.jira_http"),                 mock.patch.object(http_module.requests, "request", return_value=reply) as request:
            with self.assertRaises(CommandError):
                call_command("check_connections", stdout=out)
        asked = [call.args[1] for call in request.call_args_list]
        self.assertTrue(any("/reports/111" in url for url in asked))
        self.assertIn("HTTP 403 GET /reports/{id}", out.getvalue())
        for leaked in ("111", "222", "333", "777"):
            self.assertNotIn(leaked, out.getvalue())

    def test_api_call_error_templates_numeric_path_segments(self):
        error = ApiCallError(503, "GET", "/reports/302")
        self.assertEqual(str(error), "HTTP 503 GET /reports/{id}")
        self.assertEqual(error.endpoint, "/reports/{id}")
