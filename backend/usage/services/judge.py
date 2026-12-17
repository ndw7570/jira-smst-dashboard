import re

JS_WHITESPACE_CODE_POINTS = (
    *range(0x09, 0x0E), 0x20, 0xA0, 0x1680, *range(0x2000, 0x200B),
    0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF,
)
JS_WHITESPACE_CHARS = "".join(map(chr, JS_WHITESPACE_CODE_POINTS))
JS_WHITESPACE = re.escape(JS_WHITESPACE_CHARS)

SPACE_OR_UNDERSCORE = re.compile(f"[{JS_WHITESPACE}_]")

SS_TODO = ("not started", "할 일", "해야 할 일", "backlog", "대기", "미착수")
SS_PROGRESS = ("in progress", "진행 중", "진행중", "처리 중", "검토 중")
SS_DONE = ("complete", "completed", "done", "완료", "closed")
SS_HOLD = ("on hold", "보류", "blocked", "지연")


def js_trim(text):
    return text.strip(JS_WHITESPACE_CHARS)


def ss_cat(status):
    status = js_trim(str(status or "").lower())
    if not status:
        return "other"
    if status in SS_TODO:
        return "todo"
    if status in SS_PROGRESS:
        return "prog"
    if status in SS_DONE:
        return "done"
    if status in SS_HOLD:
        return "hold"
    return "other"


def norm(name):
    return SPACE_OR_UNDERSCORE.sub("", str(name or "")).lower()


def person_key(email: str | None, name: str | None) -> str | None:
    if email:
        return f"e:{email.lower()}"
    key = norm(name)
    return f"n:{key}" if key else None
