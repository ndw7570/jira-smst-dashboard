from datetime import timedelta

from django.test import override_settings
from rest_framework.test import APIClient

from usage.services import cleanup
from usage.tests.factories import make_jira_user, make_ss_user
from usage.tests.test_api import NOW, ApiCase, Tier, person
from users.models import LoginEvent

SUMMARY = "/api/auth/logins/summary/"
LIST = "/api/auth/logins/"
TV = "/api/usage/tv/"
IP_A = "192.0.2.11"
IP_B = "192.0.2.12"
AGENT = "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36"


def ms(moment):
    return int(moment.timestamp() * 1000)


def event(login_id, minutes_ago, ok=True, user=None, reason=None, ip=IP_A, role=None, temp=False, method="password"):
    return LoginEvent.objects.create(
        at=NOW - timedelta(minutes=minutes_ago), login_id=login_id, user=user,
        result="ok" if ok else "fail", fail_reason=None if ok else reason, method=method, ip=ip,
        user_agent=AGENT, device="Chrome, Windows", role=role if ok else None, temp_password=temp,
    )


class LoginCase(ApiCase):
    def setUp(self):
        super().setUp()
        self.admin = person("synth-boss", Tier.ADMIN)
        self.client.force_authenticate(self.admin)


class LoginPermissionTest(LoginCase):
    def test_anonymous_gets_401(self):
        for path in (SUMMARY, LIST):
            self.assertEqual(APIClient().get(path).status_code, 401)

    def test_operator_gets_403(self):
        self.client.force_authenticate(self.operator)
        for path in (SUMMARY, LIST):
            response = self.get(path)
            self.assertEqual((response.status_code, response.json()["code"]), (403, "PERMISSION_DENIED"))

    def test_admin_and_system_admin_get_200(self):
        for path in (SUMMARY, LIST):
            self.assertEqual(self.get(path).status_code, 200)
        self.client.force_authenticate(person("synth-master", Tier.SYSTEM_ADMIN))
        for path in (SUMMARY, LIST):
            self.assertEqual(self.get(path).status_code, 200)

    def test_no_write_methods(self):
        for path in (SUMMARY, LIST):
            self.assertEqual(self.client.post(path, {}, format="json").status_code, 405)
            self.assertEqual(self.client.delete(path).status_code, 405)


class LoginSummaryTest(LoginCase):
    def test_recent_successes_newest_first_with_masked_name(self):
        kim = person("synth-kim", Tier.ADMIN)
        kim.email = "synth.kim@corp.example"
        kim.save()
        make_jira_user("acc-kim", "김민수", email="Synth.Kim@corp.example")
        lee = person("synth.lee@corp.example", Tier.OPERATOR)
        lee.email = "synth.lee@corp.example"
        lee.save()
        make_ss_user("synth.lee@corp.example", "이서연")
        plain = person("synth-plain", Tier.OPERATOR)
        for minutes in range(7, 2, -1):
            event("synth-plain", minutes, user=plain, role="operator")
        event("synth.lee@corp.example", 2, user=lee, role="operator", method="google", ip=IP_B)
        event("synth-kim", 1, user=kim, role="admin", temp=True)
        results = self.results(SUMMARY)
        self.assertEqual(len(results["ok"]), 5)
        self.assertEqual(results["ok"][0], {
            "at": ms(NOW - timedelta(minutes=1)), "login_id": "synth-kim", "name": "김○수", "ip": IP_A,
            "role": "admin", "method": "password", "device": "Chrome, Windows", "temp_password": True,
        })
        self.assertEqual(
            [(row["login_id"], row["name"], row["method"]) for row in results["ok"][1:3]],
            [("synth.lee@corp.example", "이○연", "google"), ("synth-plain", None, "password")],
        )

    def test_fail_card_groups_ids_with_streak_and_masks_unknown(self):
        kim = person("synth-kim", Tier.OPERATOR)
        event("synth-kim", 50, ok=False, user=kim, reason="bad_password")
        event("synth-kim", 40, user=kim, role="operator")
        for minutes in (30, 20, 10):
            event("synth-kim", minutes, ok=False, user=kim, reason="bad_password")
        event("abcdef-ghost", 5, ok=False, reason="no_user")
        event("abcdef-ghost", 25, ok=False, reason="no_user")
        results = self.results(SUMMARY)
        self.assertEqual(results["fail"], [
            {"login_id": "ab***", "known": False, "streak": 2, "last_fail": ms(NOW - timedelta(minutes=5)),
             "last_ok": None},
            {"login_id": "synth-kim", "known": True, "streak": 3, "last_fail": ms(NOW - timedelta(minutes=10)),
             "last_ok": ms(NOW - timedelta(minutes=40))},
        ])
        self.assertNotIn("abcdef-ghost", str(results))

    def test_fail_card_keeps_five_latest_ids(self):
        for index in range(7):
            event(f"synth-{index}", 60 - index, ok=False, reason="no_user")
        results = self.results(SUMMARY)
        self.assertEqual([row["last_fail"] for row in results["fail"]], [
            ms(NOW - timedelta(minutes=60 - index)) for index in range(6, 1, -1)
        ])

    def test_today_counts_use_korean_day(self):
        event("synth-a", 0)
        event("synth-a", 60, ok=False, reason="bad_password")
        event("synth-a", 13 * 60, ok=False, reason="bad_password")
        results = self.results(SUMMARY)
        self.assertEqual(results["today"], {"ok": 1, "fail": 1})

    @override_settings(LOGIN_LOG_KEEP_DAYS=90)
    def test_keep_days_is_reported(self):
        self.assertEqual(self.results(SUMMARY)["keep_days"], 90)

    def test_empty(self):
        self.assertEqual(self.results(SUMMARY), {
            "ok": [], "fail": [], "today": {"ok": 0, "fail": 0}, "keep_days": 365,
        })


class LoginListTest(LoginCase):
    def setUp(self):
        super().setUp()
        self.kim = person("synth-kim", Tier.OPERATOR)
        for minutes in range(1, 26):
            event("synth-kim", minutes, user=self.kim, role="operator")
        event("synth-kim", 30, ok=False, user=self.kim, reason="locked")
        event("zz-ghost-typed", 31, ok=False, reason="no_user")
        event("synth-old", 3 * 24 * 60, ok=False, user=person("synth-old", Tier.OPERATOR), reason="bad_password")

    def test_pages_of_twenty_newest_first(self):
        first = self.results(LIST)
        self.assertEqual(len(first["rows"]), 20)
        self.assertEqual((first["page"], first["has_more"]), (1, True))
        self.assertEqual(first["rows"][0]["at"], ms(NOW - timedelta(minutes=1)))
        second = self.results(LIST + "?page=2")
        self.assertEqual((len(second["rows"]), second["has_more"]), (8, False))

    def test_row_fields_and_masked_unknown_id(self):
        rows = self.results(LIST + "?result=fail")["rows"]
        self.assertEqual([row["login_id"] for row in rows], ["synth-kim", "zz***", "synth-old"])
        self.assertEqual(set(rows[0]), {
            "at", "login_id", "known", "name", "ip", "role", "method", "device", "temp_password", "result",
            "fail_reason", "user_agent",
        })
        self.assertEqual((rows[0]["fail_reason"], rows[0]["known"], rows[0]["user_agent"]), ("locked", True, AGENT))
        self.assertEqual((rows[1]["known"], rows[1]["fail_reason"]), (False, "no_user"))

    def test_filter_by_login_id_keeps_only_that_id(self):
        rows = self.results(LIST + "?login_id=synth-old")["rows"]
        self.assertEqual([row["login_id"] for row in rows], ["synth-old"])

    def test_filter_by_period_in_korean_days(self):
        rows = self.results(LIST + "?from=2026-12-14&to=2026-12-14")["rows"]
        self.assertEqual([row["login_id"] for row in rows], ["synth-old"])

    def test_bad_filters_are_400(self):
        for query in ("?result=maybe", "?from=2026-13-01", "?from=2026-12-10&to=2026-12-01", "?page=0", "?page=x"):
            response = self.get(LIST + query)
            self.assertEqual((response.status_code, response.json()["code"]), (400, "VALIDATION_FAILED"), query)


class LoginCleanupTest(LoginCase):
    @override_settings(LOGIN_LOG_KEEP_DAYS=30)
    def test_daily_cleanup_removes_rows_past_keep_days(self):
        event("synth-a", 31 * 24 * 60)
        kept = event("synth-a", 29 * 24 * 60)
        cleanup.cleanup(NOW)
        self.assertEqual(list(LoginEvent.objects.values_list("id", flat=True)), [kept.id])


class TvLoginLineTest(LoginCase):
    def tv(self):
        response = self.get(TV)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()["results"]["login"]

    def test_latest_success_masked_and_failures_today(self):
        kim = person("synth-kim", Tier.ADMIN)
        kim.email = "synth.kim@corp.example"
        kim.save()
        make_jira_user("acc-kim", "김민수", email="synth.kim@corp.example")
        event("synth-kim", 5, user=kim, role="admin", ip=IP_B)
        event("synth-kim", 1, ok=False, user=kim, reason="bad_password")
        event("zz-ghost", 2, ok=False, reason="no_user")
        event("zz-ghost", 26 * 60, ok=False, reason="no_user")
        login = self.tv()
        self.assertEqual(login, {"last": {"at": ms(NOW - timedelta(minutes=5)), "name": "김○수", "role": "admin"},
                                 "fail_today": 2, "ok_today": 1})
        self.assertNotIn("synth-kim", str(login))
        self.assertNotIn(IP_B, str(login))

    def test_no_success_gives_null(self):
        self.assertEqual(self.tv(), {"last": None, "fail_today": 0, "ok_today": 0})

    def test_ok_today_counts_kst_today_successes_like_the_summary(self):
        event("synth-a", 5)
        event("synth-b", 11 * 60 + 59)
        event("synth-c", 12 * 60 + 1)
        event("synth-a", 1, ok=False, reason="bad_password")
        self.assertEqual(self.tv()["ok_today"], 2)
        self.assertEqual(self.results(SUMMARY)["today"]["ok"], 2)
