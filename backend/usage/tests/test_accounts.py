from datetime import date, datetime, timedelta, timezone

from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext

from usage.models import AccountDay, AccountEvent, JiraUser, SsUser
from usage.services import accounts
from usage.services.api_time import KST
from usage.services.full_smartsheet import USERS_FALLBACK
from usage.tests.factories import make_account_days, make_jira_user, make_run, make_ss_user

TODAY = date(2026, 12, 18)
YESTERDAY = date(2026, 12, 17)
NOW = datetime(2026, 12, 18, 3, 0, tzinfo=KST)
YESTERDAY_RUN = datetime(2026, 12, 17, 3, 0, tzinfo=KST)


def keys(tool, day):
    return set(AccountDay.objects.filter(tool=tool, day=day).values_list("user_key", flat=True))


def mark_plan_known():
    make_run("smartsheet", "full", "ok", datetime(2026, 12, 1, tzinfo=timezone.utc))


class JiraAccountTests(TestCase):
    def test_jira_account_conditions(self):
        make_jira_user("ok", "ok")
        make_jira_user("app", "app", account_type="app")
        make_jira_user("inactive", "inactive", active=False)
        make_jira_user("unassignable", "unassignable", assignable=False)
        make_jira_user("gone", "gone")
        JiraUser.objects.filter(account_id="gone").update(is_deleted=True)
        self.assertEqual(accounts.account_list("jira"), {"ok"})


class SmartsheetAccountTests(TestCase):
    def test_ss_account_conditions(self):
        mark_plan_known()
        make_ss_user("a@x.test", "a")
        make_ss_user("p@x.test", "p", seat_type="PROVISIONAL_MEMBER", status="PENDING")
        make_ss_user("d@x.test", "d", status="DEACTIVATED")
        make_ss_user("r@x.test", "r", status="DECLINED")
        make_ss_user("g@x.test", "g", seat_type="GUEST")
        make_ss_user("n@x.test", "n", seat_type=None, status=None)
        make_ss_user("x@x.test", "x")
        SsUser.objects.filter(email="x@x.test").update(is_deleted=True)
        self.assertEqual(accounts.account_list("smartsheet"), {"a@x.test", "p@x.test"})

    def test_ss_fallback_when_plan_never_known(self):
        run = make_run("smartsheet", "full", "ok", datetime(2026, 12, 1, tzinfo=timezone.utc))
        run.error = USERS_FALLBACK
        run.save()
        make_run("smartsheet", "full", "failed", datetime(2026, 12, 2, tzinfo=timezone.utc))
        make_ss_user("a@x.test", "a")
        make_ss_user("g@x.test", "g", seat_type="GUEST", status="DECLINED")
        make_ss_user("n@x.test", "n", seat_type=None, status=None)
        SsUser.objects.create(email="x@x.test", name="x", is_deleted=True)
        self.assertFalse(accounts.plan_users_known())
        self.assertEqual(accounts.account_list("smartsheet"), {"a@x.test", "g@x.test", "n@x.test"})

    def test_ss_plan_known_argument_overrides(self):
        make_ss_user("a@x.test", "a")
        make_ss_user("n@x.test", "n", seat_type=None, status=None)
        self.assertEqual(accounts.account_list("smartsheet", ss_plan_known=True), {"a@x.test"})
        self.assertEqual(accounts.account_list("smartsheet", ss_plan_known=False), {"a@x.test", "n@x.test"})
        self.assertFalse(accounts.plan_users_known())
        mark_plan_known()
        self.assertTrue(accounts.plan_users_known())


class ListOnTests(TestCase):
    def test_list_on_today_uses_live(self):
        make_jira_user("live", "live")
        make_account_days("jira", [TODAY], ["old"])
        self.assertEqual(accounts.list_on("jira", TODAY, TODAY), (TODAY, frozenset({"live"})))

    def test_list_on_past_uses_latest_saved(self):
        make_account_days("jira", [date(2026, 12, 9)], ["a"])
        make_account_days("jira", [date(2026, 12, 8)], ["b"])
        make_account_days("jira", [date(2026, 12, 11)], ["c"])
        make_account_days("smartsheet", [date(2026, 12, 10)], ["z"])
        self.assertEqual(accounts.list_on("jira", date(2026, 12, 10), TODAY), (date(2026, 12, 9), frozenset({"a"})))

    def test_list_on_none_before_first_save(self):
        make_account_days("jira", [date(2026, 12, 9)], ["a"])
        self.assertIsNone(accounts.list_on("jira", date(2026, 12, 8), TODAY))


class HistoryFromTests(TestCase):
    def test_history_from(self):
        make_run("jira", "full", "ok", datetime(2026, 12, 5, tzinfo=timezone.utc))
        make_run("jira", "full", "ok", datetime(2026, 11, 30, 16, 0, tzinfo=timezone.utc))
        make_run("jira", "full", "failed", datetime(2026, 11, 1, tzinfo=timezone.utc))
        make_run("jira", "incremental", "ok", datetime(2026, 11, 2, tzinfo=timezone.utc))
        make_run("smartsheet", "full", "ok", datetime(2026, 10, 2, tzinfo=timezone.utc))
        self.assertEqual(accounts.history_from("jira"), date(2026, 11, 1))

    def test_history_from_none_without_run(self):
        self.assertIsNone(accounts.history_from("jira"))

    def test_history_from_none_with_failed_only(self):
        make_run("jira", "full", "failed", datetime(2026, 11, 1, tzinfo=timezone.utc))
        self.assertIsNone(accounts.history_from("jira"))


class WriteDayTests(TestCase):
    def test_write_day_events(self):
        for key in "ABCD":
            make_jira_user(key, key)
        make_account_days("jira", [YESTERDAY], ["A", "B", "C"])
        JiraUser.objects.filter(account_id="B").update(active=False)
        accounts.write_day("jira", NOW)
        self.assertEqual(keys("jira", TODAY), {"A", "C", "D"})
        events = {(e.user_key, e.kind, e.reason, e.prev_day, e.day) for e in AccountEvent.objects.all()}
        self.assertEqual(events, {
            ("B", "changed", "inactive", YESTERDAY, TODAY),
            ("D", "added", None, YESTERDAY, TODAY),
        })
        accounts.write_day("jira", NOW)
        self.assertEqual(AccountEvent.objects.count(), 2)
        self.assertEqual(AccountDay.objects.filter(tool="jira", day=TODAY).count(), 3)

    def test_write_day_prev_day_is_latest_earlier_save(self):
        make_jira_user("A", "A")
        make_account_days("jira", [TODAY - timedelta(days=3)], ["A", "B"])
        make_account_days("jira", [TODAY + timedelta(days=1)], ["A", "B", "C"])
        accounts.write_day("jira", NOW)
        event = AccountEvent.objects.get()
        self.assertEqual((event.user_key, event.kind, event.prev_day), ("B", "removed", TODAY - timedelta(days=3)))

    def test_write_day_first_save_has_no_events(self):
        make_jira_user("A", "A")
        accounts.write_day("jira", NOW)
        self.assertEqual(AccountEvent.objects.count(), 0)
        self.assertEqual(keys("jira", TODAY), {"A"})

    def test_write_day_other_tool_untouched(self):
        make_jira_user("A", "A")
        make_account_days("smartsheet", [TODAY], ["z@x.test"])
        accounts.write_day("jira", NOW)
        self.assertEqual(keys("smartsheet", TODAY), {"z@x.test"})

    def test_write_day_smartsheet_seat_changed(self):
        mark_plan_known()
        changed = datetime(2026, 12, 17, 5, 0, tzinfo=timezone.utc)
        make_ss_user("a@x.test", "a")
        make_ss_user("g@x.test", "g", seat_type="GUEST", seat_changed_at=changed)
        make_account_days("smartsheet", [YESTERDAY], ["a@x.test", "g@x.test"])
        accounts.write_day("smartsheet", NOW)
        event = AccountEvent.objects.get()
        self.assertEqual(
            (event.user_key, event.kind, event.reason, event.changed_at), ("g@x.test", "changed", "seat_changed", changed),
        )

    def test_write_day_query_count_independent_of_people(self):
        def count(size):
            AccountDay.objects.all().delete()
            AccountEvent.objects.all().delete()
            JiraUser.objects.all().delete()
            for i in range(size):
                make_jira_user(f"u{i}", "u", active=i % 2 == 0)
            make_account_days("jira", [YESTERDAY], [f"u{i}" for i in range(size)])
            with CaptureQueriesContext(connection) as context:
                accounts.write_day("jira", NOW)
            return len(context)

        self.assertEqual(count(4), count(20))


class RemovedReasonTests(TestCase):
    def test_removed_reasons_jira(self):
        self.assertEqual(accounts.removed_reason("jira", "none"), ("deleted", None))
        make_jira_user("d", "d", active=False, assignable=False)
        JiraUser.objects.filter(account_id="d").update(is_deleted=True)
        make_jira_user("i", "i", active=False, assignable=False)
        make_jira_user("u", "u", assignable=False)
        make_jira_user("o", "o", account_type="app")
        self.assertEqual(accounts.removed_reason("jira", "d")[0], "deleted")
        self.assertEqual(accounts.removed_reason("jira", "i")[0], "inactive")
        self.assertEqual(accounts.removed_reason("jira", "u")[0], "unassigned")
        self.assertEqual(accounts.removed_reason("jira", "o"), ("other", None))

    def test_removed_reasons_smartsheet(self):
        changed = datetime(2026, 12, 17, 5, 0, tzinfo=timezone.utc)
        make_ss_user("del@x.test", "d")
        SsUser.objects.filter(email="del@x.test").update(is_deleted=True)
        make_ss_user("nul@x.test", "n", seat_type=None, status=None)
        make_ss_user("dea@x.test", "d", status="DEACTIVATED")
        make_ss_user("dec@x.test", "d", status="DECLINED")
        make_ss_user("gue@x.test", "g", seat_type="GUEST", seat_changed_at=changed)
        make_ss_user("oth@x.test", "o")
        self.assertEqual(accounts.removed_reason("smartsheet", "del@x.test"), ("deleted", None))
        self.assertEqual(accounts.removed_reason("smartsheet", "nul@x.test"), ("deleted", None))
        self.assertEqual(accounts.removed_reason("smartsheet", "missing@x.test"), ("deleted", None))
        self.assertEqual(accounts.removed_reason("smartsheet", "dea@x.test"), ("inactive", None))
        self.assertEqual(accounts.removed_reason("smartsheet", "dec@x.test"), ("declined", None))
        self.assertEqual(accounts.removed_reason("smartsheet", "gue@x.test"), ("seat_changed", changed))
        self.assertEqual(accounts.removed_reason("smartsheet", "oth@x.test"), ("other", None))


class ChangedKindTests(TestCase):
    def test_smartsheet_seat_changed_in_window_is_changed(self):
        mark_plan_known()
        changed = datetime(2026, 12, 17, 16, 0, tzinfo=timezone.utc)
        make_ss_user("a@x.test", "a", seat_type="PROVISIONAL_MEMBER", seat_changed_at=changed)
        make_ss_user("b@x.test", "b")
        make_account_days("smartsheet", [YESTERDAY], ["a@x.test", "b@x.test"])
        accounts.write_day("smartsheet", NOW)
        event = AccountEvent.objects.get()
        self.assertEqual(
            (event.user_key, event.kind, event.reason, event.prev_day, event.changed_at),
            ("a@x.test", "changed", "seat_changed", YESTERDAY, changed),
        )

    def test_smartsheet_seat_changed_on_or_before_prev_day_is_not_changed(self):
        mark_plan_known()
        make_ss_user("a@x.test", "a", seat_changed_at=datetime(2026, 12, 17, 14, 59, tzinfo=timezone.utc))
        make_ss_user("b@x.test", "b", seat_changed_at=datetime(2026, 12, 10, 1, 0, tzinfo=timezone.utc))
        make_account_days("smartsheet", [YESTERDAY], ["a@x.test", "b@x.test"])
        accounts.write_day("smartsheet", NOW)
        self.assertEqual(AccountEvent.objects.count(), 0)

    def test_smartsheet_seat_changed_after_today_is_not_changed(self):
        mark_plan_known()
        make_ss_user("a@x.test", "a", seat_changed_at=datetime(2026, 12, 18, 15, 0, tzinfo=timezone.utc))
        make_account_days("smartsheet", [YESTERDAY], ["a@x.test"])
        accounts.write_day("smartsheet", NOW)
        self.assertEqual(AccountEvent.objects.count(), 0)

    def test_jira_never_changed(self):
        make_jira_user("A", "A")
        make_account_days("jira", [YESTERDAY], ["A"])
        accounts.write_day("jira", NOW)
        self.assertEqual(AccountEvent.objects.count(), 0)

    def test_added_or_removed_person_is_not_also_changed(self):
        mark_plan_known()
        changed = datetime(2026, 12, 18, 1, 0, tzinfo=timezone.utc)
        make_ss_user("new@x.test", "n", seat_changed_at=changed)
        make_ss_user("gone@x.test", "g", seat_type="GUEST", seat_changed_at=changed)
        make_account_days("smartsheet", [YESTERDAY], ["gone@x.test"])
        accounts.write_day("smartsheet", NOW)
        kinds = sorted(AccountEvent.objects.values_list("user_key", "kind"))
        self.assertEqual(kinds, [("gone@x.test", "changed"), ("new@x.test", "added")])

    def test_board_criterion_one_of_each_kind(self):
        mark_plan_known()
        changed = datetime(2026, 12, 18, 1, 0, tzinfo=timezone.utc)
        make_ss_user("stay@x.test", "s", seat_type="PROVISIONAL_MEMBER", seat_changed_at=changed)
        make_ss_user("new@x.test", "n")
        make_ss_user("gone@x.test", "g")
        SsUser.objects.filter(email="gone@x.test").update(is_deleted=True)
        make_account_days("smartsheet", [YESTERDAY], ["stay@x.test", "gone@x.test"])
        accounts.write_day("smartsheet", NOW)
        counts = {kind: AccountEvent.objects.filter(kind=kind).count() for kind in ("added", "changed", "removed")}
        self.assertEqual(counts, {"added": 1, "changed": 1, "removed": 1})

    def test_rerun_same_day_keeps_one_changed(self):
        mark_plan_known()
        make_ss_user("a@x.test", "a", seat_changed_at=datetime(2026, 12, 18, 1, 0, tzinfo=timezone.utc))
        make_account_days("smartsheet", [YESTERDAY], ["a@x.test"])
        accounts.write_day("smartsheet", NOW)
        accounts.write_day("smartsheet", NOW)
        self.assertEqual(AccountEvent.objects.filter(kind="changed").count(), 1)

    def test_change_after_previous_run_on_its_day_is_changed_today(self):
        make_run("smartsheet", "full", "ok", YESTERDAY_RUN)
        changed = datetime(2026, 12, 17, 15, 0, tzinfo=KST)
        make_ss_user("a@x.test", "a", seat_type="PROVISIONAL_MEMBER", seat_changed_at=changed)
        make_account_days("smartsheet", [YESTERDAY], ["a@x.test"])
        accounts.write_day("smartsheet", NOW)
        event = AccountEvent.objects.get()
        self.assertEqual((event.user_key, event.kind, event.changed_at), ("a@x.test", "changed", changed))

    def test_change_before_previous_run_start_is_not_changed(self):
        make_run("smartsheet", "full", "ok", YESTERDAY_RUN)
        make_ss_user("a@x.test", "a", seat_changed_at=datetime(2026, 12, 17, 2, 59, tzinfo=KST))
        make_account_days("smartsheet", [YESTERDAY], ["a@x.test"])
        accounts.write_day("smartsheet", NOW)
        self.assertEqual(AccountEvent.objects.count(), 0)

    def test_change_after_current_run_start_is_not_changed(self):
        make_run("smartsheet", "full", "ok", YESTERDAY_RUN)
        make_ss_user("a@x.test", "a", seat_changed_at=datetime(2026, 12, 18, 3, 1, tzinfo=KST))
        make_account_days("smartsheet", [YESTERDAY], ["a@x.test"])
        accounts.write_day("smartsheet", NOW)
        self.assertEqual(AccountEvent.objects.count(), 0)

    def test_window_starts_at_latest_listing_run_of_previous_day(self):
        make_run("smartsheet", "full", "ok", YESTERDAY_RUN)
        make_run("smartsheet", "full", "ok", datetime(2026, 12, 17, 20, 0, tzinfo=KST))
        fallback = make_run("smartsheet", "full", "ok", datetime(2026, 12, 17, 22, 0, tzinfo=KST))
        fallback.error = USERS_FALLBACK
        fallback.save()
        make_run("smartsheet", "full", "failed", datetime(2026, 12, 17, 23, 0, tzinfo=KST))
        make_ss_user("a@x.test", "a", seat_changed_at=datetime(2026, 12, 17, 19, 0, tzinfo=KST))
        make_ss_user("b@x.test", "b", seat_changed_at=datetime(2026, 12, 17, 21, 0, tzinfo=KST))
        make_account_days("smartsheet", [YESTERDAY], ["a@x.test", "b@x.test"])
        accounts.write_day("smartsheet", NOW)
        self.assertEqual(list(AccountEvent.objects.values_list("user_key", flat=True)), ["b@x.test"])
