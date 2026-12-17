import math
from datetime import timedelta

from usage.models import Activity
from usage.services import activity
from usage.services.api_time import kst_day, parse_time
from usage.services.upsert_jira import save_issue
from usage.services.upsert_smartsheet import apply_assignees, apply_risk, cells_of, columns_of, save_report30_row

OVERLAP_MINUTES = 2
REPORT30_REQUIRED = ("sheet_name", "modified_by", "created_by", "status")
RISK_REQUIRED = ("sheet_name", "primary", "ro_status", "ro_desc", "assigned")
REPORT90_REQUIRED = ("sheet_name", "assigned")


def jira_jql(base_time, now):
    minutes = math.ceil((now - base_time).total_seconds() / 60) + OVERLAP_MINUTES
    return f"updated >= -{minutes}m ORDER BY updated ASC"


def jira_activity(raw, since):
    fields = raw["fields"]
    reporter = fields.get("reporter")
    created = parse_time(fields["created"])
    if reporter is None or created < since:
        return None
    return Activity(
        tool=Activity.Tool.JIRA, user_key=reporter["accountId"], unit_id=int(fields["project"]["id"]),
        item_id=int(raw["id"]), day=kst_day(created),
    )


def run_jira(api, base_time, now):
    since = base_time - timedelta(minutes=OVERLAP_MINUTES)
    found = []
    for issue in api.search_jql(jira_jql(base_time, now)):
        save_issue(issue)
        found.append(jira_activity(issue, since))
    activity.record([row for row in found if row is not None])


def read_report(api, report_id, report_key, *required):
    pages = list(api.report_pages(report_id))
    cols = columns_of(pages[0])
    cols.require(report_key, *required)
    return [row for page in pages for row in page.get("rows", [])], cols


def run_smartsheet(api, config, base_time, now):
    apply_reports(api, config, base_time - timedelta(minutes=OVERLAP_MINUTES), now)


def email_of(cell):
    contact = (cell or {}).get("objectValue") or {}
    return (contact.get("email") or "").lower() or None


def report30_activity(row, cols, since):
    cells = cells_of(row)
    found = []
    for email, stamp in (
        (email_of(cells.get(cols.modified_by)), row["modifiedAt"]),
        (email_of(cells.get(cols.created_by)), row.get("createdAt")),
    ):
        moment = parse_time(stamp) if stamp else None
        if email and moment is not None and moment >= since:
            found.append(Activity(
                tool=Activity.Tool.SMARTSHEET, user_key=email, unit_id=row["sheetId"], item_id=row["id"],
                day=kst_day(moment),
            ))
    return found


def apply_reports(api, config, since, now):
    rows30, cols30 = read_report(
        api, config.ss_report_30d, "SMARTSHEET_REPORT_30D", *REPORT30_REQUIRED,
    )
    risk_rows, risk_cols = read_report(
        api, config.ss_report_risk, "SMARTSHEET_REPORT_RISK",
        *RISK_REQUIRED,
    )
    rows90, cols90 = read_report(api, config.ss_report_90d, "SMARTSHEET_REPORT_90D", *REPORT90_REQUIRED)
    activity_since = activity.backfill_start(now) if since is None else since
    found = []
    for row in rows30:
        if since is None or parse_time(row["modifiedAt"]) >= since:
            if save_report30_row(row, cols30):
                found.extend(report30_activity(row, cols30, activity_since))
    activity.record(found)
    apply_risk(risk_rows, risk_cols)
    apply_assignees(rows90, cols90)
