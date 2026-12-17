from django.core.management.base import BaseCommand, CommandError

from usage.services.http import ApiCallError
from usage.services.incremental import REPORT30_REQUIRED, REPORT90_REQUIRED, RISK_REQUIRED
from usage.services.jira_api import JiraApi, jira_http
from usage.services.settings_view import collect_config, missing_keys
from usage.services.smartsheet_api import SmartsheetApi, smartsheet_http
from usage.services.upsert_smartsheet import ReportShapeError, columns_of

PASS = "[통과]"
FAIL = "[실패]"
SKIP = "[건너뜀]"
REMINDER = "실제 수집 전 확인: 보안부서(전용 계정) · CPIO(보관 기간) 승인"


class Command(BaseCommand):
    help = "Jira · Smartsheet 연결을 읽기 전용으로 점검한다"

    def handle(self, *args, **options):
        self.failed = False
        config = collect_config()
        self.check_jira(config)
        self.check_smartsheet(config)
        self.stdout.write(REMINDER)
        if self.failed:
            raise CommandError("연결 점검에 실패한 항목이 있습니다")

    def say(self, mark, text):
        if mark == FAIL:
            self.failed = True
        self.stdout.write(f"{mark} {text}")

    def attempt(self, label, action):
        try:
            detail = action()
        except ApiCallError as error:
            self.say(FAIL, f"{label}: {self.reason(error)}")
            return False
        except ReportShapeError as error:
            self.say(FAIL, f"{label}: {error}")
            return False
        self.say(PASS, f"{label}: {detail}" if detail else label)
        return True

    def reason(self, error):
        status = f"HTTP {error.status}" if error.status is not None else "응답 없음"
        return f"{status} {error.method} {error.endpoint}"

    def missing(self, tool_label, tool):
        keys = missing_keys(tool)
        if keys:
            self.say(FAIL, f"{tool_label} 설정 없음: {', '.join(keys)}")
        return bool(keys)

    def check_jira(self, config):
        if self.missing("Jira", "jira"):
            return
        api = JiraApi(jira_http(config))
        self.attempt("Jira 인증", lambda: api.myself() and None)
        spaces = []

        def count_spaces():
            spaces.extend(api.projects())
            if not spaces:
                raise ReportShapeError("보이는 스페이스 0개")
            return f"{len(spaces)}개"

        if not self.attempt("Jira 보이는 스페이스", count_spaces):
            return

        def email_ratio():
            users = api.assignable(spaces[0]["key"])
            if not users:
                raise ReportShapeError("배정 가능 인원 0명")
            shown = sum(1 for user in users if user.get("emailAddress"))
            percent = round(100 * shown / len(users))
            if shown == 0:
                raise ReportShapeError(f"이메일이 보이는 비율 0% (0/{len(users)})")
            return f"이메일이 보이는 비율 {percent}% ({shown}/{len(users)})"

        self.attempt("Jira 배정 가능 인원(첫 스페이스)", email_ratio)

    def check_smartsheet(self, config):
        if self.missing("Smartsheet", "smartsheet"):
            return
        api = SmartsheetApi(smartsheet_http(config))
        self.attempt("Smartsheet 인증", lambda: api.me() and None)
        reports = (
            ("보고서 30D", config.ss_report_30d, REPORT30_REQUIRED),
            ("보고서 RISK", config.ss_report_risk, RISK_REQUIRED),
            ("보고서 90D", config.ss_report_90d, REPORT90_REQUIRED),
        )
        for label, report_id, required in reports:
            self.attempt(label, lambda report_id=report_id, required=required: self.report_detail(api, report_id, required))
        self.attempt("플랜 사용자 조회", lambda: self.first_of(api.plan_users(config.ss_plan_id)))
        if not config.ss_workspaces:
            self.say(SKIP, "워크스페이스 공유 조회: SMARTSHEET_WORKSPACES 비어 있음")
        for position, workspace_id in enumerate(config.ss_workspaces, start=1):
            self.attempt(
                f"워크스페이스 공유 조회 #{position}",
                lambda workspace_id=workspace_id: self.first_of(api.workspace_shares(workspace_id)),
            )

    def first_of(self, items):
        next(iter(items), None)
        return None

    def report_detail(self, api, report_id, required):
        head = api.report_head(report_id)
        columns_of(head).require("보고서", *required)
        return f"행 {head['totalRowCount']}개, 필요한 칸 있음"
