import json
import re
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from unittest import mock

from django.test import SimpleTestCase, override_settings
from rest_framework.test import APIClient

from usage.models import AccountEvent
from usage.services.tv import mask
from usage.tests.factories import make_account_days, make_activity, make_ss_user
from usage.tests.table_data import ALPHA, T1, make_jira_table, make_ss_table
from usage.tests.test_api import NOW, ApiCase, JIRA, SMARTSHEET, succeed

TV = "/api/usage/tv/"
DASHBOARD = "/api/usage/dashboard/"
TOP_KEYS = {
    "today", "period", "prev", "tools", "total", "idle_bins", "events", "persons", "reclaim_total", "reclaimed_list",
    "seats", "money", "J", "S", "since",
}
MASKED = re.compile(r"^([가-힣]○○|[A-Z]{2}\*\*\*|[A-Z]\*\*\*|[^\W\d_]○○|이름 없음)$")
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
        self.assertEqual(mask("김민준"), "김○○")
        self.assertEqual(mask("  이서연 "), "이○○")
        self.assertEqual(mask("hong.gd"), "HO***")
        self.assertEqual(mask("_svc"), "이름 없음")
        self.assertEqual(mask("Lee"), "LE***")
        self.assertEqual(mask("John Smith"), "JO***")
        self.assertEqual(mask("9f2c-0001"), "이름 없음")
        self.assertEqual(mask("712020:abc"), "이름 없음")
        self.assertEqual(mask("  "), "이름 없음")
        self.assertEqual(mask(""), "이름 없음")
        self.assertEqual(mask(None), "이름 없음")

    def test_mask_never_leaks_a_second_non_letter(self):
        self.assertEqual(mask("a@x.test"), "A***")
        self.assertEqual(mask("j.kim"), "J***")

    def test_mask_uncased_scripts_keep_one_letter(self):
        self.assertEqual(mask("山田"), "山○○")
        self.assertEqual(mask("ㄱ나"), "ㄱ○○")


class TvCase(ApiCase):
    def setUp(self):
        super().setUp()
        self.anon = APIClient()

    def tv(self, **extra):
        with mock.patch("django.utils.timezone.now", return_value=NOW):
            return self.anon.get(TV, **extra)

    def tv_results(self):
        response = self.tv()
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()["results"]


class TvAccessTest(TvCase):
    def test_no_login_from_localhost_is_200(self):
        results = self.tv_results()
        self.assertEqual(set(results), TOP_KEYS)
        self.assertEqual(results["period"], {"from": "2026-11-18", "to": "2026-12-17", "days": 30})
        self.assertEqual(results["prev"], {"from": "2026-10-19", "to": "2026-11-17"})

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
        self.assertIn("김○○", names)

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
            prev_day=date(2026, 12, 16),
        )
        events = self.tv_results()["events"]
        self.assertEqual(events["totals"], {"added": 2, "changed": 1, "removed": 2})
        self.assertEqual(events["by_tool"]["smartsheet"], {"added": 1, "changed": 1, "removed": 1})
        self.assertEqual(len(events["daily"]), 30)
        self.assertEqual(events["daily"][-1], {"day": "2026-12-17", "added": 0, "changed": 1, "removed": 0})
        self.assertEqual(events["recent"][0]["kind"], "changed")
        self.assertEqual(set(events["recent"][0]), {"day", "tool", "kind", "name", "reason"})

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
        self.assertEqual([m["value"] for m in tool["reclaimed_months"]], [None, None, None, None, None, 1])

    def test_reclaimed_months_count_only_removed_without_activity_in_30_days_before(self):
        succeed(JIRA)
        make_jira_table(first_run_day=date(2026, 10, 1), list_from=date(2026, 9, 1))
        removals = {"Q": date(2026, 10, 5), "Y": date(2026, 11, 10), "W": date(2026, 11, 20),
                    "V": date(2026, 11, 25), "U": date(2026, 12, 16)}
        for key, day in removals.items():
            AccountEvent.objects.create(day=day, tool="jira", user_key=key, kind="removed", prev_day=day)
        for key, day in {"Y": date(2026, 11, 1), "W": date(2026, 10, 20), "V": date(2026, 10, 26),
                         "U": date(2026, 12, 16)}.items():
            make_activity("jira", key, day, T1, ALPHA)
        results = self.tv_results()
        months = results["tools"]["jira"]["reclaimed_months"]
        self.assertEqual([m["value"] for m in months], [None, None, None, 1, 1, 2])
        self.assertEqual(results["since"]["reclaimed_months"], {"from": "2026-09-01", "since": "2026-10-01"})

    def test_total_and_idle_bins_are_the_dashboard_ones_for_30_days(self):
        succeed(JIRA, SMARTSHEET)
        make_jira_table()
        make_ss_table()
        tv = self.tv_results()
        board = self.results(DASHBOARD)
        self.assertEqual({k: tv["total"][k] for k in board["total"]}, board["total"])
        self.assertEqual(tv["idle_bins"], board["idle_bins"])
        values = {entry["key"]: entry["value"] for entry in tv["idle_bins"]}
        self.assertEqual(tv["persons"]["idle_bins"], {
            "1-30": values["d1_30"], "31-60": values["d31_60"], "61-90": values["d61_90"], "90+": values["d91"],
            "none": values["before"],
        })
        self.assertEqual(tv["persons"]["review"], values["d91"])
        self.assertEqual(sum(values.values()), tv["persons"]["unused"])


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
        self.assertEqual(seats, {"seats": 3, "unused": 1, "freed": 1, "reused": 1, "freed_total": 1})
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
        self.assertEqual(since, {
            "months": None, "events": None, "reclaim": None, "review": None, "reclaimed_months": None,
        })

    def test_short_history_gives_since_dates(self):
        succeed(JIRA, SMARTSHEET)
        make_jira_table()
        make_ss_table()
        since = self.tv_results()["since"]
        self.assertEqual(since["months"], {"from": "2026-12-01", "since": "2027-01-01"})
        self.assertEqual(since["events"], {"from": "2026-12-01", "since": "2026-12-02"})
        self.assertEqual(since["reclaim"], {"from": "2026-12-01", "since": "2026-12-02"})
        self.assertEqual(since["review"], {"from": "2026-11-01", "since": "2027-01-30"})
        self.assertEqual(since["reclaimed_months"], {"from": "2026-11-01", "since": "2026-12-01"})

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
