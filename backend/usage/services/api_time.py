from datetime import date, datetime
from zoneinfo import ZoneInfo

KST = ZoneInfo("Asia/Seoul")


def parse_time(text):
    moment = datetime.fromisoformat(text)
    if moment.tzinfo is None:
        raise ValueError("시간대 없는 시각입니다")
    return moment


def parse_optional_time(text):
    if text is None:
        return None
    return parse_time(text)


def kst_day(moment: datetime) -> date:
    if moment.tzinfo is None:
        raise ValueError("시간대 없는 시각입니다")
    return moment.astimezone(KST).date()


def to_ms(moment):
    if moment is None:
        return None
    return int(moment.timestamp() * 1000)
