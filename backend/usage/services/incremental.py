import math
from datetime import timedelta

from usage.services.api_time import parse_time
from usage.services.upsert_jira import save_issue
from usage.services.upsert_smartsheet import apply_assignees, apply_risk, columns_of, save_report30_row

OVERLAP_MINUTES = 2


def jira_jql(base_time, now):
    minutes = math.ceil((now - base_time).total_seconds() / 60) + OVERLAP_MINUTES
    return f"updated >= -{minutes}m ORDER BY updated ASC"


def run_jira(api, base_time, now):
    for issue in api.search_jql(jira_jql(base_time, now)):
        save_issue(issue)


def read_report(api, report_id, report_key, *required):
    pages = list(api.report_pages(report_id))
    cols = columns_of(pages[0])
    cols.require(report_key, *required)
    return [row for page in pages for row in page.get("rows", [])], cols


def run_smartsheet(api, config, base_time):
    since = base_time - timedelta(minutes=OVERLAP_MINUTES)
    rows, cols = read_report(api, config.ss_report_30d, "SMARTSHEET_REPORT_30D", "sheet_name", "modified_by")
    for row in rows:
        if parse_time(row["modifiedAt"]) >= since:
            save_report30_row(row, cols)
    rows, cols = read_report(api, config.ss_report_risk, "SMARTSHEET_REPORT_RISK", "sheet_name", "primary")
    apply_risk(rows, cols)
    rows, cols = read_report(api, config.ss_report_90d, "SMARTSHEET_REPORT_90D", "sheet_name", "assigned")
    apply_assignees(rows, cols)
