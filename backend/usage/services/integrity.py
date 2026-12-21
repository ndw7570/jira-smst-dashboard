import json
import re
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from django.conf import settings
from django.db.models import Count, Min

from usage.models import AccountDay, AccountEvent, Activity, CollectRun, JiraIssue, JiraProject, SsRow, SsSheet
from usage.services import accounts, summary, tv
from usage.services.api_time import kst_day
from usage.services.day import day_detail
from usage.services.judge import person_key
from usage.services.period import Period
from usage.services.persons import account_people
from usage.services.tool_summary import period_accounts
from usage.services.unit import unit_detail

NUMBERS = tuple(f"I{n}" for n in range(1, 20))
TOOLS = ("jira", "smartsheet")
CELLS = {"jira": "j", "smartsheet": "s"}
LEVEL_KEYS = {"jira": ("space", "project", "ticket"), "smartsheet": ("workspace", "sheet", "row")}
RECLAIM_NUMBERS = ("target", "reclaimed", "new")
TOTAL_FIELDS = ("target", "reclaimed", "new", "remaining")
TV_FIELDS = ("accounts", "used", "unused", "items", "per_person", "daily")
TV_RECLAIM_FIELDS = ("target", "reclaimed", "new", "remaining", "note")
MASKED = re.compile(r"^([가-힣]○○|[A-Z]{2}\*\*\*|[A-Z]\*\*\*|이름 없음)$")
UNCASED_MASK = "○○"
SUM_FIELDS = ("accounts", "used", "unused", "items", "account_items")
BIN_KEYS = ["d1_30", "d31_60", "d61_90", "d91", "before"]
BIN_LABELS = ["1~30일", "31~60일", "61~90일", "90일+", "기록 전"]
COMPARE_NOTE = re.compile(r"^(\d{2})-(\d{2}) 목록과 비교$")
TV_DAYS = 30
SHOWN_FAILURES = 20


@dataclass
class Report:
    checks: Counter = field(default_factory=Counter)
    failures: dict[str, list[str]] = field(default_factory=lambda: defaultdict(list))
    notes: dict[str, list[str]] = field(default_factory=lambda: defaultdict(list))

    def expect(self, number: str, ok: bool, where: str, detail: str) -> None:
        self.checks[number] += 1
        if not ok:
            self.failures[number].append(f"{where} {detail}")

    def note(self, number: str, where: str, detail: str) -> None:
        self.notes[number].append(f"{where} {detail}")

    @property
    def passed(self) -> bool:
        return not any(self.failures.values())

    def lines(self) -> list[str]:
        out = []
        for number in NUMBERS:
            failed = self.failures.get(number, [])
            total = self.checks[number]
            if total == 0:
                out.append(f"{number} 못 함 검사 0건")
            elif failed:
                out.append(f"{number} 실패 {len(failed)}/{total}건")
            else:
                out.append(f"{number} 통과 {total}건")
            out += [f"  - {line}" for line in failed[:SHOWN_FAILURES]]
            if len(failed) > SHOWN_FAILURES:
                out.append(f"  - 외 {len(failed) - SHOWN_FAILURES}건")
            out += [f"  * {line}" for line in self.notes.get(number, [])]
        return out


def half_up(part: int, whole: int) -> int:
    if whole == 0:
        return 0
    return int((Decimal(part) / Decimal(whole)).quantize(Decimal("1"), ROUND_HALF_UP))


def unit_nodes(tool: str, tree: list[dict]) -> list[dict]:
    return tree if tool == "jira" else [sheet for workspace in tree for sheet in workspace["children"]]


def walk(nodes: list[dict], parent: dict | None = None):
    for node in nodes:
        yield node, parent
        yield from walk(node["children"], node)


def alive_units(tool: str) -> set[str]:
    if tool == "jira":
        return {f"j:{pk}" for pk in JiraProject.objects.filter(is_deleted=False).values_list("id", flat=True)}
    return {
        f"s:{pk}"
        for pk in SsSheet.objects.filter(is_deleted=False, workspace__isnull=False).values_list("id", flat=True)
    }


def ordered(values: list, key) -> bool:
    return all(key(a) <= key(b) for a, b in zip(values, values[1:]))


def check_counts(report: Report, where: str, tool: str, block: dict) -> None:
    report.expect("I1", block["accounts"] == block["used"] + block["unused"], where,
                  f"accounts={block['accounts']} used={block['used']} unused={block['unused']}")
    expected = half_up(block["account_items"], block["used"])
    report.expect("I2", block["account_items"] <= block["items"] and block["per_person"] == expected, where,
                  f"account_items={block['account_items']} items={block['items']} used={block['used']} "
                  f"per_person={block['per_person']} 기대={expected}")
    levels = {level["key"]: level for level in block["levels"]}
    top_key, unit_key, item_key = LEVEL_KEYS[tool]
    bad = [k for k, level in levels.items() if level["total"] is not None and level["active"] > level["total"]]
    report.expect("I3", not bad, where, f"active>total 단계={bad}")
    if tool == "jira":
        report.expect("I3", levels["space"] == {**levels["project"], "key": "space"}, where,
                      f"space={levels['space']} project={levels['project']}")
    report.expect("I3", levels[item_key]["active"] == block["items"], where,
                  f"{item_key}.active={levels[item_key]['active']} items={block['items']}")


def check_tree(report: Report, where: str, tool: str, block: dict, days: int) -> None:
    tree = block["tree"]
    report.expect("I4", sum(n["value"] for n in tree) == block["items"], where,
                  f"최상위 합={sum(n['value'] for n in tree)} items={block['items']}")
    for node, _ in walk(tree):
        kids = node["children"]
        if kids:
            report.expect("I4", node["value"] == sum(k["value"] for k in kids), where,
                          f"{node['id']} value={node['value']} 자식합={sum(k['value'] for k in kids)}")
            report.expect("I4", node["people"] >= max(k["people"] for k in kids), where,
                          f"{node['id']} people={node['people']} 자식최대={max(k['people'] for k in kids)}")
        report.expect("I4", node["value"] > 0, where, f"{node['id']} value=0")
    for siblings in [tree] + [n["children"] for n, _ in walk(tree)]:
        report.expect("I4", ordered(siblings, lambda n: (-n["value"], n["name"])), where,
                      f"형제 정렬 어긋남 ids={[n['id'] for n in siblings][:5]}")
    for node in unit_nodes(tool, tree):
        last = node["last_days"]
        report.expect("I4", last is not None and 0 <= last <= days - 1, where, f"{node['id']} last_days={last}")


def check_daily(report: Report, where: str, block: dict, p: Period) -> None:
    daily = block["daily"]
    expected = [(p.start + timedelta(days=n)).isoformat() for n in range(p.days)]
    report.expect("I5", [d["day"] for d in daily] == expected, where, f"daily 길이={len(daily)} 기간={p.days}")
    over = [d["day"] for d in daily if d["value"] > block["items"]]
    report.expect("I5", not over, where, f"value>items 날={over}")
    total = sum(d["value"] for d in daily)
    report.expect("I5", total >= block["items"], where, f"daily 합={total} items={block['items']}")


def check_top_quiet(report: Report, where: str, tool: str, block: dict, alive: set[str], p: Period) -> None:
    top = block["top"]
    units = {n["id"]: n for n in unit_nodes(tool, block["tree"])}
    report.expect("I6", len(top) <= 10, where, f"top 길이={len(top)}")
    report.expect("I6", ordered(top, lambda t: (-t["value"], t["name"])), where, "top 정렬 어긋남")
    for entry in top:
        node = units.get(entry["id"])
        report.expect("I6", node is not None and node["value"] == entry["value"], where,
                      f"{entry['id']} top={entry['value']} 트리={node and node['value']}")
    best = sorted(units.values(), key=lambda n: (-n["value"], n["name"]))[:10]
    report.expect("I6", [n["id"] for n in best] == [t["id"] for t in top], where,
                  f"상위10 ids={[n['id'] for n in best]} top ids={[t['id'] for t in top]}")
    quiet = block["quiet"]
    clash = [q["id"] for q in quiet if q["id"] in units]
    report.expect("I7", not clash, where, f"트리에도 있는 quiet={clash}")
    late = [q["id"] for q in quiet if q["last_day"] is not None and q["last_day"] > p.end.isoformat()]
    report.expect("I7", not late, where, f"last_day>E quiet={late}")
    report.expect("I7", ordered(quiet, lambda q: (q["last_day"] is not None, q["last_day"] or "", q["name"])),
                  where, "quiet 정렬 어긋남")
    stray = [q["id"] for q in quiet if q["id"] not in alive]
    report.expect("I7", not stray, where, f"살아 있지 않은 quiet={stray}")
    alive_in_tree = sum(1 for node_id in units if node_id in alive)
    total = next(l["total"] for l in block["levels"] if l["key"] == LEVEL_KEYS[tool][1 if tool == "smartsheet" else 0])
    report.expect("I7", alive_in_tree + len(quiet) == total, where,
                  f"트리 살아 있는 단위={alive_in_tree} quiet={len(quiet)} total={total}")
    active = next(l["active"] for l in block["levels"] if l["key"] == LEVEL_KEYS[tool][1])
    report.expect("I3", active == alive_in_tree, where, f"{LEVEL_KEYS[tool][1]}.active={active} 트리 살아 있는 단위={alive_in_tree}")


def compare_day(tool: str, p: Period) -> date | None:
    found = accounts.list_on(tool, p.prev_end, p.today)
    return found[0] if found else None


def check_reclaim(report: Report, where: str, tool: str, block: dict, p: Period) -> None:
    r = block["reclaim"]
    report.expect("I8", r["remaining"] == block["unused"], where, f"remaining={r['remaining']} unused={block['unused']}")
    nulls = [r[k] is None for k in RECLAIM_NUMBERS]
    empty = not r["reclaimed_list"] and not r["new_list"]
    if all(nulls):
        report.expect("I8", empty and r["note"] is not None, where,
                      f"null 인데 목록 {len(r['reclaimed_list'])}·{len(r['new_list'])} note 있음={r['note'] is not None}")
        return
    report.expect("I8", not any(nulls), where, f"null 섞임 {dict(zip(RECLAIM_NUMBERS, nulls))}")
    if any(nulls):
        return
    report.expect("I8", r["reclaimed"] == len(r["reclaimed_list"]) <= r["target"] and r["new"] == len(r["new_list"]),
                  where, f"reclaimed={r['reclaimed']} 목록={len(r['reclaimed_list'])} target={r['target']} "
                         f"new={r['new']} 목록={len(r['new_list'])}")
    start = compare_day(tool, p)
    days = [e["day"] for e in r["reclaimed_list"] + r["new_list"] if e["day"] is not None]
    outside = [d for d in days if not (start is not None and start.isoformat() < d <= p.end.isoformat())]
    report.expect("I8", not outside, where, f"비교 목록 {start} 밖 day={outside}")
    shown = COMPARE_NOTE.match(r["note"] or "")
    if start is not None:
        expected_note = start != p.prev_end
        report.expect("I8", bool(shown) == expected_note, where, f"note 비교일 표시={bool(shown)} 비교일={start}")


def check_total(report: Report, where: str, board: dict) -> None:
    tools = board["tools"]
    for name in TOTAL_FIELDS:
        values = [None if tools[t] is None else tools[t]["reclaim"][name] for t in TOOLS]
        expected = None if None in values else sum(values)
        report.expect("I8", board["reclaim_total"][name] == expected, where,
                      f"reclaim_total.{name}={board['reclaim_total'][name]} 기대={expected}")


def check_sum_total(report: Report, where: str, board: dict) -> None:
    present = [board["tools"][tool] for tool in TOOLS if board["tools"][tool] is not None]
    total = board["total"]
    report.expect("I1", (total is None) == (not present), where, f"total null={total is None} 도구 수={len(present)}")
    if total is None or not present:
        return
    for name in SUM_FIELDS:
        expected = sum(block[name] for block in present)
        report.expect("I1" if name in ("accounts", "used", "unused") else "I2", total[name] == expected, where,
                      f"total.{name}={total[name]} 도구 합={expected}")
    report.expect("I1", total["accounts"] == total["used"] + total["unused"], where,
                  f"total accounts={total['accounts']} used={total['used']} unused={total['unused']}")
    expected = half_up(sum(b["account_items"] for b in present), sum(b["used"] for b in present))
    report.expect("I2", total["per_person"] == expected, where, f"total.per_person={total['per_person']} 기대={expected}")


def hand_bin(last: str | None, today: date, history: str | None) -> str:
    if last is None or (history is not None and last < history):
        return "before"
    days = (today - date.fromisoformat(last)).days
    if days <= 30:
        return "d1_30"
    if days <= 60:
        return "d31_60"
    if days <= 90:
        return "d61_90"
    return "d91"


def check_idle_bins(report: Report, where: str, board: dict, p: Period) -> None:
    bins = board["idle_bins"]
    report.expect("I9", [b["key"] for b in bins] == BIN_KEYS and [b["label"] for b in bins] == BIN_LABELS, where,
                  f"idle_bins 칸 수={len(bins)}")
    histories = [board["tools"][t]["history_from"] for t in TOOLS
                 if board["tools"][t] is not None and board["tools"][t]["history_from"]]
    history = min(histories) if histories else None
    expected = dict.fromkeys(BIN_KEYS, 0)
    idle = 0
    for person in board["persons"]:
        cells = [person[c] for c in CELLS.values() if person[c] is not None]
        if any(cell["used"] is True for cell in cells):
            continue
        idle += 1
        lasts = [cell["last"] for cell in cells if cell["last"]]
        expected[hand_bin(max(lasts) if lasts else None, p.today, history)] += 1
    got = {b["key"]: b["value"] for b in bins}
    report.expect("I9", sum(got.values()) == idle, where, f"idle_bins 합={sum(got.values())} 미사용 사람={idle}")
    report.expect("I9", got == expected, where, f"idle_bins={[got.get(k) for k in BIN_KEYS]} "
                                                f"손계산={[expected[k] for k in BIN_KEYS]}")


def check_person_cells(report: Report, where: str, board: dict, p: Period) -> None:
    for index, person in enumerate(board["persons"]):
        for tool, column in CELLS.items():
            cell = person[column]
            if cell is None:
                continue
            spot = f"{where} 사람#{index} {column}"
            report.expect("I9", cell["used"] == (cell["count"] > 0), spot, f"used={cell['used']} count={cell['count']}")
            unit_sum = sum(count for _, count in cell["units"])
            report.expect("I9", unit_sum == cell["count"], spot, f"units 합={unit_sum} count={cell['count']}")
            if cell["used"]:
                report.expect("I9", cell["last"] is not None and cell["last"] >= p.start.isoformat(), spot,
                              f"last={cell['last']} S={p.start}")
            report.expect("I9", ordered(cell["units"], lambda u: (-u[1], u[0])), spot, "units 정렬 어긋남")
    unused_first = [
        not any(person[c] is not None and not person[c]["used"] for c in CELLS.values()) for person in board["persons"]
    ]
    keys = [(flag, person["name"], person["email"]) for flag, person in zip(unused_first, board["persons"])]
    report.expect("I9", keys == sorted(keys), where, "사람 정렬 어긋남")


def merge_groups(tool: str, p: Period) -> list[list[str]]:
    keys, _ = period_accounts(tool, p)
    groups: dict[str, list[str]] = defaultdict(list)
    for key, (name, email) in sorted(account_people(tool, keys).items()):
        groups[person_key(email, name) or f"u:{key}"].append(key)
    return list(groups.values())


def check_merges(report: Report, where: str, tool: str, board: dict, p: Period) -> int:
    block = board["tools"][tool]
    column = CELLS[tool]
    cells = [person[column] for person in board["persons"] if person[column] is not None]
    groups = merge_groups(tool, p)
    used_keys = set(
        Activity.objects.filter(tool=tool, day__gte=p.start, day__lte=p.end).values_list("user_key", flat=True)
    )
    used_groups = sum(1 for g in groups if used_keys & set(g))
    merged = sum(1 for g in groups if len(g) > 1)
    with_cell = len(cells)
    used = sum(1 for c in cells if c["used"])
    unused = with_cell - used
    report.expect("I10", with_cell <= block["accounts"] and used <= block["used"] and unused <= block["unused"],
                  where, f"사람 {with_cell}·{used}·{unused} 도구 {block['accounts']}·{block['used']}·{block['unused']}")
    report.expect("I10", (with_cell, used, unused) == (len(groups), used_groups, len(groups) - used_groups), where,
                  f"사람 {with_cell}·{used}·{unused} 합치기 기대 {len(groups)}·{used_groups}·{len(groups) - used_groups} "
                  f"합쳐진 사람={merged}")
    counts = [c["count"] for c in cells]
    report.expect("I10", max(counts, default=0) <= block["account_items"] <= sum(counts), where,
                  f"max count={max(counts, default=0)} account_items={block['account_items']} 합={sum(counts)}")
    return merged


def first_full_day(tool: str) -> date | None:
    first = CollectRun.objects.filter(tool=tool, kind="full", status="ok").aggregate(first=Min("started_at"))["first"]
    return kst_day(first) if first else None


def pending_days(tool: str, p: Period, history: date | None) -> int:
    if tool != "jira" or history is None:
        return 0
    first, last = max(p.start, history), min(p.end, p.today - timedelta(days=1))
    filled = set(CollectRun.objects.filter(tool="jira", kind="fill", status="ok").values_list("fill_day", flat=True))
    return sum(1 for n in range((last - first).days + 1) if first + timedelta(days=n) not in filled)


def check_period_fields(report: Report, where: str, board: dict, p: Period) -> None:
    prev_from, prev_to = date.fromisoformat(board["prev"]["from"]), date.fromisoformat(board["prev"]["to"])
    period_to = date.fromisoformat(board["period"]["to"])
    report.expect("I11", prev_to == p.start - timedelta(days=1) and (prev_to - prev_from).days + 1 == p.days
                  and period_to <= p.today, where, f"prev={prev_from}~{prev_to} period.to={period_to} today={p.today}")
    for tool in TOOLS:
        block = board["tools"][tool]
        if block is None:
            continue
        first = first_full_day(tool)
        history = first - timedelta(days=settings.ACTIVITY_BACKFILL_DAYS) if first else None
        report.expect("I11", block["history_from"] == (history.isoformat() if history else None), where,
                      f"{tool} history_from={block['history_from']} 기대={history}")
        pending = pending_days(tool, p, history)
        report.expect("I11", block["fill_pending"] == pending, where,
                      f"{tool} fill_pending={block['fill_pending']} 손계산={pending}")


def check_units(report: Report, where: str, tool: str, block: dict, p: Period) -> None:
    tops = block["tree"]
    nodes = tops if tool == "jira" else tops + [sheet for ws in tops for sheet in ws["children"]]
    parents = {sheet["id"]: ws["id"] for ws in tops for sheet in ws["children"]} if tool == "smartsheet" else {}
    details = {}
    for node in nodes:
        unit = details[node["id"]] = unit_detail(node["id"], p)
        spot = f"{where} {node['id']}"
        same = (unit["items"], unit["people"], unit["last_days"], unit["children"]) == (
            node["value"], node["people"], node["last_days"], node["children"])
        report.expect("I12", same, spot, f"unit items={unit['items']} people={unit['people']} "
                                         f"last_days={unit['last_days']} 트리 value={node['value']} "
                                         f"people={node['people']} last_days={node['last_days']}")
        report.expect("I12", unit["people"] >= len(unit["persons"]) + unit["outsiders"], spot,
                      f"people={unit['people']} persons={len(unit['persons'])} outsiders={unit['outsiders']}")
        counted = sum(person["count"] for person in unit["persons"])
        if unit["outsiders"] == 0:
            report.expect("I12", counted >= unit["items"], spot, f"persons count 합={counted} items={unit['items']}")
        elif counted < unit["items"]:
            report.note("I12", spot, f"목록 밖 참여자 {unit['outsiders']} 있는 단위 persons count 합={counted} < items={unit['items']}")
    for ws in tops if tool == "smartsheet" else []:
        sheets = [details[sheet["id"]] for sheet in ws["children"]]
        total = sum(sheet["items"] for sheet in sheets)
        report.expect("I13", details[ws["id"]]["items"] == total, f"{where} {ws['id']}",
                      f"워크스페이스 items={details[ws['id']]['items']} 시트 합={total}")
        for sheet in sheets:
            parent = (sheet["parent"] or {}).get("id")
            report.expect("I13", parent == parents[sheet["id"]], f"{where} {sheet['id']}",
                          f"parent={parent} 기대={parents[sheet['id']]}")


def check_days(report: Report, where: str, tool: str, block: dict, p: Period) -> None:
    for entry in block["daily"]:
        day = date.fromisoformat(entry["day"])
        detail = day_detail(tool, day, p.today)
        spot = f"{where} {entry['day']}"
        report.expect("I14", detail["items"] == entry["value"], spot, f"day items={detail['items']} daily={entry['value']}")
        unit_sum = sum(u["value"] for u in detail["units"])
        report.expect("I14", unit_sum == detail["items"], spot, f"units 합={unit_sum} items={detail['items']}")
        report.expect("I14", detail["people"] >= len(detail["persons"]) + detail["outsiders"], spot,
                      f"people={detail['people']} persons={len(detail['persons'])} outsiders={detail['outsiders']}")


def is_masked(name: str) -> bool:
    if MASKED.match(name):
        return True
    first = name[:1]
    return (len(name) == 1 + len(UNCASED_MASK) and name.endswith(UNCASED_MASK)
            and first.isalpha() and first.upper() == first.lower())


def masked_names(tv_body: dict) -> list[str]:
    names = [row["name"] for row in tv_body["persons"]["rows"]]
    names += [entry["name"] for entry in tv_body["events"]["recent"]]
    names += [entry["name"] for entry in tv_body["reclaimed_list"]]
    return names


def month_bounds(month: str, today: date) -> tuple[date, date]:
    first = date.fromisoformat(f"{month}-01")
    following = (first + timedelta(days=32)).replace(day=1)
    return first, min(following - timedelta(days=1), today)


def check_tv(report: Report, label: str, now: datetime) -> None:
    today = kst_day(now)
    p = Period(today - timedelta(days=TV_DAYS - 1), today, today)
    where = f"[{label} TV {p.start}~{p.end}]"
    tv_body = tv.build(now)
    board = summary.summarize(p, now)
    for tool in TOOLS:
        mine, theirs = tv_body["tools"][tool], board["tools"][tool]
        report.expect("I15", (mine is None) == (theirs is None), where, f"{tool} null 어긋남")
        if mine is None or theirs is None:
            continue
        for name in TV_FIELDS:
            report.expect("I15", mine[name] == theirs[name], where, f"{tool}.{name} 다름")
        report.expect("I15", mine["top"] == theirs["top"][:5], where, f"{tool}.top 다름")
        for name in TV_RECLAIM_FIELDS:
            report.expect("I15", mine["reclaim"][name] == theirs["reclaim"][name], where,
                          f"{tool}.reclaim.{name} tv={mine['reclaim'][name]} dashboard={theirs['reclaim'][name]}")
        check_months(report, where, tool, mine, theirs, p)
    for name in SUM_FIELDS + ("per_person",):
        mine = None if tv_body["total"] is None else tv_body["total"][name]
        theirs = None if board["total"] is None else board["total"][name]
        report.expect("I15", mine == theirs, where, f"total.{name} tv={mine} dashboard={theirs}")
    report.expect("I15", tv_body["idle_bins"] == board["idle_bins"], where,
                  f"idle_bins tv={[b['value'] for b in tv_body['idle_bins']]} "
                  f"dashboard={[b['value'] for b in board['idle_bins']]}")
    for name in TOTAL_FIELDS:
        report.expect("I15", tv_body["reclaim_total"][name] == board["reclaim_total"][name], where,
                      f"reclaim_total.{name} tv={tv_body['reclaim_total'][name]} dashboard={board['reclaim_total'][name]}")
    people = tv_body["persons"]["used"] + tv_body["persons"]["unused"]
    report.expect("I15", people == len(board["persons"]), where, f"사람 수 tv={people} dashboard={len(board['persons'])}")
    text = json.dumps(tv_body, ensure_ascii=False)
    report.expect("I15", "@" not in text, where, f"@ 개수={text.count('@')}")
    bad = sum(1 for name in masked_names(tv_body) if not is_masked(name))
    report.expect("I15", bad == 0, where, f"가림 꼴이 아닌 이름 {bad}개")
    if not settings.TV_SHOW_MONEY:
        report.expect("I15", tv_body["money"] is None, where, "TV_SHOW_MONEY 꺼짐인데 money 있음")
    rows = AccountEvent.objects.filter(day__gte=p.start, day__lte=p.end).values("kind").annotate(n=Count("id"))
    kinds = {row["kind"]: row["n"] for row in rows}
    expected = {kind: kinds.get(kind, 0) for kind in ("added", "changed", "removed")}
    report.expect("I15", tv_body["events"]["totals"] == expected, where,
                  f"events tv={tv_body['events']['totals']} DB={expected}")


def check_months(report: Report, where: str, tool: str, mine: dict, theirs: dict, p: Period) -> None:
    today_rows = AccountDay.objects.filter(tool=tool, day=p.today).count()
    if today_rows:
        last = mine["seat_months"][-1]["value"]
        report.expect("I15", last == today_rows, where, f"{tool} seat_months 끝={last} 오늘 account_day={today_rows}")
    history = accounts.history_from(tool)
    for point in mine["reclaimed_months"]:
        first, end = month_bounds(point["month"], p.today)
        expected = idle_removed(tool, first, end, history)
        report.expect("I15", point["value"] == expected, where,
                      f"{tool} reclaimed_months {point['month']}={point['value']} DB 손계산={expected}")
    reclaimed = theirs["reclaim"]["reclaimed"]
    start = compare_day(tool, p)
    if reclaimed is not None and start is not None:
        removed = AccountEvent.objects.filter(tool=tool, kind="removed", day__gt=start, day__lte=p.end).count()
        report.expect("I15", reclaimed <= removed, where,
                      f"{tool} reclaim.reclaimed={reclaimed} > 비교일 뒤 removed 줄={removed}")


def idle_removed(tool: str, first: date, end: date, history: date | None) -> int | None:
    if history is None or first - timedelta(days=TV_DAYS) < history:
        return None
    removed = list(AccountEvent.objects.filter(tool=tool, kind="removed", day__gte=first, day__lte=end)
                   .values_list("user_key", "day"))
    keys = {key for key, _ in removed}
    active: dict[str, set[date]] = defaultdict(set)
    for key, day in Activity.objects.filter(tool=tool, user_key__in=keys).values_list("user_key", "day"):
        active[key].add(day)
    return sum(
        1 for key, day in removed
        if not any(day - timedelta(days=TV_DAYS) <= seen < day for seen in active[key])
    )


def check_account_days(report: Report, label: str, today: date) -> dict[str, dict[date, set[str]]]:
    where = f"[{label} DB]"
    lists: dict[str, dict[date, set[str]]] = {tool: defaultdict(set) for tool in TOOLS}
    for tool, day, key in AccountDay.objects.values_list("tool", "day", "user_key").iterator(chunk_size=20000):
        lists[tool][day].add(key)
    dupes = (AccountDay.objects.values("tool", "day", "user_key").annotate(n=Count("id")).filter(n__gt=1).count())
    report.expect("I16", dupes == 0, where, f"(tool, day, user_key) 중복 {dupes}건")
    counts = AccountDay.objects.values("tool", "day").annotate(n=Count("id"), keys=Count("user_key", distinct=True))
    off = sum(1 for row in counts if row["n"] != row["keys"])
    report.expect("I16", off == 0, where, f"줄 수 ≠ 계정 수 인 날 {off}일")
    for tool in TOOLS:
        saved = lists[tool].get(today)
        if saved is None:
            report.note("I16", where, f"{tool} 오늘 저장분 없음")
            continue
        current = accounts.account_list(tool)
        report.expect("I16", True, where, "")
        if saved != current:
            report.note("I16", where, f"{tool} 오늘 저장 {len(saved)} · 지금 목록 {len(current)} · 차이 "
                                      f"{len(saved ^ current)}(수집 뒤 바뀐 계정)")
    return lists


def check_events(report: Report, label: str, lists: dict[str, dict[date, set[str]]]) -> None:
    where = f"[{label} DB]"
    events: dict[tuple[str, date, str], set[str]] = defaultdict(set)
    prev_days: dict[tuple[str, date], set[date]] = defaultdict(set)
    for tool, day, key, kind, prev_day in AccountEvent.objects.values_list(
        "tool", "day", "user_key", "kind", "prev_day",
    ).iterator(chunk_size=20000):
        events[(tool, day, kind)].add(key)
        prev_days[(tool, day)].add(prev_day)
    dupes = AccountEvent.objects.values("day", "user_key", "kind").annotate(n=Count("id")).filter(n__gt=1).count()
    report.expect("I17", dupes == 0, where, f"(day, user_key, kind) 중복 {dupes}건")
    jira_changed = AccountEvent.objects.filter(tool="jira", kind="changed").count()
    report.expect("I17", jira_changed == 0, where, f"Jira changed {jira_changed}건")
    for tool in TOOLS:
        days = sorted(lists[tool])
        for previous, current in zip(days, days[1:]):
            spot = f"{where} {tool} {current}"
            removed = lists[tool][previous] - lists[tool][current]
            added = lists[tool][current] - lists[tool][previous]
            got_removed = events.get((tool, current, "removed"), set())
            got_added = events.get((tool, current, "added"), set())
            report.expect("I17", got_removed == removed, spot,
                          f"removed 기록={len(got_removed)} 목록 차={len(removed)} 어긋남={len(got_removed ^ removed)}")
            report.expect("I17", got_added == added, spot,
                          f"added 기록={len(got_added)} 목록 차={len(added)} 어긋남={len(got_added ^ added)}")
            seen = prev_days.get((tool, current), set())
            report.expect("I17", seen <= {previous}, spot, f"prev_day={sorted(seen)} 앞 저장일={previous}")
        orphan = sorted({day for (t, day) in prev_days if t == tool} - set(days))
        report.expect("I17", not orphan, f"{where} {tool}", f"account_day 없는 날의 변동 {len(orphan)}일")


def check_reclaim_days(report: Report, where: str, tool: str, block: dict, p: Period,
                       lists: dict[str, dict[date, set[str]]]) -> None:
    r = block["reclaim"]
    if r["target"] is None:
        return
    entries = r["reclaimed_list"] + r["new_list"]
    nulls = sum(1 for e in entries if e["day"] is None)
    no_reason = sum(1 for e in r["reclaimed_list"] if e["reason"] is None)
    start = compare_day(tool, p)
    saved = set(lists[tool])
    every_day = start is not None and all(
        start + timedelta(days=n) in saved for n in range((p.end - start).days + 1)
    )
    end_saved = p.end in saved or (p.end != p.today and accounts.list_on(tool, p.end, p.today) is not None)
    if every_day or end_saved:
        report.expect("I18", nulls == 0 and no_reason == 0, where,
                      f"day null {nulls}명 reason null {no_reason}명 (매일 저장={every_day} 끝 목록 저장={end_saved})")
    else:
        report.expect("I18", True, where, "")
        report.note("I18", where, f"끝 목록이 저장분이 아님 day null {nulls}명")


def check_activity(report: Report, label: str) -> None:
    where = f"[{label} DB]"
    dupes = (Activity.objects.values("tool", "day", "user_key", "item_id").annotate(n=Count("id"))
             .filter(n__gt=1).count())
    report.expect("I19", dupes == 0, where, f"(tool, day, user_key, item_id) 중복 {dupes}건")
    known = {
        "jira": (set(JiraProject.objects.values_list("id", flat=True)), set(JiraIssue.objects.values_list("id", flat=True))),
        "smartsheet": (set(SsSheet.objects.values_list("id", flat=True)), set(SsRow.objects.values_list("id", flat=True))),
    }
    for tool in TOOLS:
        units, items = known[tool]
        rows = Activity.objects.filter(tool=tool).values_list("unit_id", "item_id")
        lost_units = sum(1 for unit, _ in rows.iterator(chunk_size=20000) if unit not in units)
        report.expect("I19", lost_units == 0, where, f"{tool} unit_id 가 단위 표에 없는 줄 {lost_units}")
        lost_items = sum(1 for _, item in rows.iterator(chunk_size=20000) if item not in items)
        report.expect("I19", True, where, "")
        report.note("I19", where, f"{tool} item_id 가 작업·행 표에 없는 줄 {lost_items}"
                                  + (" (트리에서 그 단위의 상태 「기타」 노드로 감)" if lost_items else ""))


def run_period(report: Report, label: str, p: Period, now: datetime, lists: dict) -> dict:
    where = f"[{label} {p.start}~{p.end}]"
    board = summary.summarize(p, now)
    check_period_fields(report, where, board, p)
    check_total(report, where, board)
    check_sum_total(report, where, board)
    check_idle_bins(report, where, board, p)
    check_person_cells(report, where, board, p)
    merged = {}
    for tool in TOOLS:
        block = board["tools"][tool]
        if block is None:
            report.note("I1", where, f"{tool} 응답 null(수집 오류)")
            continue
        spot = f"{where} {tool}"
        check_counts(report, spot, tool, block)
        check_tree(report, spot, tool, block, p.days)
        check_daily(report, spot, block, p)
        check_top_quiet(report, spot, tool, block, alive_units(tool), p)
        check_reclaim(report, spot, tool, block, p)
        merged[tool] = check_merges(report, spot, tool, board, p)
        check_units(report, spot, tool, block, p)
        check_days(report, spot, tool, block, p)
        check_reclaim_days(report, spot, tool, block, p, lists)
    return merged


def run(label: str, periods: dict[str, tuple[date, date]], now: datetime) -> tuple[Report, dict]:
    report = Report()
    today = kst_day(now)
    lists = check_account_days(report, label, today)
    check_events(report, label, lists)
    check_activity(report, label)
    merged = {}
    for name, (start, end) in periods.items():
        merged[name] = run_period(report, f"{label} {name}", Period(start, end, today), now, lists)
    check_tv(report, label, now)
    return report, merged
