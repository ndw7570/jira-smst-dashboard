import datetime
from dataclasses import dataclass
from urllib.parse import urlparse

from django.conf import settings

REQUIRED_KEYS = {
    "jira": ("JIRA_BASE_URL", "JIRA_EMAIL", "JIRA_API_TOKEN"),
    "smartsheet": (
        "SMARTSHEET_TOKEN",
        "SMARTSHEET_PLAN_ID",
        "SMARTSHEET_REPORT_30D",
        "SMARTSHEET_REPORT_RISK",
        "SMARTSHEET_REPORT_90D",
    ),
}


FORMAT_KEYS = {
    "jira": ("COLLECT_INTERVAL_SEC", "COLLECT_DAILY_AT"),
    "smartsheet": ("COLLECT_INTERVAL_SEC", "COLLECT_DAILY_AT", "SMARTSHEET_WORKSPACES"),
}
MISSING_PREFIX = "설정 없음: "
FORMAT_PREFIX = "설정 형식 오류: "
CONFIG_ERROR_PREFIXES = (MISSING_PREFIX, FORMAT_PREFIX)


@dataclass(frozen=True)
class CollectConfig:
    jira_base_url: str
    jira_email: str
    jira_token: str
    jira_site_label: str
    ss_token: str
    ss_plan_id: str
    ss_plan_label: str
    ss_report_30d: str
    ss_report_risk: str
    ss_report_90d: str
    ss_workspaces: tuple[int, ...] | None
    interval_sec: int | None
    daily_at: datetime.time | None


def site_label(base_url: str, explicit: str) -> str:
    if explicit:
        return explicit
    host = urlparse(base_url).hostname or ""
    return host.split(".")[0]


def site_labels() -> dict:
    return {
        "jira": site_label(settings.JIRA_BASE_URL, settings.JIRA_SITE_LABEL),
        "smartsheet": settings.SMARTSHEET_PLAN_LABEL,
    }


def parse_workspaces(raw: str) -> tuple[int, ...] | None:
    try:
        return tuple(int(part) for part in raw.split(",") if part.strip())
    except ValueError:
        return None


def parse_interval(raw) -> int | None:
    try:
        value = int(str(raw).strip())
    except ValueError:
        return None
    return value if value > 0 else None


def parse_daily_at(raw: str) -> datetime.time | None:
    try:
        return datetime.time.fromisoformat(raw.strip())
    except ValueError:
        return None


PARSERS = {
    "COLLECT_INTERVAL_SEC": parse_interval,
    "COLLECT_DAILY_AT": parse_daily_at,
    "SMARTSHEET_WORKSPACES": parse_workspaces,
}


def collect_config() -> CollectConfig:
    return CollectConfig(
        jira_base_url=settings.JIRA_BASE_URL,
        jira_email=settings.JIRA_EMAIL,
        jira_token=settings.JIRA_API_TOKEN,
        jira_site_label=site_label(settings.JIRA_BASE_URL, settings.JIRA_SITE_LABEL),
        ss_token=settings.SMARTSHEET_TOKEN,
        ss_plan_id=settings.SMARTSHEET_PLAN_ID,
        ss_plan_label=settings.SMARTSHEET_PLAN_LABEL,
        ss_report_30d=settings.SMARTSHEET_REPORT_30D,
        ss_report_risk=settings.SMARTSHEET_REPORT_RISK,
        ss_report_90d=settings.SMARTSHEET_REPORT_90D,
        ss_workspaces=parse_workspaces(settings.SMARTSHEET_WORKSPACES),
        interval_sec=parse_interval(settings.COLLECT_INTERVAL_SEC),
        daily_at=parse_daily_at(settings.COLLECT_DAILY_AT),
    )


def known_tool(tool: str) -> str:
    if tool not in REQUIRED_KEYS:
        raise ValueError(f"모르는 도구입니다: {tool}")
    return tool


def missing_keys(tool: str) -> list[str]:
    return [key for key in REQUIRED_KEYS[known_tool(tool)] if not getattr(settings, key)]


def bad_format_keys(tool: str) -> list[str]:
    return [key for key in FORMAT_KEYS[known_tool(tool)] if PARSERS[key](getattr(settings, key)) is None]


def config_error(tool: str) -> str | None:
    missing = missing_keys(tool)
    if missing:
        return MISSING_PREFIX + ", ".join(missing)
    bad = bad_format_keys(tool)
    if bad:
        return FORMAT_PREFIX + ", ".join(bad)
    return None
