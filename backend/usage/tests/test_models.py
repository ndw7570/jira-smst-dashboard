import datetime

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.test import RequestFactory, override_settings
from django.utils import timezone

from usage.models import CollectRun, DailyUsage, JiraIssue, JiraProject, JiraUser, SsRow, SsSheet, SsUser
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
    SsRow: "ss_row",
    DailyUsage: "daily_usage",
    CollectRun: "collect_run",
}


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

    def test_daily_usage_unique_day_tool_user(self):
        day = datetime.date(2026, 12, 17)
        DailyUsage.objects.create(day=day, tool="jira", user_key="u1", status="active")
        with self.assertRaises(IntegrityError), transaction.atomic():
            DailyUsage.objects.create(day=day, tool="jira", user_key="u1", status="unused")

    def test_daily_usage_rejects_unknown_status(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            DailyUsage.objects.create(day=datetime.date(2026, 12, 17), tool="jira", user_key="u1", status="bogus")

    def test_collect_run_rejects_unknown_kind(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            CollectRun.objects.create(kind="bogus", tool="jira", started_at=timezone.now(), status="running")

    def test_collect_run_choices(self):
        self.assertEqual(set(CollectRun.Kind.values), {"incremental", "full"})
        self.assertEqual(set(CollectRun.Status.values), {"running", "ok", "failed"})
        self.assertEqual(set(CollectRun.Tool.values), {"jira", "smartsheet"})

    def test_editor_account_ids_round_trip(self):
        JiraProject.objects.create(id=1, key="ABC", name="a")
        now = timezone.now()
        JiraIssue.objects.create(
            id=10, project_id=1, updated_at=now, created_at=now, status_category="new",
            editor_account_ids_7d=["a", "b"],
        )
        issue = JiraIssue.objects.get(id=10)
        self.assertEqual(issue.editor_account_ids_7d, ["a", "b"])
        self.assertEqual(issue.editor_account_ids_30d, [])
        self.assertFalse(issue.is_deleted)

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
