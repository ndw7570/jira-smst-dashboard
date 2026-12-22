from datetime import date, datetime, timedelta

from django.db import connection
from django.test import TestCase, override_settings
from django.test.utils import CaptureQueriesContext

from usage.models import AccountDay, AccountEvent, Activity, CollectRun
from usage.services.accounts import USERS_FALLBACK
from usage.services.api_time import KST
from usage.services.period import Period
from usage.services.reclaim import reclaim_total, tool_reclaim
from usage.services.tool_summary import summarize_tool
from usage.tests.factories import make_account_days, make_activity, make_jira_user, make_ss_user
from usage.tests.table_data import TODAY, days_between, make_jira_table, make_ss_table

LAST_7 = Period(date(2026, 12, 11), TODAY, TODAY)
NUMBERS = ("target", "reclaimed", "new", "remaining")


def reclaim_of(tool, p):
    _, facts = summarize_tool(tool, p)
    result = tool_reclaim(tool, p, facts)
    assert result["reclaimed"] in (None, len(result["reclaimed_list"]))
    assert result["new"] in (None, len(result["new_list"]))
    return result


def numbers(result):
    return {name: result[name] for name in NUMBERS}


def removed(user_key, day, reason="deleted"):
    AccountEvent.objects.create(
        day=day, tool="jira", user_key=user_key, kind="removed", prev_day=day - timedelta(days=1), reason=reason,
    )


@override_settings(ACTIVITY_BACKFILL_DAYS=30)
class JiraReclaimTableTests(TestCase):
    def setUp(self):
        make_jira_table()

    def test_case_1_last_7_days(self):
        result = reclaim_of("jira", LAST_7)
        self.assertEqual(numbers(result), {"target": 2, "reclaimed": 1, "new": 1, "remaining": 1})
        self.assertIsNone(result["note"])
        self.assertEqual(result["reclaimed_list"], [{
            "name": "user B", "email": "b@x.test", "day": "2026-12-13", "prev_day": "2026-12-12",
            "kind": "changed", "reason": "inactive", "changed_at": None, "detail": None, "source": "snapshot",
            "actor": None, "last": None,
        }])
        self.assertEqual(result["new_list"], [{"name": "user D", "email": "d@x.test", "day": "2026-12-15"}])
        for entry in result["reclaimed_list"] + result["new_list"]:
            self.assertIsNotNone(entry["day"])

    def test_case_2_past_period(self):
        result = reclaim_of("jira", Period(date(2026, 12, 4), date(2026, 12, 10), TODAY))
        self.assertEqual(numbers(result), {"target": 3, "reclaimed": 0, "new": 0, "remaining": 2})
        self.assertIsNone(result["note"])
        self.assertEqual((result["reclaimed_list"], result["new_list"]), ([], []))

    def test_case_3_before_saved_lists(self):
        result = reclaim_of("jira", Period(date(2026, 11, 20), date(2026, 11, 26), TODAY))
        self.assertEqual(numbers(result), {"target": None, "reclaimed": None, "new": None, "remaining": 3})
        self.assertEqual(result["note"], "이 길이(7일)는 시작일 2026-12-02 부터 표시")
        self.assertEqual((result["reclaimed_list"], result["new_list"]), ([], []))

    def test_case_5_compare_list_missing_on_day(self):
        AccountDay.objects.filter(tool="jira", day=date(2026, 12, 10)).delete()
        result = reclaim_of("jira", LAST_7)
        self.assertEqual(numbers(result), {"target": 2, "reclaimed": 1, "new": 1, "remaining": 1})
        self.assertEqual(result["note"], "12-09 목록과 비교")

    def test_note_2_without_full_ok_run(self):
        CollectRun.objects.all().delete()
        result = reclaim_of("jira", LAST_7)
        self.assertEqual(numbers(result), {"target": None, "reclaimed": None, "new": None, "remaining": 1})
        self.assertEqual(result["note"], "활동 기록 수집 전")

    def test_note_1_without_account_day(self):
        AccountDay.objects.all().delete()
        result = reclaim_of("jira", LAST_7)
        self.assertEqual(numbers(result), {"target": None, "reclaimed": None, "new": None, "remaining": 1})
        self.assertEqual(result["note"], "계정 목록 저장 전")

    def test_activity_in_prev_period_leaves_target(self):
        make_activity("jira", "B", date(2026, 12, 4), 1, 101)
        result = reclaim_of("jira", LAST_7)
        self.assertEqual(numbers(result), {"target": 1, "reclaimed": 0, "new": 1, "remaining": 1})

    def test_last_is_latest_activity_up_to_end(self):
        make_activity("jira", "B", date(2026, 12, 1), 1, 101)
        make_activity("jira", "B", date(2026, 12, 12), 1, 101)
        result = reclaim_of("jira", LAST_7)
        self.assertEqual(result["reclaimed_list"][0]["last"], "2026-12-12")

    def test_latest_event_in_range(self):
        removed("B", date(2026, 12, 11))
        removed("B", date(2026, 12, 9))
        AccountEvent.objects.create(
            day=date(2026, 12, 5), tool="jira", user_key="D", kind="added", prev_day=date(2026, 12, 4),
        )
        result = reclaim_of("jira", LAST_7)
        self.assertEqual(result["reclaimed_list"][0]["day"], "2026-12-13")
        self.assertEqual(result["reclaimed_list"][0]["reason"], "inactive")
        self.assertEqual(result["new_list"][0]["day"], "2026-12-15")

    def test_reactivated_counts_as_entering_and_permission_is_not_leaving(self):
        AccountEvent.objects.filter(user_key="D").delete()
        AccountEvent.objects.create(
            day=date(2026, 12, 15), tool="jira", user_key="D", kind="changed", prev_day=date(2026, 12, 14),
            reason="reactivated",
        )
        AccountEvent.objects.create(
            day=date(2026, 12, 14), tool="jira", user_key="B", kind="changed", prev_day=date(2026, 12, 13),
            reason="permission", source="audit", actor_key="acc-g",
        )
        result = reclaim_of("jira", LAST_7)
        self.assertEqual(result["new_list"][0]["day"], "2026-12-15")
        self.assertEqual((result["reclaimed_list"][0]["day"], result["reclaimed_list"][0]["reason"]),
                         ("2026-12-13", "inactive"))

    def test_actor_is_real_name(self):
        make_jira_user("acc-g", "홍길동")
        AccountEvent.objects.filter(user_key="B").update(source="audit", actor_key="acc-g", detail="User updated")
        entry = reclaim_of("jira", LAST_7)["reclaimed_list"][0]
        self.assertEqual((entry["actor"], entry["source"], entry["detail"]), ("홍길동", "audit", "User updated"))

    def test_event_before_compare_day_is_ignored(self):
        AccountEvent.objects.filter(user_key="B").delete()
        removed("B", date(2026, 12, 10))
        result = reclaim_of("jira", LAST_7)
        self.assertEqual(result["reclaimed_list"][0]["day"], None)

    def test_order_by_day_then_name_nulls_last(self):
        AccountEvent.objects.filter(user_key="B").delete()
        for key in ("G", "F"):
            make_jira_user(key, f"user {key}", email=f"{key}@X.test", active=False)
            make_account_days("jira", days_between(date(2026, 12, 1), date(2026, 12, 12)), [key])
            removed(key, date(2026, 12, 13))
        make_jira_user("H", "user H", active=False)
        make_account_days("jira", days_between(date(2026, 12, 1), date(2026, 12, 11)), ["H"])
        removed("H", date(2026, 12, 12))
        result = reclaim_of("jira", LAST_7)
        self.assertEqual(result["reclaimed"], 4)
        self.assertEqual([e["name"] for e in result["reclaimed_list"]], ["user H", "user F", "user G", "user B"])
        self.assertEqual(result["reclaimed_list"][1]["email"], "f@x.test")
        self.assertEqual(result["reclaimed_list"][3], {
            "name": "user B", "email": "b@x.test", "day": None, "prev_day": None, "kind": None, "reason": None,
            "changed_at": None, "detail": None, "source": None, "actor": None, "last": None,
        })

    def test_unknown_user_named_by_key(self):
        make_account_days("jira", days_between(date(2026, 12, 1), date(2026, 12, 12)), ["Z"])
        result = reclaim_of("jira", LAST_7)
        self.assertIn({
            "name": "Z", "email": "", "day": None, "prev_day": None, "kind": None, "reason": None,
            "changed_at": None, "detail": None, "source": None, "actor": None, "last": None,
        }, result["reclaimed_list"])


@override_settings(ACTIVITY_BACKFILL_DAYS=3)
class JiraShortHistoryTests(TestCase):
    def test_case_4_short_history(self):
        make_jira_table(first_run_day=date(2026, 12, 10), list_from=date(2026, 12, 10))
        result = reclaim_of("jira", LAST_7)
        self.assertEqual(numbers(result), {"target": None, "reclaimed": None, "new": None, "remaining": 1})
        self.assertEqual(result["note"], "이 길이(7일)는 시작일 2026-12-14 부터 표시")


@override_settings(ACTIVITY_BACKFILL_DAYS=30)
class SmartsheetReclaimTableTests(TestCase):
    def test_ss_table(self):
        make_ss_table()
        result = reclaim_of("smartsheet", LAST_7)
        self.assertEqual(numbers(result), {"target": 2, "reclaimed": 1, "new": 1, "remaining": 1})
        self.assertIsNone(result["note"])
        self.assertEqual(result["reclaimed_list"], [{
            "name": "user d", "email": "d@x.test", "day": "2026-12-14", "prev_day": "2026-12-13",
            "kind": "changed", "reason": "seat_changed", "changed_at": "2026-12-14T02:30:00Z", "detail": None,
            "source": "snapshot", "actor": None, "last": "2026-12-03",
        }])
        self.assertEqual(result["new_list"], [{"name": "user c", "email": "c@x.test", "day": "2026-12-16"}])

    def test_plan_users_forbidden_gives_note_1(self):
        CollectRun.objects.create(
            tool="smartsheet", kind="full", status="ok", started_at=datetime(2026, 12, 1, 9, tzinfo=KST),
            error=USERS_FALLBACK,
        )
        make_ss_user("a@x.test", "user a", seat_type=None, status=None)
        result = reclaim_of("smartsheet", LAST_7)
        self.assertEqual(numbers(result), {"target": None, "reclaimed": None, "new": None, "remaining": 1})
        self.assertEqual(result["note"], "계정 목록 저장 전")


def tool_entry(target, reclaimed, new, remaining):
    return {"reclaim": {"target": target, "reclaimed": reclaimed, "new": new, "remaining": remaining}}


class ReclaimTotalTests(TestCase):
    def test_sums_both_tools(self):
        total = reclaim_total({"jira": tool_entry(2, 1, 1, 1), "smartsheet": tool_entry(3, 2, 0, 4)})
        self.assertEqual(total, {"target": 5, "reclaimed": 3, "new": 1, "remaining": 5})

    def test_null_field_on_one_side(self):
        total = reclaim_total({"jira": tool_entry(None, None, None, 1), "smartsheet": tool_entry(3, 2, 0, 4)})
        self.assertEqual(total, {"target": None, "reclaimed": None, "new": None, "remaining": 5})

    def test_null_tool(self):
        total = reclaim_total({"jira": tool_entry(2, 1, 1, 1), "smartsheet": None})
        self.assertEqual(total, {"target": None, "reclaimed": None, "new": None, "remaining": None})


def grow(factor):
    CollectRun.objects.create(tool="jira", kind="full", status="ok", started_at=datetime(2026, 11, 1, 9, tzinfo=KST))
    keys = [f"u{n}" for n in range(factor)]
    gone = [f"g{n}" for n in range(factor)]
    fresh = [f"n{n}" for n in range(factor)]
    for key in keys + gone + fresh:
        make_jira_user(key, key, email=f"{key}@x.test")
    make_account_days("jira", days_between(date(2026, 12, 1), date(2026, 12, 10)), keys + gone)
    make_account_days("jira", days_between(date(2026, 12, 11), date(2026, 12, 16)), keys + fresh)
    for key in gone:
        removed(key, date(2026, 12, 11))
        make_activity("jira", key, date(2026, 12, 2), 1, 101)
    for key in fresh:
        AccountEvent.objects.create(
            day=date(2026, 12, 11), tool="jira", user_key=key, kind="added", prev_day=date(2026, 12, 10),
        )
    for n, key in enumerate(keys):
        make_activity("jira", key, date(2026, 12, 5), 100 + n, 101)


@override_settings(ACTIVITY_BACKFILL_DAYS=30)
class ReclaimQueryCountTests(TestCase):
    def query_count(self, factor):
        for model in (AccountDay, AccountEvent, Activity, CollectRun):
            model.objects.all().delete()
        grow(factor)
        p = Period(date(2026, 12, 11), date(2026, 12, 16), TODAY)
        _, facts = summarize_tool("jira", p)
        with CaptureQueriesContext(connection) as ctx:
            result = tool_reclaim("jira", p, facts)
        self.assertEqual(result["reclaimed"], factor)
        self.assertEqual(result["new"], factor)
        return len(ctx.captured_queries)

    def test_query_count_fixed(self):
        self.assertEqual(self.query_count(10), self.query_count(1))
