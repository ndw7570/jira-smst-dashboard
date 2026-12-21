import json
from datetime import date, datetime, time, timedelta
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from usage.models import AccountDay, AccountEvent, Activity, CollectRun, JiraIssue, JiraUser, SsRow, SsUser
from usage.services import summary, tv
from usage.services.api_time import KST, kst_day
from usage.services.period import Period
from usage.tests import synthetic

REFUSED = "운영 같은 설정에서는 합성 데이터를 넣지 않습니다(DJANGO_DEBUG=True 또는 SEED_SYNTHETIC_ALLOWED=True 일 때만)"
NOT_EMPTY = "usage 표에 이미 데이터가 있습니다. 빈 DB 에서만 넣습니다"
GUARDED = (Activity, AccountDay, AccountEvent, CollectRun, JiraUser, JiraIssue, SsUser, SsRow)
TV_DAYS = 30


def dump(path: Path, body: dict) -> None:
    path.write_text(json.dumps(body, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


class Command(BaseCommand):
    help = "고정 seed 큰 합성 데이터(verify.md 「큰 벌」)를 빈 DB 에 넣는다. 운영 같은 설정에서는 거부한다"

    def add_arguments(self, parser):
        parser.add_argument("--today", help="YYYY-MM-DD. 비우면 오늘(KST)")
        parser.add_argument("--export", help="최근 30일 · 직전 30일 dashboard 응답과 TV 응답을 JSON 으로 쓸 폴더")

    def handle(self, *args, **options):
        if not (settings.DEBUG or settings.SEED_SYNTHETIC_ALLOWED):
            raise CommandError(REFUSED)
        if any(model.objects.exists() for model in GUARDED):
            raise CommandError(NOT_EMPTY)
        now = timezone.now()
        today = kst_day(now)
        if options["today"]:
            today = date.fromisoformat(options["today"])
            now = datetime.combine(today, time(12), tzinfo=KST)
        synthetic.build(today, now)
        self.stdout.write(
            f"합성 데이터 seed={synthetic.SEED} 오늘={today} 활동 {Activity.objects.count()}줄 "
            f"account_day {AccountDay.objects.count()}줄 account_event {AccountEvent.objects.count()}줄"
        )
        if options["export"]:
            self.export(Path(options["export"]), today, now)

    def export(self, folder: Path, today: date, now: datetime) -> None:
        if not folder.is_dir():
            raise CommandError(f"폴더가 없습니다: {folder}")
        current = Period(today - timedelta(days=TV_DAYS - 1), today, today)
        previous = Period(current.prev_start, current.prev_end, today)
        extra = {"tv_enabled": settings.TV_ENABLED}
        dump(folder / "integrity-dashboard.json", {
            "seed": synthetic.SEED,
            "today": today.isoformat(),
            "current": {**summary.summarize(current, now), **extra},
            "prev": {**summary.summarize(previous, now), **extra},
        })
        dump(folder / "integrity-tv.json", {"seed": synthetic.SEED, "today": today.isoformat(), "tv": tv.build(now)})
        self.stdout.write(f"내보냄: {folder / 'integrity-dashboard.json'} · {folder / 'integrity-tv.json'}")
