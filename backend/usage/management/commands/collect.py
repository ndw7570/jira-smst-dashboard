from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from usage.models import CollectRun
from usage.services import runner
from usage.services.settings_view import collect_config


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

    def handle(self, *args, once=False, loop=False, **options):
        if loop:
            runner.loop(collect_config().interval_sec)
            return
        runs = runner.run_once(timezone.now())
        if not runs:
            self.stdout.write("다른 회차가 lock 을 쥐고 있어 건너뜁니다")
            return
        for run in runs:
            self.stdout.write(describe(run))
        if any(run.status == CollectRun.Status.FAILED for run in runs):
            raise CommandError("실패한 회차가 있습니다")
