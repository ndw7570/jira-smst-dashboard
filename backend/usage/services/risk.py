from usage.models import SsRow
from usage.services.api_time import kst_day


def risk_rows() -> list[dict]:
    rows = SsRow.objects.filter(is_risk=True, is_deleted=False).select_related("sheet").order_by("-modified_at", "id")
    return [
        {
            "t": row.risk_title or "",
            "sh": row.sheet.name,
            "as": row.risk_assignee or "",
            "ro": row.risk_status or "",
            "desc": row.risk_note or "",
            "st": row.status or "",
            "m": kst_day(row.modified_at).isoformat(),
        }
        for row in rows
    ]
