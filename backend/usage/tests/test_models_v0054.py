import datetime

from django.db import IntegrityError, transaction
from django.utils import timezone

from usage.models import AccountEvent, AccountState, JiraAudit
from usage.tests.base import PostgresTestCase

DAY = datetime.date(2026, 12, 22)
PREV = datetime.date(2026, 12, 21)


class TableTests(PostgresTestCase):
    def test_new_tables_match_erd(self):
        self.assertEqual(AccountState._meta.db_table, "account_state")
        self.assertEqual(JiraAudit._meta.db_table, "jira_audit")


class AccountStateTests(PostgresTestCase):
    def test_unique_day_tool_user(self):
        AccountState.objects.create(day=DAY, tool="jira", user_key="u1", state={"active": True, "assignable": True})
        AccountState.objects.create(day=DAY, tool="smartsheet", user_key="u1", state={})
        with self.assertRaises(IntegrityError), transaction.atomic():
            AccountState.objects.create(day=DAY, tool="jira", user_key="u1", state={})

    def test_rejects_unknown_tool(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            AccountState.objects.create(day=DAY, tool="bogus", user_key="u1", state={})

    def test_state_json_round_trip(self):
        state = {"status": "ACTIVE", "seat_type": "MEMBER", "admin": False, "groups": [3, 1]}
        AccountState.objects.create(day=DAY, tool="smartsheet", user_key="a@x.test", state=state)
        self.assertEqual(AccountState.objects.get().state, state)


class JiraAuditTests(PostgresTestCase):
    def test_raw_columns_and_nullable(self):
        JiraAudit.objects.create(id=10, created=timezone.now(), category="user management", summary="User created")
        row = JiraAudit.objects.get(id=10)
        self.assertEqual(
            (row.author_key, row.remote_address, row.object_type, row.object_name, row.object_id, row.items, row.changed),
            (None,) * 7,
        )

    def test_id_is_primary_key(self):
        JiraAudit.objects.create(id=10, created=timezone.now(), category="c", summary="s")
        with self.assertRaises(IntegrityError), transaction.atomic():
            JiraAudit.objects.create(id=10, created=timezone.now(), category="c", summary="s")


class AccountEventV0054Tests(PostgresTestCase):
    def event(self, **over):
        values = {"day": DAY, "tool": "jira", "user_key": "u1", "kind": "changed", "prev_day": PREV}
        return AccountEvent.objects.create(**{**values, **over})

    def test_choices(self):
        self.assertEqual(set(AccountEvent.Source.values), {"snapshot", "audit"})
        self.assertEqual(
            set(AccountEvent.Reason.values),
            {"deleted", "inactive", "reactivated", "unassigned", "declined", "seat_changed", "permission", "other"},
        )

    def test_new_reasons_accepted_and_source_defaults_to_snapshot(self):
        self.event(reason="reactivated")
        self.event(user_key="u2", reason="permission", source="audit", actor_key="acc-g", detail="User added to group")
        rows = {e.user_key: (e.reason, e.source, e.actor_key, e.detail) for e in AccountEvent.objects.all()}
        self.assertEqual(rows["u1"], ("reactivated", "snapshot", None, None))
        self.assertEqual(rows["u2"], ("permission", "audit", "acc-g", "User added to group"))

    def test_rejects_unknown_source(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            self.event(source="bogus")

    def test_rejects_unknown_reason(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            self.event(reason="bogus")

    def test_detail_limit_200(self):
        self.assertEqual(AccountEvent._meta.get_field("detail").max_length, 200)
