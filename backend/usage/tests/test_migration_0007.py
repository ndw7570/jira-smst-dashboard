from datetime import date

from django.db import connection
from django.test import TransactionTestCase
from django.utils import timezone

from usage.tests.test_migration_0004 import migrate_to, migrate_to_latest

BEFORE_SCHEMA = [("usage", "0005_project_info_jira_risk")]
BEFORE = [("usage", "0006_account_state_jira_audit")]
AFTER = [("usage", "0007_account_event_reclassify")]
DAY = date(2026, 12, 18)
PREV = date(2026, 12, 17)
LOGGER = "usage.migrations.0007_account_event_reclassify"


def add_event(apps, user_key, kind, reason=None, tool="jira", **extra):
    apps.get_model("usage", "AccountEvent").objects.create(
        day=DAY, tool=tool, user_key=user_key, kind=kind, prev_day=PREV, reason=reason, **extra,
    )


def add_listed(apps, user_key, tool="jira"):
    apps.get_model("usage", "AccountDay").objects.create(day=DAY, tool=tool, user_key=user_key)


def rows(apps):
    return {
        event.user_key: (event.kind, event.reason)
        for event in apps.get_model("usage", "AccountEvent").objects.all()
    }


def seed_old_rows(apps):
    add_event(apps, "inactive", "removed", "inactive")
    add_event(apps, "unassigned", "removed", "unassigned")
    add_event(apps, "other", "removed", "other")
    add_event(apps, "deleted", "removed", "deleted")
    add_event(apps, "declined@x.test", "removed", "declined", tool="smartsheet")
    add_event(apps, "guest@x.test", "removed", "seat_changed", tool="smartsheet")
    add_event(apps, "kept@x.test", "changed", tool="smartsheet")
    add_listed(apps, "kept@x.test", tool="smartsheet")
    add_event(apps, "new", "added")


OLD_ROWS = {
    "inactive": ("removed", "inactive"),
    "unassigned": ("removed", "unassigned"),
    "other": ("removed", "other"),
    "deleted": ("removed", "deleted"),
    "declined@x.test": ("removed", "declined"),
    "guest@x.test": ("removed", "seat_changed"),
    "kept@x.test": ("changed", None),
    "new": ("added", None),
}
NEW_ROWS = {
    "inactive": ("changed", "inactive"),
    "unassigned": ("changed", "unassigned"),
    "other": ("changed", "other"),
    "deleted": ("removed", "deleted"),
    "declined@x.test": ("changed", "declined"),
    "guest@x.test": ("changed", "seat_changed"),
    "kept@x.test": ("changed", "seat_changed"),
    "new": ("added", None),
}


class Migration0007Tests(TransactionTestCase):
    def tearDown(self):
        migrate_to_latest()

    def test_forward_moves_non_deleted_removals_to_changed_and_reports_counts(self):
        apps = migrate_to(BEFORE)
        seed_old_rows(apps)
        self.assertEqual(rows(apps), OLD_ROWS)
        with self.assertLogs(LOGGER, level="WARNING") as logs:
            apps = migrate_to(AFTER)
        self.assertEqual(rows(apps), NEW_ROWS)
        text = " ".join(logs.output)
        self.assertIn("removed → changed 5줄", text)
        self.assertIn("사유 없음 → seat_changed 1줄", text)
        sources = set(apps.get_model("usage", "AccountEvent").objects.values_list("source", flat=True))
        self.assertEqual(sources, {"snapshot"})

    def test_round_trip_restores_old_rows(self):
        apps = migrate_to(BEFORE)
        seed_old_rows(apps)
        migrate_to(AFTER)
        with self.assertLogs(LOGGER, level="WARNING"):
            apps = migrate_to(BEFORE)
        self.assertEqual(rows(apps), OLD_ROWS)

    def test_backward_restores_old_kinds_and_reports_dropped_rows(self):
        apps = migrate_to(AFTER)
        add_event(apps, "inactive", "changed", "inactive")
        add_event(apps, "deleted", "removed", "deleted")
        add_event(apps, "guest@x.test", "changed", "seat_changed", tool="smartsheet")
        add_event(apps, "kept@x.test", "changed", "seat_changed", tool="smartsheet")
        add_listed(apps, "kept@x.test", tool="smartsheet")
        add_event(apps, "back", "changed", "reactivated")
        add_event(apps, "perm", "changed", "permission", detail="admin: false → true")
        add_event(apps, "audit", "changed", "permission", source="audit", actor_key="acc-g")
        add_event(apps, "new", "added")
        with self.assertLogs(LOGGER, level="WARNING") as logs:
            apps = migrate_to(BEFORE)
        text = " ".join(logs.output)
        self.assertIn("permission 2줄(그중 audit 1줄)", text)
        self.assertIn("reactivated → added 1줄", text)
        self.assertIn("changed → removed 2줄", text)
        self.assertEqual(rows(apps), {
            "inactive": ("removed", "inactive"),
            "deleted": ("removed", "deleted"),
            "guest@x.test": ("removed", "seat_changed"),
            "kept@x.test": ("changed", None),
            "back": ("added", None),
            "new": ("added", None),
        })

    def test_schema_backward_reports_new_table_rows_and_drops_them(self):
        apps = migrate_to(AFTER)
        apps.get_model("usage", "AccountState").objects.create(day=DAY, tool="jira", user_key="u", state={})
        apps.get_model("usage", "JiraAudit").objects.create(id=1, created=timezone.now(), category="c", summary="s")
        with self.assertLogs("usage.migrations.0006_account_state_jira_audit", level="WARNING") as logs:
            migrate_to(BEFORE_SCHEMA)
        text = " ".join(logs.output)
        self.assertIn("account_state 1줄", text)
        self.assertIn("jira_audit 1줄", text)
        with connection.cursor() as cursor:
            cursor.execute("SELECT to_regclass('account_state'), to_regclass('jira_audit')")
            self.assertEqual(cursor.fetchone(), (None, None))
