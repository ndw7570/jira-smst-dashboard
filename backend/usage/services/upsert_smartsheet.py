from dataclasses import dataclass

from usage.models import SsRow, SsSheet, SsUser
from usage.services.api_time import parse_optional_time, parse_time

RO_DESC_PREFIXES = ("r/o desc", "r/o disc")


class ReportShapeError(Exception):
    pass


@dataclass(frozen=True)
class ColumnMap:
    sheet_name: int | None = None
    modified_by: int | None = None
    created_by: int | None = None
    status: int | None = None
    assigned: int | None = None
    ro_status: int | None = None
    ro_desc: int | None = None
    primary: int | None = None

    def require(self, report_key, *names):
        missing = [name for name in names if getattr(self, name) is None]
        if missing:
            raise ReportShapeError(f"{report_key} 칸 없음: {', '.join(missing)}")


def roles_of(column):
    title = (column.get("title") or "").strip().lower()
    system_type = column.get("systemColumnType")
    if column.get("sheetNameColumn"):
        yield "sheet_name"
    if system_type == "MODIFIED_BY":
        yield "modified_by"
    if system_type == "CREATED_BY":
        yield "created_by"
    if title == "status":
        yield "status"
    if "assigned" in title:
        yield "assigned"
    if title == "r/o status":
        yield "ro_status"
    if title.startswith(RO_DESC_PREFIXES):
        yield "ro_desc"
    if column.get("primary"):
        yield "primary"


def columns_of(report_json):
    found = {}
    for column in report_json["columns"]:
        for role in roles_of(column):
            found.setdefault(role, column["virtualId"])
    return ColumnMap(**found)


def cells_of(row):
    return {cell["virtualColumnId"]: cell for cell in row.get("cells", [])}


def cell_text(cell):
    if cell is None:
        return None
    shown = cell.get("displayValue")
    if shown is None:
        shown = cell.get("value")
    if shown is None:
        return None
    return str(shown)


def ensure_ss_user(email, name):
    if not email:
        return
    deleted = SsUser.objects.filter(email=email).values_list("is_deleted", flat=True).first()
    if deleted is None:
        SsUser.objects.create(email=email, name=name or email)
    elif deleted:
        SsUser.objects.filter(email=email).update(is_deleted=False)


def contact_email(cell):
    contact = (cell or {}).get("objectValue") or {}
    email = (contact.get("email") or "").lower() or None
    ensure_ss_user(email, contact.get("name"))
    return email


def contacts(cell):
    holder = (cell or {}).get("objectValue") or {}
    if not isinstance(holder, dict):
        return [{"email": "", "name": str(holder)}]
    if "values" in holder:
        raw = holder["values"]
    elif holder.get("email"):
        raw = [holder]
    else:
        raw = []
    people = [{"email": (item.get("email") or "").lower(), "name": item.get("name") or ""} for item in raw]
    for person in people:
        ensure_ss_user(person["email"], person["name"])
    return people


def ensure_sheet(sheet_id, name):
    current = SsSheet.objects.filter(id=sheet_id).values_list("name", flat=True).first()
    if current is None:
        SsSheet.objects.create(id=sheet_id, name=name or "")
    elif name and name != current:
        SsSheet.objects.filter(id=sheet_id).update(name=name)


def base_values(row, cols):
    cells = cells_of(row)
    ensure_sheet(row["sheetId"], cell_text(cells.get(cols.sheet_name)))
    return {
        "sheet_id": row["sheetId"],
        "creator_id": contact_email(cells.get(cols.created_by)),
        "modified_at": parse_time(row["modifiedAt"]),
        "created_at": parse_optional_time(row.get("createdAt")),
        "status": cell_text(cells.get(cols.status)),
    }


def update_if_changed(row_id, values):
    current = SsRow.objects.filter(id=row_id).values(*values).get()
    changed = {key: value for key, value in values.items() if current[key] != value}
    if changed:
        SsRow.objects.filter(id=row_id).update(**changed)
    return bool(changed)


def save_report30_row(row, cols):
    values = {**base_values(row, cols), "modifier_id": contact_email(cells_of(row).get(cols.modified_by))}
    if not SsRow.objects.filter(id=row["id"]).exists():
        SsRow.objects.create(id=row["id"], **values)
        return True
    return update_if_changed(row["id"], values)


def ensure_row(row, cols):
    if not SsRow.objects.filter(id=row["id"]).exists():
        SsRow.objects.create(id=row["id"], modifier_id=None, **base_values(row, cols))


def apply_risk(rows, cols):
    seen = set()
    for row in rows:
        ensure_row(row, cols)
        cells = cells_of(row)
        update_if_changed(row["id"], {
            "is_risk": True,
            "risk_title": cell_text(cells.get(cols.primary)),
            "risk_status": cell_text(cells.get(cols.ro_status)),
            "risk_note": cell_text(cells.get(cols.ro_desc)),
            "risk_assignee": cell_text(cells.get(cols.assigned)),
        })
        seen.add(row["id"])
    stale = list(SsRow.objects.filter(is_risk=True).exclude(id__in=seen).values_list("id", flat=True))
    if stale:
        SsRow.objects.filter(id__in=stale).update(is_risk=False)


def apply_assignees(rows, cols):
    for row in rows:
        ensure_row(row, cols)
        update_if_changed(row["id"], {"assignees": contacts(cells_of(row).get(cols.assigned))})
