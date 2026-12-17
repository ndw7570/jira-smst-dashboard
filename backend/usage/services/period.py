import re
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, timedelta

DEFAULT_DAYS = 30
DATE_SHAPE = re.compile(r"\d{4}-\d{2}-\d{2}")


class PeriodError(ValueError):
    pass


@dataclass(frozen=True)
class Period:
    start: date
    end: date
    today: date

    @property
    def days(self) -> int:
        return (self.end - self.start).days + 1

    @property
    def prev_start(self) -> date:
        return self.start - timedelta(days=self.days)

    @property
    def prev_end(self) -> date:
        return self.start - timedelta(days=1)


def parse_day(text: str) -> date:
    if not DATE_SHAPE.fullmatch(text):
        raise PeriodError("날짜 형식은 YYYY-MM-DD 입니다")
    try:
        return date.fromisoformat(text)
    except ValueError as error:
        raise PeriodError("날짜 형식은 YYYY-MM-DD 입니다") from error


def parse_period(params: Mapping[str, str], today: date, max_days: int) -> Period:
    start_text = params.get("from") or None
    end_text = params.get("to") or None
    if start_text is None and end_text is None:
        return Period(today - timedelta(days=DEFAULT_DAYS - 1), today, today)
    if start_text is None or end_text is None:
        raise PeriodError("from · to 를 함께 주세요")
    period = Period(parse_day(start_text), parse_day(end_text), today)
    if period.start > period.end:
        raise PeriodError("시작일이 종료일보다 늦습니다")
    if period.end > today:
        raise PeriodError("종료일이 오늘보다 늦습니다")
    if period.days > max_days:
        raise PeriodError(f"조회 기간은 최대 {max_days}일입니다")
    return period
