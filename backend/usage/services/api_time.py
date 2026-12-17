from datetime import datetime


def parse_time(text):
    moment = datetime.fromisoformat(text)
    if moment.tzinfo is None:
        raise ValueError("시간대 없는 시각입니다")
    return moment


def parse_optional_time(text):
    if text is None:
        return None
    return parse_time(text)
