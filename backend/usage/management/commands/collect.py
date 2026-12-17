import logging

from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from usage.models import CollectRun
from usage.services import runner
from usage.services.settings_view import collect_config

DEFAULT_INTERVAL_SEC = 20
WAIT_MINUTES = int(runner.FULL_RETRY_AFTER.total_seconds() // 60)

logger = logging.getLogger(__name__)


def describe(run):
    line = f"{run.tool} {run.kind} {run.status} api_calls={run.api_calls}"
    if run.error:
        line += f" error={run.error}"
    return line


class Command(BaseCommand):
    help = "Jira · Smartsheet 수집기. --once 는 한 회차, --loop 는 주기마다 계속"

    def add_arguments(self, parser):
        mode = parser.add_mutually_exclusive_group(required=True)
        mode.add_argument("--once", action="store_true")
        mode.add_argument("--loop", action="store_true")

    def interval(self):
        interval_sec = collect_config().interval_sec
        if interval_sec is None:
            logger.error("COLLECT_INTERVAL_SEC 형식 오류, 기본 %s초로 돕니다", DEFAULT_INTERVAL_SEC)
            return DEFAULT_INTERVAL_SEC
        return interval_sec

    def handle(self, *args, once=False, loop=False, **options):
        if loop:
            runner.loop(self.interval())
            return
        runs = runner.run_once(timezone.now())
        if runs is None:
            self.stdout.write("다른 회차가 lock 을 쥐고 있어 건너뜁니다")
            return
        for run in runs:
            self.stdout.write(describe(run))
        ran = {run.tool for run in runs}
        for tool in runner.TOOLS:
            if tool not in ran:
                self.stdout.write(f"{tool} 건너뜀: 전체 수집 실패 뒤 {WAIT_MINUTES}분 대기 중")
        if any(run.status == CollectRun.Status.FAILED for run in runs):
            raise CommandError("실패한 회차가 있습니다")
