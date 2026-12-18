from datetime import timedelta

from usage.models import CollectRun
from usage.services import cleanup
from usage.tests.base import PostgresTestCase
from usage.tests.factories import make_run
from usage.tests.fake_remote import NOW


class CleanupTests(PostgresTestCase):
    def test_old_fill_runs_kept(self):
        fill = make_run("jira", "fill", "ok", NOW - timedelta(days=60))
        self.assertEqual(cleanup.cleanup(NOW), 0)
        self.assertTrue(CollectRun.objects.filter(id=fill.id).exists())

    def test_old_incremental_ok_removed_failed_and_full_kept(self):
        eight_days_ago = NOW - timedelta(days=8)
        make_run("jira", "incremental", "ok", eight_days_ago)
        failed = make_run("jira", "incremental", "failed", eight_days_ago)
        full = make_run("smartsheet", "full", "ok", eight_days_ago)
        recent = make_run("smartsheet", "incremental", "ok", NOW - timedelta(days=6))
        self.assertEqual(cleanup.cleanup(NOW), 1)
        self.assertEqual(set(CollectRun.objects.values_list("id", flat=True)), {failed.id, full.id, recent.id})
