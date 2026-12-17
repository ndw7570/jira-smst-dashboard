import math
from datetime import timedelta

from usage.services.api_time import parse_time
from usage.services.upsert_jira import save_issue
from usage.services.upsert_smartsheet import apply_assignees, apply_risk, columns_of, save_report30_row

OVERLAP_MINUTES = 2
REPORT30_REQUIRED = ("sheet_name", "modified_by", "created_by", "status")
RISK_REQUIRED = ("sheet_name", "primary", "ro_status", "ro_desc", "assigned")
REPORT90_REQUIRED = ("sheet_name", "assigned")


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
    apply_reports(api, config, base_time - timedelta(minutes=OVERLAP_MINUTES))


def apply_reports(api, config, since):
    rows30, cols30 = read_report(
        api, config.ss_report_30d, "SMARTSHEET_REPORT_30D", *REPORT30_REQUIRED,
    )
    risk_rows, risk_cols = read_report(
        api, config.ss_report_risk, "SMARTSHEET_REPORT_RISK",
        *RISK_REQUIRED,
    )
    rows90, cols90 = read_report(api, config.ss_report_90d, "SMARTSHEET_REPORT_90D", *REPORT90_REQUIRED)
    for row in rows30:
        if since is None or parse_time(row["modifiedAt"]) >= since:
            save_report30_row(row, cols30)
    apply_risk(risk_rows, risk_cols)
    apply_assignees(rows90, cols90)
