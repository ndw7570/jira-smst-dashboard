from datetime import UTC, date, datetime, timedelta

from usage.models import AccountEvent, SsSheet
from usage.services.api_time import KST
from usage.tests.factories import (
    make_account_days, make_activity, make_issue, make_jira_user, make_project, make_row, make_run, make_ss_user,
    make_workspace,
)

TODAY = date(2026, 12, 17)
ALPHA = 101
BETA = 102
T1 = 1
T2 = 2
SS_SEAT_CHANGED_AT = datetime(2026, 12, 14, 2, 30, tzinfo=UTC)


def days_between(first, last):
    return [first + timedelta(days=n) for n in range((last - first).days + 1)]


def make_jira_table(first_run_day=date(2026, 12, 1), list_from=date(2026, 12, 1)):
    make_run("jira", "full", "ok", datetime(first_run_day.year, first_run_day.month, first_run_day.day, 9, tzinfo=KST))
    for key in ("A", "C", "D"):
        make_jira_user(key, f"user {key}", email=f"{key.lower()}@x.test")
    make_jira_user("B", "user B", email="b@x.test", active=False)
    make_jira_user("E", "user E", email="e@x.test", assignable=False)
    alpha = make_project("ALPHA", "Alpha", project_id=ALPHA)
    make_project("BETA", "Beta", project_id=BETA)
    moment = datetime(2026, 12, 16, tzinfo=KST)
    make_issue(T1, alpha, moment, status_category="indeterminate")
    make_issue(T2, alpha, moment, status_category="done")
    make_account_days("jira", days_between(list_from, date(2026, 12, 12)), ["A", "B", "C"])
    make_account_days("jira", days_between(date(2026, 12, 13), date(2026, 12, 14)), ["A", "C"])
    make_account_days("jira", days_between(date(2026, 12, 15), TODAY), ["A", "C", "D"])
    AccountEvent.objects.create(
        day=date(2026, 12, 13), tool="jira", user_key="B", kind="removed", prev_day=date(2026, 12, 12),
        reason="inactive",
    )
    AccountEvent.objects.create(
        day=date(2026, 12, 15), tool="jira", user_key="D", kind="added", prev_day=date(2026, 12, 14),
    )
    make_activity("jira", "A", date(2026, 12, 5), T1, ALPHA)
    make_activity("jira", "A", date(2026, 12, 15), T1, ALPHA)
    make_activity("jira", "D", date(2026, 12, 16), T2, ALPHA)
    make_activity("jira", "E", TODAY, T2, ALPHA)


def make_ss_table():
    make_run("smartsheet", "full", "ok", datetime(2026, 12, 1, 9, tzinfo=KST))
    for key in ("a", "b", "c"):
        make_ss_user(f"{key}@x.test", f"user {key}")
    make_ss_user("d@x.test", "user d", seat_type="VIEWER", seat_changed_at=SS_SEAT_CHANGED_AT)
    dev = make_workspace(1, "개발")
    ops = make_workspace(2, "운영")
    s1 = SsSheet.objects.create(id=11, workspace=dev, name="S1")
    s2 = SsSheet.objects.create(id=12, workspace=ops, name="S2")
    s3 = SsSheet.objects.create(id=13, workspace=None, name="S3")
    SsSheet.objects.create(id=14, workspace=ops, name="S4")
    moment = datetime(2026, 12, 16, tzinfo=KST)
    make_row(111, s1, moment, status="완료")
    make_row(112, s1, moment, status="진행 중")
    make_row(121, s2, moment, status=None)
    make_row(131, s3, moment, status="보류")
    make_activity("smartsheet", "a@x.test", date(2026, 12, 15), 111, 11)
    make_activity("smartsheet", "a@x.test", date(2026, 12, 16), 112, 11)
    make_activity("smartsheet", "b@x.test", date(2026, 12, 16), 111, 11)
    make_activity("smartsheet", "x@x.test", TODAY, 121, 12)
    make_activity("smartsheet", "a@x.test", TODAY, 131, 13)
    make_activity("smartsheet", "a@x.test", date(2026, 12, 8), 111, 11)
    make_activity("smartsheet", "d@x.test", date(2026, 12, 3), 131, 13)
    make_account_days("smartsheet", days_between(date(2026, 12, 1), date(2026, 12, 13)),
                      ["a@x.test", "b@x.test", "d@x.test"])
    make_account_days("smartsheet", [date(2026, 12, 14), date(2026, 12, 15)], ["a@x.test", "b@x.test"])
    make_account_days("smartsheet", days_between(date(2026, 12, 16), TODAY), ["a@x.test", "b@x.test", "c@x.test"])
    AccountEvent.objects.create(
        day=date(2026, 12, 14), tool="smartsheet", user_key="d@x.test", kind="removed",
        prev_day=date(2026, 12, 13), reason="seat_changed", changed_at=SS_SEAT_CHANGED_AT,
    )
    AccountEvent.objects.create(
        day=date(2026, 12, 16), tool="smartsheet", user_key="c@x.test", kind="added",
        prev_day=date(2026, 12, 15),
    )
