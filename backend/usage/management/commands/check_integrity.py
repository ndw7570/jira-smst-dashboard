from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.utils import timezone

from usage.services import integrity
from usage.services.api_time import kst_day
from usage.services.period import PeriodError, parse_period

FAILED = "불변식 실패가 있습니다. 위 실패 줄을 보세요"


class Command(BaseCommand):
    help = "불변식 I1 ~ I19 를 DB 를 읽기만 하며 검사한다. 출력은 번호 · 통과/실패 · 숫자뿐(이름 · 이메일 · 단위 이름 없음)"

    def add_arguments(self, parser):
        parser.add_argument("--from", dest="start", help="YYYY-MM-DD, --to 와 함께. 둘 다 없으면 최근 30일")
        parser.add_argument("--to", dest="end", help="YYYY-MM-DD")

    def handle(self, *args, **options):
        now = timezone.now()
        try:
            period = parse_period(
                {"from": options["start"], "to": options["end"]}, kst_day(now), settings.DASHBOARD_MAX_DAYS,
            )
        except PeriodError as error:
            raise CommandError(str(error)) from error
        outermost = not connection.in_atomic_block
        with transaction.atomic():
            if outermost and connection.vendor == "postgresql":
                with connection.cursor() as cursor:
                    cursor.execute("SET TRANSACTION READ ONLY")
            report, _ = integrity.run("조회", {"기간": (period.start, period.end)}, now)
            transaction.set_rollback(True)
        for line in report.lines():
            self.stdout.write(line)
        if not report.passed:
            raise CommandError(FAILED)
