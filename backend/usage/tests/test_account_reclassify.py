from datetime import date, datetime, timedelta, timezone

from django.test import TestCase

from usage.models import AccountEvent, AccountState, JiraAudit, JiraUser
from usage.services import accounts
from usage.services.account_state import smartsheet_state
from usage.services.api_time import KST
from usage.tests.factories import make_account_days, make_jira_user, make_run, make_ss_user

TODAY = date(2026, 12, 18)
YESTERDAY = date(2026, 12, 17)
OLD_DAY = date(2026, 12, 10)
NOW = datetime(2026, 12, 18, 3, 0, tzinfo=KST)


def events():
    return {e.user_key: (e.kind, e.reason) for e in AccountEvent.objects.all()}


def ss_raw(email, **flags):
    return {"email": email, "status": "ACTIVE", "seatType": "MEMBER", **flags}


def ss_states(*rows, groups=None):
    return {raw["email"]: smartsheet_state(raw, (groups or {}).get(raw["email"], [])) for raw in rows}


class JiraClassifyTests(TestCase):
    def setUp(self):
        for key in "ABCD":
            make_jira_user(key, key)
        make_account_days("jira", [YESTERDAY], ["A", "B", "C"])

    def test_inactive_is_changed_and_new_key_is_added(self):
        JiraUser.objects.filter(account_id="B").update(active=False)
        accounts.write_day("jira", NOW)
        self.assertEqual(events(), {"B": ("changed", "inactive"), "D": ("added", None)})

    def test_key_listed_on_an_older_day_is_reactivated(self):
        make_account_days("jira", [OLD_DAY], ["D"])
        JiraUser.objects.filter(account_id="B").update(active=False)
        accounts.write_day("jira", NOW)
        self.assertEqual(events(), {"B": ("changed", "inactive"), "D": ("changed", "reactivated")})

    def test_missing_user_row_is_removed_deleted(self):
        JiraUser.objects.filter(account_id="B").delete()
        accounts.write_day("jira", NOW)
        self.assertEqual(events(), {"B": ("removed", "deleted"), "D": ("added", None)})

    def test_unassigned_is_changed(self):
        JiraUser.objects.filter(account_id="B").update(assignable=False)
        accounts.write_day("jira", NOW)
        self.assertEqual(events()["B"], ("changed", "unassigned"))

    def test_states_saved_for_people_outside_the_list_without_apps(self):
        make_jira_user("E", "E", assignable=False)
        make_jira_user("bot", "bot", account_type="app")
        accounts.write_day("jira", NOW)
        saved = dict(AccountState.objects.filter(tool="jira", day=TODAY).values_list("user_key", "state"))
        self.assertEqual(set(saved), {"A", "B", "C", "D", "E"})
        self.assertEqual(saved["E"], {"active": True, "assignable": False})
        accounts.write_day("jira", NOW)
        self.assertEqual(AccountState.objects.filter(tool="jira", day=TODAY).count(), 5)

    def test_assignable_false_to_true_outside_list_is_permission(self):
        make_jira_user("E", "E", active=False, assignable=False)
        AccountState.objects.create(day=YESTERDAY, tool="jira", user_key="E", state={"active": False, "assignable": False})
        JiraUser.objects.filter(account_id="E").update(assignable=True)
        accounts.write_day("jira", NOW)
        event = AccountEvent.objects.get(user_key="E")
        self.assertEqual(
            (event.kind, event.reason, event.source, event.actor_key, event.detail),
            ("changed", "permission", "snapshot", None, "assignable: false → true"),
        )

    def test_added_event_takes_user_created_time_from_audit(self):
        created = datetime(2026, 12, 17, 23, 0, tzinfo=timezone.utc)
        JiraAudit.objects.create(id=1, created=created, category="user management", summary="User created", object_id="D")
        accounts.write_day("jira", NOW)
        self.assertEqual(AccountEvent.objects.get(user_key="D").changed_at, created)


class SmartsheetPermissionTests(TestCase):
    def setUp(self):
        make_run("smartsheet", "full", "ok", datetime(2026, 12, 1, tzinfo=timezone.utc))
        make_ss_user("e@x.test", "e")
        make_ss_user("f@x.test", "f")
        make_account_days("smartsheet", [YESTERDAY], ["e@x.test", "f@x.test"])
        accounts.write_day(
            "smartsheet", NOW - timedelta(days=1), ss_plan_known=True,
            states=ss_states(ss_raw("e@x.test"), ss_raw("f@x.test"), groups={"f@x.test": [1]}),
        )
        AccountEvent.objects.all().delete()

    def test_admin_false_to_true_is_permission_snapshot(self):
        accounts.write_day(
            "smartsheet", NOW, ss_plan_known=True,
            states=ss_states(ss_raw("e@x.test", admin=True), ss_raw("f@x.test"), groups={"f@x.test": [1]}),
        )
        event = AccountEvent.objects.get()
        self.assertEqual(
            (event.user_key, event.kind, event.reason, event.source, event.detail),
            ("e@x.test", "changed", "permission", "snapshot", "admin: false → true"),
        )

    def test_group_changes_named_in_detail(self):
        accounts.write_day(
            "smartsheet", NOW, ss_plan_known=True,
            states=ss_states(ss_raw("e@x.test"), ss_raw("f@x.test"), groups={"f@x.test": [2]}),
            group_names={1: "운영", 2: "개발"},
        )
        self.assertEqual(AccountEvent.objects.get().detail, "그룹 추가 개발, 그룹 빠짐 운영")

    def test_missing_groups_on_one_side_is_not_a_change(self):
        states = {"e@x.test": smartsheet_state(ss_raw("e@x.test"), None), "f@x.test": smartsheet_state(ss_raw("f@x.test"), None)}
        accounts.write_day("smartsheet", NOW, ss_plan_known=True, states=states)
        self.assertEqual(AccountEvent.objects.count(), 0)

    def test_name_only_change_is_not_written(self):
        accounts.write_day(
            "smartsheet", NOW, ss_plan_known=True,
            states=ss_states(ss_raw("e@x.test", name="새 이름"), ss_raw("f@x.test"), groups={"f@x.test": [1]}),
        )
        self.assertEqual(AccountEvent.objects.count(), 0)

    def test_detail_cut_to_200(self):
        many = list(range(100, 160))
        accounts.write_day(
            "smartsheet", NOW, ss_plan_known=True,
            states=ss_states(ss_raw("e@x.test"), ss_raw("f@x.test"), groups={"f@x.test": many}),
        )
        detail = AccountEvent.objects.get().detail
        self.assertEqual(len(detail), 200)
        self.assertTrue(detail.endswith("…"))


class AuditPriorityTests(TestCase):
    def setUp(self):
        for key in "AB":
            make_jira_user(key, key)
        make_account_days("jira", [YESTERDAY], ["A", "B"])
        AccountState.objects.create(day=YESTERDAY, tool="jira", user_key="A", state={"active": True, "assignable": True})
        AccountState.objects.create(day=YESTERDAY, tool="jira", user_key="B", state={"active": True, "assignable": True})

    def audit_event(self, key):
        AccountEvent.objects.create(
            day=TODAY, tool="jira", user_key=key, kind="changed", prev_day=TODAY, reason="permission",
            source="audit", actor_key="G", detail="User added to group jira-admins",
            changed_at=datetime(2026, 12, 18, 1, 0, tzinfo=KST),
        )

    def test_rerun_keeps_audit_rows(self):
        self.audit_event("A")
        accounts.write_day("jira", NOW)
        accounts.write_day("jira", NOW)
        self.assertEqual(AccountEvent.objects.get(user_key="A").source, "audit")

    def test_lifecycle_event_replaces_audit_row_of_same_day(self):
        self.audit_event("B")
        JiraUser.objects.filter(account_id="B").update(active=False)
        accounts.write_day("jira", NOW)
        event = AccountEvent.objects.get(user_key="B")
        self.assertEqual((event.kind, event.reason, event.source), ("changed", "inactive", "snapshot"))
