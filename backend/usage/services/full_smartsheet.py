import logging
from dataclasses import dataclass, field
from datetime import date, timedelta

from django.conf import settings

from usage.models import SsRow, SsSheet, SsSheetPerson, SsUser, SsWorkspace
from usage.services import account_state, accounts, incremental
from usage.services.accounts import USERS_FALLBACK
from usage.services.api_time import kst_day, parse_optional_time
from usage.services.http import ApiCallError
from usage.services.judge import js_trim, ss_cat
from usage.services.settings_view import collect_config
from usage.services.upsert_smartsheet import cell_text, ensure_ss_user, roles_of

GROUPS_FAILED = "그룹 구성원 받기 실패, 그룹 비교 건너뜀"
PROGRESS_FAILED = "시트 완료율 받기 실패"
STATUS_ROLE = "status"
CONTACT_TYPES = ("CONTACT_LIST", "MULTI_CONTACT_LIST")
DATE_TYPES = ("DATE", "ABSTRACT_DATETIME")
ASSIGNEE_TITLES = {"assignedto", "assigned", "assignee", "담당자", "담당"}
DUE_TITLES = {"duedate", "due", "enddate", "finish", "기한", "마감일", "종료일"}
SS_TODO_CATS = ("todo",)

logger = logging.getLogger(__name__)


def sync_plan_users(api, plan_id):
    try:
        listed = list(api.plan_users(plan_id))
    except ApiCallError as error:
        if error.status == 403:
            return None
        raise
    emails = {}
    for raw in listed:
        email = raw["email"].lower()
        SsUser.objects.update_or_create(
            email=email,
            defaults={
                "name": raw.get("name") or email,
                "seat_type": raw.get("seatType"),
                "status": raw.get("status"),
                "last_login_at": parse_optional_time(raw.get("lastLogin")),
                "seat_changed_at": parse_optional_time(raw.get("seatTypeLastChangedAt")),
                "is_deleted": False,
            },
        )
        emails[email] = raw
    SsUser.objects.exclude(email__in=emails).update(seat_type=None, status=None)
    return emails


def read_groups(api):
    try:
        names = {int(group["id"]): group.get("name") or str(group["id"]) for group in api.groups()}
        members = {}
        for group_id in sorted(names):
            for member in api.group(group_id).get("members", []):
                email = (member.get("email") or "").lower()
                if email:
                    members.setdefault(email, []).append(group_id)
    except ApiCallError as error:
        logger.error("Smartsheet 그룹을 받지 못해 오늘은 그룹 비교를 건너뜁니다: %s", error)
        return None, {}
    return members, names


def plan_states(listed, members):
    return {
        email: account_state.smartsheet_state(raw, None if members is None else sorted(members.get(email, [])))
        for email, raw in listed.items()
    }


def sync_share_names(api, workspace_ids):
    for workspace_id in workspace_ids:
        for item in api.workspace_shares(workspace_id):
            if item.get("type") != "USER":
                continue
            email = item["email"].lower()
            if item.get("name"):
                SsUser.objects.update_or_create(email=email, defaults={"name": item["name"]})
            else:
                ensure_ss_user(email, None)


def read_workspace(api, workspace_id, visited):
    try:
        name = api.workspace_metadata(workspace_id)["name"]
    except ApiCallError as error:
        if error.status == 404:
            return None
        raise
    sheets = {}
    pending = list(api.workspace_children(workspace_id))
    while pending:
        item = pending.pop()
        if item.get("resourceType") == "sheet":
            sheets[item["id"]] = item.get("name") or ""
        elif item.get("resourceType") == "folder" and item["id"] not in visited:
            visited.add(item["id"])
            pending.extend(api.folder_children(item["id"]))
    return name, sheets


def sync_workspaces(api, workspace_ids):
    wanted = list(workspace_ids or ())
    visited = set()
    read = {workspace_id: read_workspace(api, workspace_id, visited) for workspace_id in wanted}
    owner = {}
    for workspace_id, found in read.items():
        if found is None:
            continue
        for sheet_id, name in found[1].items():
            owner[sheet_id] = (workspace_id, name)
    for workspace_id, found in read.items():
        if found is not None:
            SsWorkspace.objects.update_or_create(id=workspace_id, defaults={"name": found[0], "is_deleted": False})
    SsWorkspace.objects.exclude(id__in=[wid for wid, found in read.items() if found is not None]).update(is_deleted=True)
    SsSheet.objects.exclude(id__in=owner).update(workspace=None)
    for sheet_id, (workspace_id, name) in owner.items():
        values = {"workspace_id": workspace_id}
        if name:
            values["name"] = name
        sheet, created = SsSheet.objects.get_or_create(id=sheet_id, defaults={"name": name, **values})
        if not created:
            SsSheet.objects.filter(id=sheet_id).update(**values)


def owner_email(raw_sheet):
    email = (raw_sheet.get("owner") or "").lower() or None
    if email is not None and not SsUser.objects.filter(email=email).exists():
        SsUser.objects.create(email=email, name=email, is_deleted=True)
    return email


def sync_sheet_info(api):
    known = set(SsSheet.objects.values_list("id", flat=True))
    for raw in api.sheets():
        if raw["id"] not in known:
            continue
        SsSheet.objects.filter(id=raw["id"]).update(
            owner_id=owner_email(raw), created_at=parse_optional_time(raw.get("createdAt")),
        )


def status_column_id(columns):
    return next((column["id"] for column in columns if STATUS_ROLE in roles_of(column)), None)


def plain_title(column):
    return "".join((column.get("title") or "").split()).lower()


def first_column_id(columns, kinds, titles):
    return next(
        (column["id"] for column in columns if column.get("type") in kinds and plain_title(column) in titles), None,
    )


def row_cells(row):
    return {cell.get("columnId"): cell for cell in row.get("cells", [])}


def status_text(cells, column_id):
    return js_trim(cell_text(cells.get(column_id)) or "")


@dataclass
class SheetRead:
    row_total: int | None = None
    done_total: int | None = None
    has_assignee_col: bool | None = None
    people: dict[str, dict] = field(default_factory=dict)
    no_email: int = 0
    bad_due: int = 0


def contact_list(cell):
    found = (cell or {}).get("objectValue")
    if isinstance(found, dict) and found.get("objectType") == "MULTI_CONTACT":
        return found.get("values") or []
    if isinstance(found, dict):
        return [found]
    if found is not None or (cell or {}).get("value") is not None:
        return [{}]
    return []


def due_day(cell):
    value = (cell or {}).get("value")
    if value is None or str(value).strip() == "":
        return None
    return date.fromisoformat(str(value).strip()[:10])


def person_counts(read, email, has_due):
    return read.people.setdefault(email, {"row_total": 0, "done_total": 0, "doing_total": 0,
                                          "overdue_total": 0 if has_due else None})


def count_row(read, cells, assignee_id, due_id, cat, today):
    due = None
    if due_id is not None:
        try:
            due = due_day(cells.get(due_id))
        except ValueError:
            read.bad_due += 1
    emails = set()
    for contact in contact_list(cells.get(assignee_id)):
        email = (contact.get("email") or "").strip().lower()
        if email:
            emails.add(email)
        else:
            read.no_email += 1
    for email in emails:
        counts = person_counts(read, email, due_id is not None)
        counts["row_total"] += 1
        if cat == "done":
            counts["done_total"] += 1
        elif cat not in SS_TODO_CATS:
            counts["doing_total"] += 1
        if cat != "done" and due is not None and due < today:
            counts["overdue_total"] += 1


def read_sheet(api, sheet_id, people_work, today):
    columns = api.sheet_columns(sheet_id, people_work)
    status_id = status_column_id(columns)
    read = SheetRead()
    assignee_id = due_id = None
    if people_work:
        assignee_id = first_column_id(columns, CONTACT_TYPES, ASSIGNEE_TITLES)
        read.has_assignee_col = assignee_id is not None
        if assignee_id is not None:
            due_id = first_column_id(columns, DATE_TYPES, DUE_TITLES)
    if status_id is None:
        return read
    wanted = [column_id for column_id in (status_id, assignee_id, due_id) if column_id is not None]
    rows = api.sheet_column_rows(sheet_id, wanted, people_work and assignee_id is not None)
    cats = []
    for row in rows:
        cells = row_cells(row)
        text = status_text(cells, status_id)
        if not text:
            continue
        cats.append(ss_cat(text))
        if assignee_id is not None:
            count_row(read, cells, assignee_id, due_id, cats[-1], today)
    if cats:
        read.row_total, read.done_total = len(cats), sum(1 for cat in cats if cat == "done")
    return read


def replace_people(sheet_id, read, today):
    SsSheetPerson.objects.filter(sheet_id=sheet_id).delete()
    SsSheetPerson.objects.bulk_create([
        SsSheetPerson(sheet_id=sheet_id, email=email, counted_on=today, **counts)
        for email, counts in sorted(read.people.items())
    ])
    if read.no_email:
        logger.warning("시트 %s 담당자 칸의 이메일 없는 연락처 %s건은 세지 않습니다", sheet_id, read.no_email)
    if read.bad_due:
        logger.warning("시트 %s 기한 칸의 날짜가 아닌 값 %s건은 기한 지남으로 세지 않습니다", sheet_id, read.bad_due)


def sync_sheet_progress(api, now):
    people_work = settings.PEOPLE_WORK_ENABLED
    if not people_work:
        SsSheetPerson.objects.all().delete()
    today = kst_day(now)
    failures = []
    for sheet_id in SsSheet.objects.filter(is_deleted=False).order_by("id").values_list("id", flat=True):
        try:
            read = read_sheet(api, sheet_id, people_work, today)
        except ApiCallError as error:
            logger.error("시트 %s 완료율을 받지 못해 건너뜁니다: %s", sheet_id, error)
            failures.append(error)
            continue
        values = {"row_total": read.row_total, "done_total": read.done_total}
        if people_work:
            values["has_assignee_col"] = read.has_assignee_col
            replace_people(sheet_id, read, today)
        SsSheet.objects.filter(id=sheet_id).update(**values)
    if not failures:
        return None
    return f"{PROGRESS_FAILED} {len(failures)}개: {failures[0]}"


def recent_people(now):
    recent = SsRow.objects.filter(is_deleted=False, modified_at__gte=now - timedelta(days=30))
    people = set(recent.values_list("modifier_id", flat=True)) | set(recent.values_list("creator_id", flat=True))
    for assignees in recent.exclude(assignees=[]).values_list("assignees", flat=True):
        people.update(person["email"] for person in assignees)
    people.discard(None)
    people.discard("")
    return people


def mark_gone_people(listed, now):
    keep = listed | recent_people(now)
    SsUser.objects.filter(is_deleted=True, email__in=keep).update(is_deleted=False)
    SsUser.objects.filter(is_deleted=False).exclude(email__in=keep).update(is_deleted=True)


def run(api, now):
    config = collect_config()
    listed = sync_plan_users(api, config.ss_plan_id)
    sync_share_names(api, config.ss_workspaces)
    sync_workspaces(api, config.ss_workspaces)
    incremental.apply_reports(api, config, None, now)
    sync_sheet_info(api)
    progress_notice = sync_sheet_progress(api, now)
    if listed is None:
        return USERS_FALLBACK
    mark_gone_people(set(listed), now)
    members, group_names = read_groups(api)
    accounts.write_day(
        "smartsheet", now, ss_plan_known=True, states=plan_states(listed, members), group_names=group_names,
    )
    notices = [GROUPS_FAILED if members is None else None, progress_notice]
    return "; ".join(notice for notice in notices if notice) or None
