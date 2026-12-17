import re
from dataclasses import dataclass, field
from typing import TypedDict

DAY = 86_400_000

JS_WHITESPACE_CODE_POINTS = (
    *range(0x09, 0x0E), 0x20, 0xA0, 0x1680, *range(0x2000, 0x200B),
    0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF,
)
JS_WHITESPACE_CHARS = "".join(map(chr, JS_WHITESPACE_CODE_POINTS))
JS_WHITESPACE = re.escape(JS_WHITESPACE_CHARS)

SPACE_OR_UNDERSCORE = re.compile(f"[{JS_WHITESPACE}_]")
NOT_HANGUL = re.compile("[^가-힣]")
NOT_LATIN_OR_DIGIT = re.compile("[^a-z0-9]")
LEADING_UNDERSCORES = re.compile("^_+")
SPLIT_KOREAN_NAME = re.compile(f"^([가-힣])[{JS_WHITESPACE}]+([가-힣]{{1,3}})\\Z")

SS_TODO = ("not started", "할 일", "해야 할 일", "backlog", "대기", "미착수")
SS_PROGRESS = ("in progress", "진행 중", "진행중", "처리 중", "검토 중")
SS_DONE = ("complete", "completed", "done", "완료", "closed")
SS_HOLD = ("on hold", "보류", "blocked", "지연")


class AccountResult(TypedDict):
    a7: int
    a30: int
    last: int | None
    st: str


@dataclass
class Judged:
    R: dict
    jira_accounts: dict[str, AccountResult] = field(default_factory=dict)
    ss_accounts: dict[str, AccountResult] = field(default_factory=dict)


def js_trim(text):
    return text.strip(JS_WHITESPACE_CHARS)


def ts(value):
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return value
    raise ValueError(f"시각은 밀리초 숫자 또는 null 이어야 합니다: {value!r}")


def hk(name):
    text = str(name or "")
    hangul = NOT_HANGUL.sub("", text)
    return hangul if len(hangul) >= 2 else NOT_LATIN_OR_DIGIT.sub("", text.lower())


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


def copy_present(target, source, *keys):
    for key in keys:
        if key in source:
            target[key] = source[key]


def by_total_desc(entries, total):
    return sorted(entries, key=lambda entry: -total(entry[1]))


class Judge:
    def __init__(self, now_ms):
        if not now_ms:
            raise ValueError("now_ms 가 필요합니다")
        self.now = now_ms
        self.T7 = now_ms - 7 * DAY
        self.T30 = now_ms - 30 * DAY
        self.persons = {}

    def st(self, a7, a30, last):
        if a7 > 0 or (last and last >= self.T7):
            return "act"
        if a30 > 0 or (last and last >= self.T30):
            return "low"
        return "none"

    def account_result(self, account):
        return {
            "a7": account["a7"],
            "a30": account["a30"],
            "last": account["last"],
            "st": self.st(account["a7"], account["a30"], account["last"]),
        }

    def person(self, email, name):
        key = f"e:{email}" if email else f"n:{norm(name)}"
        if key == "n:":
            return None
        person = self.persons.get(key)
        if person is None:
            person = {"name": name or email, "email": email or "", "j": None, "s": None}
            self.persons[key] = person
        return person

    def jira(self, J_data):
        T7, T30 = self.T7, self.T30
        accounts = {}
        for user in J_data["users"].values():
            accounts[user["id"]] = {
                **user, "inList": True, "a7": 0, "a30": 0, "last": None, "pj": {}, "ids": set(),
            }
        outsiders = 0
        for issue in J_data["issues"]:
            participants = {}
            for participant in (issue.get("a"), issue.get("r")):
                if (
                    participant
                    and participant.get("id")
                    and (participant.get("type") == "atlassian" or not participant.get("type"))
                    and participant.get("active")
                ):
                    participants[participant["id"]] = participant
            for account_id, participant in participants.items():
                account = accounts.get(account_id)
                if account is None:
                    account = {
                        "id": account_id, "name": participant.get("name"), "email": participant.get("email"),
                        "inList": False, "a7": 0, "a30": 0, "last": None, "pj": {}, "ids": set(),
                    }
                    accounts[account_id] = account
                    outsiders += 1
                updated = issue.get("u")
                if updated and updated >= T30:
                    if issue.get("id"):
                        account["ids"].add(issue["id"])
                    account["a30"] += 1
                    if updated >= T7:
                        account["a7"] += 1
                    if not account["last"] or updated > account["last"]:
                        account["last"] = updated
                    counts = account["pj"].get(issue.get("p"))
                    if counts is None:
                        counts = {"a": 0, "r": 0}
                    if issue.get("a") and issue["a"].get("id") == account_id:
                        counts["a"] += 1
                    if issue.get("r") and issue["r"].get("id") == account_id:
                        counts["r"] += 1
                    account["pj"][issue.get("p")] = counts

        extra = J_data.get("extra") or {}
        for account in accounts.values():
            editor_items = extra.get(account["id"])
            if editor_items is None:
                continue
            self.add_editor_items(account, editor_items.get("u7"), within_7d=True)
            self.add_editor_items(account, editor_items.get("u30"), within_7d=False)

        for account in accounts.values():
            person = self.person(account.get("email"), account.get("name"))
            if person is None:
                continue
            if account.get("name"):
                person["name"] = account["name"]
            proj = by_total_desc(
                [[space, counts] for space, counts in account["pj"].items()],
                lambda counts: counts["a"] + counts["r"] + (counts.get("u") or 0),
            )
            person["j"] = {
                "last": account["last"], "a7": account["a7"], "a30": account["a30"],
                "sp": [entry[0] for entry in proj], "proj": proj,
                "st": self.st(account["a7"], account["a30"], account["last"]),
            }

        R_J = {"outsiders": outsiders}
        copy_present(R_J, J_data, "assignFail")
        R_J["partial"] = J_data.get("partial") or 0
        R_J["issues"] = list(J_data["issues"])
        copy_present(R_J, J_data, "projects")
        return R_J, {account_id: self.account_result(account) for account_id, account in accounts.items()}

    def add_editor_items(self, account, items, within_7d):
        for item in items or []:
            if not item or not item.get("u") or item["u"] < self.T30 or item.get("id") in account["ids"]:
                continue
            account["ids"].add(item.get("id"))
            account["a30"] += 1
            if within_7d:
                account["a7"] += 1
            counts = account["pj"].get(item.get("p"))
            if counts is None:
                counts = {"a": 0, "r": 0, "u": 0}
            counts["u"] = (counts.get("u") or 0) + 1
            account["pj"][item.get("p")] = counts
            last_update = min(item["u"], self.now) if within_7d else min(item["u"], self.T7 - 1)
            if not account["last"] or last_update > account["last"]:
                account["last"] = last_update

    def seat_name(self, S_data, email, seat):
        names = S_data.get("names")
        raw = (names.get(email) if names else None) or seat.get("name") or ""
        trimmed = js_trim(LEADING_UNDERSCORES.sub("", str(raw)))
        return SPLIT_KOREAN_NAME.sub(r"\1\2", trimmed)

    def smartsheet(self, S_data):
        T7, T30 = self.T7, self.T30
        seats = {}
        for seat in S_data["seats"]:
            if not (seat and seat.get("status") != "INACTIVE" and seat.get("email")):
                continue
            email = str(seat["email"]).lower()
            account = {
                "email": email, "name": self.seat_name(S_data, email, seat),
                "a7": 0, "a30": 0, "last": ts(seat.get("lastPaidActivity")), "mod": {}, "asg": {},
            }
            components = seat.get("components")
            if components:
                if "editsInWindow" in components:
                    account["edits90"] = components["editsInWindow"]
            else:
                account["edits90"] = None
            seats[email] = account

        for row in S_data["rows"]:
            account = seats.get(row.get("mb"))
            modified = row.get("m")
            if account is None or not modified or modified < T30:
                continue
            account["a30"] += 1
            if modified >= T7:
                account["a7"] += 1
            counts = account["mod"].setdefault(row.get("sh"), {"m": 0, "c": 0})
            counts["m"] += 1
            if not account["last"] or modified > account["last"]:
                account["last"] = modified

        for row in S_data["rows"]:
            creator = row.get("cb")
            modified = row.get("m")
            if not creator or creator == row.get("mb") or not modified or modified < T30:
                continue
            account = seats.get(creator)
            if account is None:
                continue
            counts = account["mod"].setdefault(row.get("sh"), {"m": 0, "c": 0})
            counts["c"] += 1
            created = row.get("cr")
            if created and created >= T30:
                account["a30"] += 1
                if created >= T7:
                    account["a7"] += 1
                if not account["last"] or created > account["last"]:
                    account["last"] = created

        asg_done = bool(S_data.get("asgDone"))
        asg_ok = asg_done and not S_data.get("asgError")
        if asg_ok:
            self.count_assignments(S_data["asg"], seats)

        for account in seats.values():
            person = self.person(account["email"], account["name"])
            if person is None:
                continue
            if not person["j"] and account["name"]:
                person["name"] = account["name"]
            asg = by_total_desc([[sheet, counts] for sheet, counts in account["asg"].items()], lambda counts: counts["n"])
            mod = by_total_desc(
                [[sheet, counts] for sheet, counts in account["mod"].items()],
                lambda counts: counts["m"] + counts["c"],
            )
            person["s"] = {
                "last": account["last"], "a7": account["a7"], "a30": account["a30"],
                "sp": [entry[0] for entry in mod], "mod": mod, "asg": asg, "asgOK": asg_ok, "pending": False,
                "st": self.st(account["a7"], account["a30"], account["last"]),
            }
            copy_present(person["s"], account, "edits90")

        R_S = {}
        copy_present(R_S, S_data, "rows", "risk", "riskError")
        R_S["seats"] = len(seats)
        R_S["asgOK"] = asg_ok
        R_S["asgDone"] = asg_done
        copy_present(R_S, S_data, "asgError")
        R_S["partial"] = S_data.get("partial") or 0
        if asg_ok:
            copy_present(R_S, S_data, "asg")
        else:
            R_S["asg"] = []
        return R_S, {email: self.account_result(account) for email, account in seats.items()}

    def count_assignments(self, assignment_rows, seats):
        email_by_name = {}
        duplicated_names = set()
        for account in seats.values():
            name_key = hk(account["name"])
            if not name_key:
                continue
            if name_key in email_by_name:
                duplicated_names.add(name_key)
            else:
                email_by_name[name_key] = account["email"]
        for name_key in duplicated_names:
            email_by_name.pop(name_key, None)

        for row in assignment_rows:
            modified = row.get("m")
            if not modified or modified < self.T30:
                continue
            seen = set()
            for assignee in row["who"]:
                email = assignee.get("email") or email_by_name.get(hk(assignee.get("name")))
                if not email or email in seen:
                    continue
                seen.add(email)
                account = seats.get(email)
                if account is None:
                    continue
                counts = account["asg"].setdefault(row.get("sh"), {"n": 0, "open": 0})
                counts["n"] += 1
                if ss_cat(row.get("st")) != "done":
                    counts["open"] += 1


def judge(J_data, S_data, now_ms):
    state = Judge(now_ms)
    R = {"now": state.now, "T7": state.T7, "T30": state.T30, "persons": None, "J": None, "S": None}
    jira_accounts = {}
    ss_accounts = {}
    if J_data is not None:
        R["J"], jira_accounts = state.jira(J_data)
    if S_data is not None:
        R["S"], ss_accounts = state.smartsheet(S_data)
    R["persons"] = list(state.persons.values())
    return Judged(R=R, jira_accounts=jira_accounts, ss_accounts=ss_accounts)


def build(J_data, S_data, now_ms):
    return judge(J_data, S_data, now_ms).R
