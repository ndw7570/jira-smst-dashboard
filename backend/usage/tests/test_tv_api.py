import json
import re
from datetime import date, datetime, timezone
from decimal import ROUND_HALF_UP, Decimal
from unittest import mock

from django.core.cache import cache
from django.test import SimpleTestCase, override_settings
from rest_framework.test import APIClient

from usage.models import AccountEvent, MetricDay
from usage.services.tv import mask
from usage.tests.factories import make_account_days, make_activity, make_jira_user, make_ss_user
from usage.tests.table_data import make_jira_table, make_ss_table
from usage.tests.test_api import NOW, ApiCase, JIRA, SMARTSHEET, succeed

TV = "/api/usage/tv/"
DASHBOARD = "/api/usage/dashboard/"
TOP_KEYS = {
    "today", "period", "prev", "tools", "total", "events", "persons", "people", "reclaim_total", "reclaimed_list",
    "seats", "money", "J", "S", "since", "login",
}
MASKED = re.compile(r"^([가-힣]○{1,2}[가-힣]?|[A-Z]{2}\*\*\*[a-zA-Z]?|[A-Z]\*\*\*|이름 없음)$")
PRICES = {"TV_SHOW_MONEY": True, "TV_SEAT_PRICE_JIRA": 15000, "TV_SEAT_PRICE_SMARTSHEET": 20000}


def names_in(node):
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "name" and not isinstance(value, (dict, list)):
                yield value
            else:
                yield from names_in(value)
    elif isinstance(node, list):
        for value in node:
            yield from names_in(value)


def person_names(results):
    found = list(names_in(results["persons"]["rows"]))
    found += list(names_in(results["events"]["recent"]))
    found += list(names_in(results["reclaimed_list"]))
    return found


class MaskTest(SimpleTestCase):
    def test_mask_shapes(self):
        self.assertEqual(mask("김민준"), "김○준")
        self.assertEqual(mask("  이서연 "), "이○연")
        self.assertEqual(mask("남궁민수"), "남○○수")
        self.assertEqual(mask("김민"), "김○")
        self.assertEqual(mask("hong.gd"), "HO***d")
        self.assertEqual(mask("Hong"), "HO***g")
        self.assertEqual(mask("John Smith"), "JO***h")
        self.assertEqual(mask("_svc"), "이름 없음")
        self.assertEqual(mask("9f2c-0001"), "이름 없음")
        self.assertEqual(mask("712020:abc"), "이름 없음")
        self.assertEqual(mask("  "), "이름 없음")
        self.assertEqual(mask(""), "이름 없음")
        self.assertEqual(mask(None), "이름 없음")

    def test_mask_short_latin_word_keeps_first_letter(self):
        self.assertEqual(mask("Lee"), "L***")
        self.assertEqual(mask("Li"), "L***")
        self.assertEqual(mask("J"), "J***")

    def test_mask_never_leaks_a_non_letter(self):
        self.assertEqual(mask("a@x.test"), "A***")
        self.assertEqual(mask("j.kim"), "J***")
        self.assertEqual(mask("john2"), "JO***")

    def test_mask_keeps_at_most_two_dots(self):
        self.assertEqual(mask("남궁민수"), "남○○수")
        self.assertEqual(mask("남궁민수아"), "남○○아")

    def test_mask_hides_only_the_name_before_a_tag(self):
        self.assertEqual(mask("홍길동/개발팀"), "홍○동/개발팀")
        self.assertEqual(mask("홍길동(퇴사)"), "홍○동(퇴사)")
        self.assertEqual(mask("Hong[ext]"), "HO***g[ext]")
        self.assertEqual(mask("John Smith"), "JO***h")
        self.assertEqual(mask("/개발팀"), "이름 없음")
        self.assertEqual(mask("홍 길동"), "홍○동")

    def test_mask_uncased_scripts_keep_first_and_last(self):
        self.assertEqual(mask("山田"), "山○")
        self.assertEqual(mask("山田太郎"), "山○○郎")
        self.assertEqual(mask("ㄱ나"), "ㄱ○")


class TvCase(ApiCase):
    def setUp(self):
        super().setUp()
        cache.clear()
        self.anon = APIClient()

    def tv(self, query="", **extra):
        with mock.patch("django.utils.timezone.now", return_value=NOW):
            return self.anon.get(TV + query, **extra)

    def tv_results(self, query=""):
        response = self.tv(query)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()["results"]


class TvAccessTest(TvCase):
    def test_no_login_from_localhost_is_200(self):
        results = self.tv_results()
        self.assertEqual(set(results), TOP_KEYS)
        self.assertEqual(results["period"], {"from": "2026-11-18", "to": "2026-12-17", "days": 30})
        self.assertEqual(results["prev"], {"from": "2026-10-19", "to": "2026-11-17", "covered": {"jira": None, "smartsheet": None}})

    def test_outside_ip_through_proxy_is_403_without_data(self):
        response = self.tv(HTTP_X_FORWARDED_FOR="203.0.113.5")
        self.assertEqual(response.status_code, 403)
        body = response.json()
        self.assertEqual((body["code"], body["code_no"]), ("TV_FORBIDDEN", 40306))
        self.assertNotIn("results", body)
        self.assertEqual(body["errors"], [])

    def test_loopback_through_proxy_is_200(self):
        self.assertEqual(self.tv(HTTP_X_FORWARDED_FOR="127.0.0.9").status_code, 200)

    def test_bad_forwarded_value_is_403(self):
        self.assertEqual(self.tv(HTTP_X_FORWARDED_FOR="not-an-ip").status_code, 403)

    @override_settings(TV_ALLOWED_NETS=("198.51.100.0/24",))
    def test_allowed_nets_setting_is_used(self):
        self.assertEqual(self.tv().status_code, 403)
        self.assertEqual(self.tv(HTTP_X_FORWARDED_FOR="198.51.100.7").status_code, 200)
        self.assertEqual(self.tv(HTTP_X_FORWARDED_FOR="198.51.100.7, 203.0.113.5").status_code, 403)

    @override_settings(TV_ENABLED=False)
    def test_disabled_is_404_without_data(self):
        response = self.tv()
        self.assertEqual(response.status_code, 404)
        body = response.json()
        self.assertEqual((body["code"], body["code_no"]), ("TV_DISABLED", 40404))
        self.assertNotIn("results", body)

    def test_post_is_not_allowed(self):
        self.assertEqual(self.anon.post(TV).status_code, 405)


class DashboardTvFlagTest(ApiCase):
    def test_dashboard_carries_tv_enabled(self):
        self.assertIs(self.results(DASHBOARD)["tv_enabled"], True)
        with override_settings(TV_ENABLED=False):
            self.assertIs(self.results(DASHBOARD)["tv_enabled"], False)


class TvMaskingTest(TvCase):
    def test_no_email_and_every_name_masked(self):
        succeed(JIRA, SMARTSHEET)
        make_jira_table()
        make_ss_table()
        make_ss_user("k@x.test", "김민준")
        make_account_days("smartsheet", [date(2026, 12, 17)], ["k@x.test"])
        response = self.tv()
        self.assertEqual(response.status_code, 200)
        text = json.dumps(response.json(), ensure_ascii=False)
        self.assertNotIn("@", text)
        self.assertNotIn("user ", text)
        results = response.json()["results"]
        names = person_names(results)
        self.assertTrue(names)
        self.assertTrue(all(MASKED.match(name) for name in names), names)
        self.assertIn("김○준", names)

    def test_person_rows_are_whitelisted(self):
        succeed(JIRA, SMARTSHEET)
        make_jira_table()
        make_ss_table()
        persons = self.tv_results()["persons"]
        self.assertLessEqual(len(persons["rows"]), 7)
        for row in persons["rows"]:
            self.assertEqual(set(row), {"name", "j", "s"})
            for cell in (row["j"], row["s"]):
                if cell is not None:
                    self.assertEqual(set(cell), {"used", "last", "count", "units"})
        self.assertEqual(
            set(persons), {"used", "unused", "review", "used_rate", "idle_bins", "rows"},
        )
        self.assertEqual(persons["used"] + persons["unused"], 4)


class TvNumbersTest(TvCase):
    def test_tool_block_matches_dashboard_for_30_days(self):
        succeed(JIRA, SMARTSHEET)
        make_jira_table()
        make_ss_table()
        tv = self.tv_results()
        board = self.results(DASHBOARD)
        for tool in ("jira", "smartsheet"):
            for field in ("accounts", "used", "unused", "items", "per_person", "daily"):
                self.assertEqual(tv["tools"][tool][field], board["tools"][tool][field], (tool, field))
            self.assertEqual(tv["tools"][tool]["top"], board["tools"][tool]["top"][:5])
            self.assertEqual(set(tv["tools"][tool]["prev"]), {"accounts", "used", "unused", "items", "per_person",
                                                               "used_rate"})
        self.assertEqual(tv["total"]["items"], board["tools"]["jira"]["items"] + board["tools"]["smartsheet"]["items"])
        self.assertEqual(tv["J"], {k: board["J"][k] for k in ("at", "error", "stale")})

    def test_total_per_person_uses_account_items_over_used(self):
        succeed(JIRA, SMARTSHEET)
        make_jira_table()
        make_ss_table()
        tv = self.tv_results()
        board = self.results(DASHBOARD)
        tools = board["tools"].values()
        items = sum(tool["account_items"] for tool in tools)
        used = sum(tool["used"] for tool in tools)
        self.assertEqual(tv["total"]["per_person"], int((Decimal(items) / Decimal(used)).quantize(Decimal("1"), ROUND_HALF_UP)))
        for tool in tools:
            self.assertEqual(
                tool["per_person"],
                int((Decimal(tool["account_items"]) / Decimal(tool["used"])).quantize(Decimal("1"), ROUND_HALF_UP)),
            )

    def test_events_one_of_each_kind(self):
        succeed(JIRA, SMARTSHEET)
        make_jira_table()
        make_ss_table()
        AccountEvent.objects.create(
            day=date(2026, 12, 17), tool="smartsheet", user_key="a@x.test", kind="changed",
            prev_day=date(2026, 12, 16), reason="permission", detail="admin: false → true",
        )
        AccountEvent.objects.create(
            day=date(2026, 12, 16), tool="jira", user_key="Z", kind="removed", prev_day=date(2026, 12, 15),
            reason="deleted",
        )
        events = self.tv_results()["events"]
        self.assertEqual(events["totals"], {"added": 2, "changed": 3, "removed": 1})
        self.assertEqual(events["changed_by_reason"], {
            "inactive": 1, "reactivated": 0, "unassigned": 0, "declined": 0, "seat_changed": 1, "permission": 1,
            "other": 0,
        })
        self.assertEqual(events["by_tool"]["smartsheet"], {"added": 1, "changed": 2, "removed": 0})
        self.assertEqual(len(events["daily"]), 30)
        self.assertEqual(events["daily"][-1], {"day": "2026-12-17", "added": 0, "changed": 1, "removed": 0})
        self.assertEqual(events["recent"][0], {
            "day": "2026-12-17", "prev_day": "2026-12-16", "tool": "smartsheet", "kind": "changed",
            "name": "US***a", "reason": "permission", "detail": "admin: false → true", "source": "snapshot",
            "changed_at": None, "actor": None,
        })

    def test_prev_has_reason_counts_too(self):
        succeed(JIRA)
        make_jira_table()
        AccountEvent.objects.create(
            day=date(2026, 11, 10), tool="jira", user_key="Q", kind="changed", prev_day=date(2026, 11, 9),
            reason="reactivated",
        )
        events = self.tv_results("?from=2026-11-18&to=2026-12-17")["events"]
        self.assertEqual(events["prev"]["changed"], 1)
        self.assertEqual(events["prev"]["changed_by_reason"]["reactivated"], 1)

    def test_audit_line_has_time_and_masked_actor(self):
        succeed(JIRA)
        make_jira_user("acc-g", "홍길동")
        make_jira_user("acc-f", "김철수")
        moment = datetime(2026, 12, 17, 1, 0, tzinfo=timezone.utc)
        AccountEvent.objects.create(
            day=date(2026, 12, 17), tool="jira", user_key="acc-f", kind="changed", prev_day=date(2026, 12, 17),
            reason="permission", source="audit", actor_key="acc-g", changed_at=moment,
            detail="User added to group jira-admins",
        )
        line = self.tv_results()["events"]["recent"][0]
        self.assertEqual(
            (line["name"], line["actor"], line["source"], line["changed_at"]),
            ("김○수", "홍○동", "audit", "2026-12-17T01:00:00Z"),
        )
        self.assertNotIn("acc-g", json.dumps(line))

    def test_seats_bought_from_latest_metric_day(self):
        succeed(JIRA)
        make_jira_table()
        MetricDay.objects.create(day=date(2026, 12, 16), tool="jira", name="seats_bought", value=280)
        MetricDay.objects.create(day=date(2026, 12, 17), tool="jira", name="seats_bought", value=300)
        MetricDay.objects.create(day=date(2026, 12, 17), tool="jira", name="seats_remaining", value=40)
        seats = self.tv_results()["seats"]["jira"]
        self.assertEqual((seats["bought"], seats["remaining"]), (300, 40))

    def test_board_criterion_counts_are_one_one_one(self):
        succeed(SMARTSHEET)
        for kind, key in (("added", "n@x.test"), ("changed", "c@x.test"), ("removed", "r@x.test")):
            AccountEvent.objects.create(
                day=date(2026, 12, 10), tool="smartsheet", user_key=key, kind=kind, prev_day=date(2026, 12, 9),
            )
        self.assertEqual(self.tv_results()["events"]["totals"], {"added": 1, "changed": 1, "removed": 1})

    def test_months_are_six_month_ends(self):
        succeed(JIRA, SMARTSHEET)
        make_jira_table()
        make_account_days("jira", [date(2026, 11, 30)], ["A", "B", "C", "Z"])
        make_account_days("jira", [date(2026, 10, 15)], ["A"])
        AccountEvent.objects.create(
            day=date(2026, 11, 3), tool="jira", user_key="Z", kind="removed", prev_day=date(2026, 11, 2),
        )
        tool = self.tv_results()["tools"]["jira"]
        self.assertEqual([m["month"] for m in tool["seat_months"]],
                         ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"])
        self.assertEqual([m["value"] for m in tool["seat_months"]], [None, None, None, 1, 4, 3])
        self.assertEqual([m["value"] for m in tool["unused_months"]], [None, None, None, 1, 4, 1])
        self.assertEqual([m["value"] for m in tool["reclaimed_months"]], [0, 0, 0, 0, 1, 1])


class TvPeopleTest(TvCase):
    LAST_DAYS = {
        "P1": date(2026, 12, 17), "P2": date(2026, 12, 11), "P3": date(2026, 12, 10), "P4": date(2026, 11, 18),
        "P5": date(2026, 11, 17), "P6": date(2026, 9, 19), "P7": date(2026, 9, 18), "P8": date(2026, 6, 1),
    }

    def seed(self):
        succeed(JIRA, SMARTSHEET)
        for number, (key, last) in enumerate(self.LAST_DAYS.items(), start=1):
            make_jira_user(key, f"user {key}", email=f"{key.lower()}@x.test")
            make_activity("jira", key, last, number)
        make_jira_user("P9", "user P9", email="p9@x.test")
        make_ss_user("p1@x.test", "user P1")
        make_activity("smartsheet", "p1@x.test", date(2026, 12, 1), 100)

    def test_people_buckets_count_each_person_once(self):
        self.seed()
        people = self.tv_results()["people"]
        self.assertEqual(people, {
            "total": 9, "active_within": {"7": 2, "30": 4, "90": 6}, "over_90": 2, "none": 1,
        })

    def test_total_is_the_three_groups(self):
        self.seed()
        people = self.tv_results()["people"]
        self.assertEqual(people["total"], people["active_within"]["90"] + people["over_90"] + people["none"])

    def test_chosen_period_does_not_change_people(self):
        self.seed()
        default = self.tv_results()["people"]
        chosen = self.tv_results("?from=2026-11-10&to=2026-11-29")["people"]
        self.assertEqual(chosen, default)

    def test_people_has_only_counts(self):
        self.seed()
        people = self.tv_results()["people"]
        self.assertEqual(set(people), {"total", "active_within", "over_90", "none"})
        self.assertEqual(set(people["active_within"]), {"7", "30", "90"})
        self.assertNotIn("idle_top", self.tv_results())


class TvMoneyTest(TvCase):
    def test_money_off_is_null_and_no_won(self):
        succeed(JIRA, SMARTSHEET)
        make_jira_table()
        make_ss_table()
        response = self.tv()
        self.assertIsNone(response.json()["results"]["money"])
        text = json.dumps(response.json(), ensure_ascii=False)
        self.assertNotIn("원", text)
        seats = response.json()["results"]["seats"]
        self.assertEqual(seats["total"]["seats"], 6)
        self.assertEqual(seats["total"]["unused"], 2)
        self.assertEqual(seats["total"]["freed_total"], 2)

    @override_settings(TV_SHOW_MONEY=True, TV_SEAT_PRICE_JIRA=15000, TV_SEAT_PRICE_SMARTSHEET=None)
    def test_money_on_without_both_prices_is_null(self):
        succeed(JIRA)
        make_jira_table()
        self.assertIsNone(self.tv_results()["money"])

    @override_settings(**PRICES)
    def test_waterfall_sums(self):
        succeed(JIRA)
        make_jira_table(first_run_day=date(2026, 10, 1), list_from=date(2026, 11, 1))
        results = self.tv_results()
        seats = results["seats"]["jira"]
        self.assertEqual(seats, {
            "seats": 3, "unused": 1, "freed": 1, "reused": 1, "freed_total": 1, "bought": None, "remaining": None,
        })
        money = results["money"]
        self.assertEqual(money["seat_cost"], 45000)
        self.assertEqual(money["leaking"], 15000)
        self.assertEqual(money["saved"], 15000)
        self.assertEqual(money["not_bought"], 15000)
        self.assertEqual(money["saved_total"], 15000)
        self.assertEqual(money["annual"], 180000)
        self.assertEqual(
            money["waterfall_end"], money["seat_cost"] - money["leaking"] + money["saved"] + money["not_bought"],
        )
        self.assertEqual(len(money["months"]), 6)
        self.assertEqual(money["months"][-1], {"month": "2026-12", "value": 45000})


@override_settings(ACTIVITY_BACKFILL_DAYS=30)
class TvSinceTest(TvCase):
    def test_before_any_collection_every_since_is_null(self):
        since = self.tv_results()["since"]
        self.assertEqual(since, {"months": None, "events": None, "reclaim": None, "review": None})

    def test_short_history_gives_since_dates(self):
        succeed(JIRA, SMARTSHEET)
        make_jira_table()
        make_ss_table()
        since = self.tv_results()["since"]
        self.assertEqual(since["months"], {"from": "2026-12-01", "since": "2027-01-01"})
        self.assertEqual(since["events"], {"from": "2026-12-01", "since": "2026-12-02"})
        self.assertEqual(since["reclaim"], {"from": "2026-12-01", "since": "2026-12-31"})
        self.assertEqual(since["review"], {"from": "2026-11-01", "since": "2027-01-30"})

    def test_short_history_gives_prev_covered_days(self):
        succeed(JIRA, SMARTSHEET)
        make_jira_table()
        make_ss_table()
        self.assertEqual(self.tv_results()["prev"]["covered"], {"jira": 17, "smartsheet": 17})

    def test_record_start_is_the_later_tool(self):
        succeed(JIRA, SMARTSHEET)
        make_jira_table(first_run_day=date(2026, 10, 1), list_from=date(2026, 11, 1))
        make_ss_table()
        since = self.tv_results()["since"]
        self.assertEqual(since["months"], {"from": "2026-12-01", "since": "2027-01-01"})
        self.assertEqual(since["review"], {"from": "2026-11-01", "since": "2027-01-30"})

    def test_reclaim_since_is_null_when_reclaim_is_counted(self):
        succeed(JIRA)
        make_jira_table(first_run_day=date(2026, 10, 1), list_from=date(2026, 11, 1))
        results = self.tv_results()
        self.assertIsNotNone(results["tools"]["jira"]["reclaim"]["target"])
        self.assertIsNone(results["since"]["reclaim"])
        self.assertEqual(results["since"]["months"], {"from": "2026-11-01", "since": "2026-12-01"})
        self.assertEqual(results["since"]["review"], {"from": "2026-09-01", "since": "2026-11-30"})

    def test_tool_without_saved_list_makes_record_dates_null(self):
        succeed(JIRA, SMARTSHEET)
        make_jira_table()
        since = self.tv_results()["since"]
        self.assertIsNone(since["months"])
        self.assertIsNone(since["events"])


class TvPeriodTest(TvCase):
    def test_chosen_period_drives_prev_covered_and_reclaim_since(self):
        succeed(JIRA, SMARTSHEET)
        make_jira_table()
        make_ss_table()
        response = self.tv(QUERY_STRING="from=2026-11-10&to=2026-11-29")
        self.assertEqual(response.status_code, 200, response.content)
        results = response.json()["results"]
        self.assertEqual(results["period"], {"from": "2026-11-10", "to": "2026-11-29", "days": 20})
        self.assertEqual(results["prev"]["from"], "2026-10-21")
        self.assertEqual(results["prev"]["to"], "2026-11-09")
        self.assertEqual(results["prev"]["covered"], {"jira": 9, "smartsheet": 9})
        self.assertEqual(results["since"]["reclaim"], {"from": "2026-12-01", "since": "2026-12-21"})
        self.assertEqual(len(results["tools"]["jira"]["daily"]), 20)
        self.assertEqual(len(results["events"]["daily"]), 20)
        self.assertEqual(len(results["tools"]["jira"]["seat_months"]), 6)

    def test_chosen_period_matches_dashboard_numbers(self):
        succeed(JIRA, SMARTSHEET)
        make_jira_table()
        make_ss_table()
        query = "?from=2026-11-10&to=2026-11-29"
        tv = self.tv(QUERY_STRING=query[1:]).json()["results"]
        board = self.results(DASHBOARD + query)
        for tool in ("jira", "smartsheet"):
            for field in ("accounts", "used", "unused", "items", "per_person", "daily"):
                self.assertEqual(tv["tools"][tool][field], board["tools"][tool][field], (tool, field))

    def test_no_period_is_the_last_30_days(self):
        self.assertEqual(self.tv_results()["period"], {"from": "2026-11-18", "to": "2026-12-17", "days": 30})

    def test_bad_periods_give_invalid_period_without_data(self):
        for query in (
            "from=2026-12-01",
            "from=2026-12-10&to=2026-12-01",
            "from=2026-12-10&to=2026-12-18",
            "from=2025-12-17&to=2026-12-17",
            "from=2026-13-01&to=2026-12-17",
        ):
            with self.subTest(query=query):
                response = self.tv(QUERY_STRING=query)
                self.assertEqual(response.status_code, 400)
                body = response.json()
                self.assertEqual(body["code"], "INVALID_PERIOD")
                self.assertNotIn("results", body)
