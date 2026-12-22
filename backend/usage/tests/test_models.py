import datetime

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.test import RequestFactory, override_settings
from django.utils import timezone

from usage.models import (
    AccountDay, AccountEvent, Activity, CollectRun, JiraIssue, JiraProject, JiraUser, SsRow, SsSheet, SsUser,
    SsWorkspace,
)
from usage.roles import IsOperatorOrAbove
from usage.services.settings_view import bad_format_keys, collect_config, missing_keys
from usage.tests.base import PostgresTestCase
from users import tier as tier_svc
from users.models import UserProfile

EXPECTED_TABLES = {
    JiraUser: "jira_user",
    JiraProject: "jira_project",
    JiraIssue: "jira_issue",
    SsUser: "ss_user",
    SsSheet: "ss_sheet",
    SsWorkspace: "ss_workspace",
    SsRow: "ss_row",
    Activity: "activity",
    AccountDay: "account_day",
    AccountEvent: "account_event",
    CollectRun: "collect_run",
}

DAY = datetime.date(2026, 12, 17)
PREV = datetime.date(2026, 12, 16)


def make_user(name, tier):
    user = get_user_model().objects.create_user(username=name, password="x")
    UserProfile.objects.create(user=user)
    tier_svc.set_tier(user, tier)
    user.refresh_from_db()
    return user


class TableNameTests(PostgresTestCase):
    def test_table_names_match_erd(self):
        for model, name in EXPECTED_TABLES.items():
            self.assertEqual(model._meta.db_table, name)


class ConstraintTests(PostgresTestCase):
    def test_project_key_unique_among_live_rows(self):
        JiraProject.objects.create(id=1, key="ABC", name="a", is_deleted=True)
        JiraProject.objects.create(id=2, key="ABC", name="b")
        with self.assertRaises(IntegrityError), transaction.atomic():
            JiraProject.objects.create(id=3, key="ABC", name="c")

    def test_activity_unique_tool_user_item_day(self):
        Activity.objects.create(tool="jira", user_key="u1", unit_id=1, item_id=10, day=DAY)
        Activity.objects.create(tool="jira", user_key="u1", unit_id=1, item_id=10, day=DAY + datetime.timedelta(days=1))
        with self.assertRaises(IntegrityError), transaction.atomic():
            Activity.objects.create(tool="jira", user_key="u1", unit_id=2, item_id=10, day=DAY)

    def test_activity_rejects_unknown_tool(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Activity.objects.create(tool="bogus", user_key="u1", unit_id=1, item_id=10, day=DAY)

    def test_account_day_unique(self):
        AccountDay.objects.create(day=DAY, tool="jira", user_key="u1")
        AccountDay.objects.create(day=DAY, tool="smartsheet", user_key="u1")
        with self.assertRaises(IntegrityError), transaction.atomic():
            AccountDay.objects.create(day=DAY, tool="jira", user_key="u1")

    def test_account_day_rejects_unknown_tool(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            AccountDay.objects.create(day=DAY, tool="bogus", user_key="u1")

    def test_account_event_unique_day_tool_user(self):
        AccountEvent.objects.create(day=DAY, tool="jira", user_key="u1", kind="removed", prev_day=PREV, reason="deleted")
        with self.assertRaises(IntegrityError), transaction.atomic():
            AccountEvent.objects.create(day=DAY, tool="jira", user_key="u1", kind="added", prev_day=PREV)

    def test_account_event_rejects_unknown_kind(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            AccountEvent.objects.create(day=DAY, tool="jira", user_key="u1", kind="bogus", prev_day=PREV)

    def test_account_event_rejects_unknown_reason(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            AccountEvent.objects.create(
                day=DAY, tool="jira", user_key="u1", kind="removed", prev_day=PREV, reason="bogus",
            )

    def test_account_event_reason_may_be_null(self):
        event = AccountEvent.objects.create(day=DAY, tool="jira", user_key="u1", kind="added", prev_day=PREV)
        self.assertIsNone(AccountEvent.objects.get(id=event.id).reason)
        self.assertIsNone(event.changed_at)

    def test_account_event_choices(self):
        self.assertEqual(set(AccountEvent.Kind.values), {"removed", "added", "changed"})
        self.assertEqual(
            set(AccountEvent.Reason.values),
            {"deleted", "inactive", "reactivated", "unassigned", "declined", "seat_changed", "permission", "other"},
        )

    def test_sheet_workspace_set_null(self):
        workspace = SsWorkspace.objects.create(id=3, name="w")
        SsSheet.objects.create(id=5, name="s", workspace=workspace)
        self.assertFalse(workspace.is_deleted)
        workspace.delete()
        self.assertIsNone(SsSheet.objects.get(id=5).workspace_id)

    def test_ss_user_seat_changed_at_nullable(self):
        SsUser.objects.create(email="a@x.com", name="a")
        self.assertIsNone(SsUser.objects.get(email="a@x.com").seat_changed_at)

    def test_ss_row_long_text_cells(self):
        SsSheet.objects.create(id=5, name="s")
        long_text = "x" * 2000
        SsRow.objects.create(
            id=9, sheet_id=5, modified_at=timezone.now(),
            status=long_text, risk_title=long_text, risk_status=long_text, risk_assignee=long_text,
        )
        row = SsRow.objects.get(id=9)
        self.assertEqual(
            (row.status, row.risk_title, row.risk_status, row.risk_assignee), (long_text,) * 4,
        )

    def test_collect_run_rejects_unknown_kind(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            CollectRun.objects.create(kind="bogus", tool="jira", started_at=timezone.now(), status="running")

    def test_collect_run_fill_day_nullable_and_fill_kind_allowed(self):
        run = CollectRun.objects.create(kind="fill", tool="jira", started_at=timezone.now(), status="ok")
        self.assertIsNone(run.fill_day)

    def test_collect_run_choices(self):
        self.assertEqual(set(CollectRun.Kind.values), {"incremental", "full", "fill"})
        self.assertEqual(set(CollectRun.Status.values), {"running", "ok", "failed"})
        self.assertEqual(set(CollectRun.Tool.values), {"jira", "smartsheet"})

    def test_ss_row_assignees_default_and_json(self):
        SsSheet.objects.create(id=5, name="s")
        now = timezone.now()
        SsRow.objects.create(id=7, sheet_id=5, modified_at=now, assignees=[{"email": "a@x.com", "name": "가"}])
        self.assertEqual(SsRow.objects.get(id=7).assignees, [{"email": "a@x.com", "name": "가"}])
        SsRow.objects.create(id=8, sheet_id=5, modified_at=now)
        self.assertEqual(SsRow.objects.get(id=8).assignees, [])


class PermissionTests(PostgresTestCase):
    def check(self, user):
        request = RequestFactory().get("/")
        request.user = user
        return IsOperatorOrAbove().has_permission(request, None)

    def test_plain_user_denied(self):
        self.assertFalse(self.check(make_user("u", UserProfile.Tier.USER)))

    def test_operator_allowed(self):
        self.assertTrue(self.check(make_user("o", UserProfile.Tier.OPERATOR)))

    def test_anonymous_denied(self):
        from django.contrib.auth.models import AnonymousUser

        self.assertFalse(self.check(AnonymousUser()))


class SettingsViewTests(PostgresTestCase):
    @override_settings(JIRA_API_TOKEN="")
    def test_missing_jira_token(self):
        with override_settings(JIRA_BASE_URL="https://acme.atlassian.net", JIRA_EMAIL="a@x.com"):
            self.assertEqual(missing_keys("jira"), ["JIRA_API_TOKEN"])

    def test_unknown_tool_raises(self):
        with self.assertRaises(ValueError):
            missing_keys("nope")

    @override_settings(JIRA_BASE_URL="https://acme.atlassian.net", JIRA_SITE_LABEL="")
    def test_site_label_defaults_to_host_first_part(self):
        self.assertEqual(collect_config().jira_site_label, "acme")

    @override_settings(SMARTSHEET_WORKSPACES="1,x", COLLECT_DAILY_AT="3:00", COLLECT_INTERVAL_SEC="0")
    def test_bad_formats_become_none_and_are_listed_by_tool(self):
        config = collect_config()
        self.assertEqual((config.ss_workspaces, config.daily_at, config.interval_sec), (None, None, None))
        self.assertEqual(bad_format_keys("jira"), ["COLLECT_INTERVAL_SEC", "COLLECT_DAILY_AT"])
        self.assertEqual(
            bad_format_keys("smartsheet"), ["COLLECT_INTERVAL_SEC", "COLLECT_DAILY_AT", "SMARTSHEET_WORKSPACES"],
        )

    @override_settings(SMARTSHEET_WORKSPACES="1, 2,3", COLLECT_DAILY_AT="04:30", COLLECT_INTERVAL_SEC=20)
    def test_workspaces_and_daily_at_parsed(self):
        config = collect_config()
        self.assertEqual(config.ss_workspaces, (1, 2, 3))
        self.assertEqual(config.daily_at, datetime.time(4, 30))
        self.assertEqual(config.interval_sec, 20)
