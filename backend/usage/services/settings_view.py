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
    ss_workspaces: tuple[int, ...]
    interval_sec: int
    daily_at: datetime.time


def site_label(base_url: str, explicit: str) -> str:
    if explicit:
        return explicit
    host = urlparse(base_url).hostname or ""
    return host.split(".")[0]


def parse_workspaces(raw: str) -> tuple[int, ...]:
    return tuple(int(part) for part in raw.split(",") if part.strip())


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
        interval_sec=int(settings.COLLECT_INTERVAL_SEC),
        daily_at=datetime.time.fromisoformat(settings.COLLECT_DAILY_AT),
    )


def missing_keys(tool: str) -> list[str]:
    if tool not in REQUIRED_KEYS:
        raise ValueError(f"모르는 도구입니다: {tool}")
    return [key for key in REQUIRED_KEYS[tool] if not getattr(settings, key)]
