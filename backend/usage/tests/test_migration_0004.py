from datetime import date

from django.db import IntegrityError, connection, transaction
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase

BEFORE = [("usage", "0003_collect_request")]
AFTER = [("usage", "0004_account_event_changed")]


def migrate_to(target):
    executor = MigrationExecutor(connection)
    executor.loader.build_graph()
    executor.migrate(target)
    return executor.loader.project_state(target).apps


def migrate_to_latest():
    executor = MigrationExecutor(connection)
    executor.loader.build_graph()
    executor.migrate(executor.loader.graph.leaf_nodes())


def insert_event(apps, user_key, kind):
    AccountEvent = apps.get_model("usage", "AccountEvent")
    AccountEvent.objects.create(
        day=date(2026, 12, 18), tool="smartsheet", user_key=user_key, kind=kind, prev_day=date(2026, 12, 17),
    )


class Migration0004Tests(TransactionTestCase):
    def tearDown(self):
        migrate_to_latest()

    def test_backward_deletes_changed_and_restores_check(self):
        apps = migrate_to(AFTER)
        insert_event(apps, "a@x.test", "changed")
        insert_event(apps, "b@x.test", "added")
        with self.assertLogs("usage.migrations.0004_account_event_changed", level="WARNING") as logs:
            apps = migrate_to(BEFORE)
        self.assertIn("1", logs.output[0])
        AccountEvent = apps.get_model("usage", "AccountEvent")
        self.assertEqual(list(AccountEvent.objects.values_list("user_key", flat=True)), ["b@x.test"])
        with self.assertRaises(IntegrityError), transaction.atomic():
            insert_event(apps, "c@x.test", "changed")

    def test_forward_allows_changed(self):
        apps = migrate_to(BEFORE)
        with self.assertRaises(IntegrityError), transaction.atomic():
            insert_event(apps, "c@x.test", "changed")
        apps = migrate_to(AFTER)
        insert_event(apps, "c@x.test", "changed")
        self.assertEqual(apps.get_model("usage", "AccountEvent").objects.filter(kind="changed").count(), 1)
