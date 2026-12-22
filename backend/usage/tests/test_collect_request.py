from datetime import timedelta
from unittest import mock

from django.conf import settings
from django.db import OperationalError, connection, transaction
from django.test import override_settings
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from usage.models import CollectRequest, CollectRun
from usage.services import cleanup, collect_request, fill_jira, runner
from usage.tests.base import PostgresTestCase
from usage.tests.factories import make_run
from usage.tests.fake_remote import NOW, FakeRemote, collect_settings, seed_runs, without_fill
from usage.tests.test_api import Tier, person
from usage.tests.test_fill_jira import CYCLE, jira_full_ok, run_cycle, two_people_remote
from usage.tests.test_runner import other_connection

FULL_REQUEST = "/api/usage/collect/full/"
NOW_MS = int(NOW.timestamp() * 1000)


def bearer(user):
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(user)}")
    return client


def make_request(tool, requested_at, run=None):
    return CollectRequest.objects.create(tool=tool, requested_at=requested_at, run=run)


class RequestApiCase(PostgresTestCase):
    def setUp(self):
        self.admin = person("sys", Tier.SYSTEM_ADMIN)
        self.client = bearer(self.admin)

    def post(self, body, now=NOW, client=None):
        with mock.patch("django.utils.timezone.now", return_value=now):
            return (client or self.client).post(FULL_REQUEST, body, format="json")

    def assert_wait(self, response, message, seconds):
        self.assertEqual(response.status_code, 429, response.content)
        body = response.json()
        self.assertEqual((body["code"], body["code_no"], body["message"]), ("COLLECT_WAIT", 42902, message))
        self.assertEqual(response["Retry-After"], str(seconds))


class RequestPermissionTests(RequestApiCase):
    def test_anonymous_401(self):
        self.assertEqual(self.post({"tool": "jira"}, client=APIClient()).status_code, 401)

    def test_admin_and_operator_403(self):
        for name, tier in (("boss", Tier.ADMIN), ("operator", Tier.OPERATOR), ("plain", Tier.USER)):
            with self.subTest(tier=tier):
                response = self.post({"tool": "jira"}, client=bearer(person(name, tier)))
                self.assertEqual(response.status_code, 403, response.content)
        self.assertFalse(CollectRequest.objects.exists())

    def test_get_405(self):
        response = self.client.get(FULL_REQUEST)
        self.assertEqual(response.status_code, 405)
        self.assertEqual(response.json()["code"], "METHOD_NOT_ALLOWED")
        self.assertFalse(CollectRequest.objects.exists())


class FrameExceptionTests(RequestApiCase):
    def test_only_the_full_collect_path_is_writable_for_a_system_admin(self):
        self.assertEqual(settings.SYSTEM_ADMIN_WRITABLE_PATHS, [FULL_REQUEST])
        self.assertEqual(self.post({"tool": "jira"}).status_code, 202)
        for path in ("/api/usage/collect/", "/api/usage/collect/full/1/", "/api/usage/settings/"):
            for call in (self.client.post, self.client.patch, self.client.put, self.client.delete):
                with self.subTest(path=path, method=call.__name__):
                    response = call(path, {}, format="json")
                    self.assertEqual(response.status_code, 403, response.content)
                    self.assertEqual(response.json()["code"], "SYSTEM_ADMIN_READONLY")


class RequestAcceptTests(RequestApiCase):
    def test_system_admin_202_inserts_row(self):
        response = self.post({"tool": "jira"})
        self.assertEqual(response.status_code, 202, response.content)
        self.assertEqual(response.json()["results"], {"tool": "jira", "requested_at": NOW_MS})
        row = CollectRequest.objects.get()
        self.assertEqual((row.tool, row.requested_at, row.requested_by_id, row.run_id), ("jira", NOW, self.admin.id, None))

    def test_bad_tool_400(self):
        for body in ({}, {"tool": "confluence"}, {"tool": ""}, {"tool": None}):
            with self.subTest(body=body):
                response = self.post(body)
                self.assertEqual(response.status_code, 400, response.content)
                self.assertEqual(response.json()["code"], "COLLECT_TOOL_INVALID")
                self.assertEqual(response.json()["code_no"], 40006)
        self.assertFalse(CollectRequest.objects.exists())

    @override_settings(JIRA_API_TOKEN="", JIRA_BASE_URL="")
    def test_accepted_with_empty_settings(self):
        self.assertEqual(self.post({"tool": "jira"}).status_code, 202)

    def test_other_tool_not_blocked(self):
        make_request("jira", NOW - timedelta(seconds=5))
        self.assertEqual(self.post({"tool": "smartsheet"}).status_code, 202)


class RequestWaitTests(RequestApiCase):
    def test_pending_request_429(self):
        make_request("jira", NOW - timedelta(seconds=10))
        self.assert_wait(self.post({"tool": "jira"}), "이미 요청됨", 50)
        self.assertEqual(CollectRequest.objects.count(), 1)

    def test_pending_request_older_than_a_minute_waits_60(self):
        make_request("jira", NOW - timedelta(minutes=5))
        self.assert_wait(self.post({"tool": "jira"}), "이미 요청됨", 60)

    def test_running_full_429_with_60(self):
        make_run("jira", "full", "running", NOW - timedelta(minutes=2))
        self.assert_wait(self.post({"tool": "jira"}), "수집 중", 60)
        self.assertFalse(CollectRequest.objects.exists())

    def test_running_incremental_does_not_block(self):
        make_run("jira", "incremental", "running", NOW - timedelta(seconds=2))
        self.assertEqual(self.post({"tool": "jira"}).status_code, 202)

    def test_recent_request_429_with_remaining_seconds(self):
        run = make_run("jira", "full", "ok", NOW - timedelta(seconds=15))
        make_request("jira", NOW - timedelta(seconds=20), run=run)
        self.assert_wait(self.post({"tool": "jira"}), "40초 뒤 다시 요청", 40)

    def test_remaining_seconds_at_least_one(self):
        run = make_run("jira", "full", "ok", NOW - timedelta(seconds=30))
        make_request("jira", NOW - timedelta(seconds=59, milliseconds=600), run=run)
        self.assert_wait(self.post({"tool": "jira"}), "1초 뒤 다시 요청", 1)

    def test_after_sixty_seconds_accepted(self):
        run = make_run("jira", "full", "ok", NOW - timedelta(seconds=50))
        make_request("jira", NOW - timedelta(seconds=60), run=run)
        self.assertEqual(self.post({"tool": "jira"}).status_code, 202)

    def test_two_fast_clicks_one_row(self):
        self.assertEqual(self.post({"tool": "jira"}).status_code, 202)
        self.assert_wait(self.post({"tool": "jira"}, now=NOW + timedelta(seconds=1)), "이미 요청됨", 59)
        self.assertEqual(CollectRequest.objects.count(), 1)

    def test_insert_waits_for_tool_lock(self):
        holder = other_connection()
        try:
            with holder.cursor() as cursor:
                cursor.execute("SELECT pg_advisory_lock(%s)", [collect_request.LOCK_KEYS["jira"]])
            with self.assertRaises(OperationalError), transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute("SET LOCAL lock_timeout = '200ms'")
                collect_request.accept("jira", self.admin, NOW)
            self.assertEqual(collect_request.accept("smartsheet", self.admin, NOW).tool, "smartsheet")
        finally:
            holder.close()
        self.assertEqual(list(CollectRequest.objects.values_list("tool", flat=True)), ["smartsheet"])

    def test_lock_keys_differ_from_collector_lock(self):
        self.assertEqual(len({runner.LOCK_KEY, *collect_request.LOCK_KEYS.values()}), 3)


@collect_settings
@without_fill
class RunnerRequestTests(PostgresTestCase):
    def cycle(self, now):
        with FakeRemote(), mock.patch.object(runner.full_jira, "run", return_value=None):
            return {run.tool: run for run in runner.run_once(now)}

    def test_request_after_failed_full_runs_full_next_cycle(self):
        seed_runs(NOW - timedelta(hours=2))
        make_run("jira", "full", "failed", NOW - timedelta(minutes=10))
        request = make_request("jira", NOW - timedelta(seconds=5))
        runs = self.cycle(NOW)
        self.assertEqual((runs["jira"].kind, runs["jira"].status), ("full", "ok"))
        self.assertEqual((runs["smartsheet"].kind, runs["smartsheet"].status), ("incremental", "ok"))
        request.refresh_from_db()
        self.assertEqual(request.run_id, runs["jira"].id)

    @override_settings(COLLECT_DAILY_AT="00:00")
    def test_request_after_todays_success_runs_full_again(self):
        seed_runs(NOW - timedelta(minutes=5))
        self.assertEqual(self.cycle(NOW)["jira"].kind, "incremental")
        request = make_request("jira", NOW + timedelta(seconds=5))
        runs = self.cycle(NOW + CYCLE)
        self.assertEqual((runs["jira"].kind, runs["jira"].status), ("full", "ok"))
        self.assertEqual(runs["smartsheet"].kind, "incremental")
        request.refresh_from_db()
        self.assertEqual(request.run_id, runs["jira"].id)
        self.assertEqual(self.cycle(NOW + 2 * CYCLE)["jira"].kind, "incremental")

    def test_all_pending_requests_linked(self):
        seed_runs(NOW - timedelta(hours=2))
        first = make_request("jira", NOW - timedelta(minutes=3))
        second = make_request("jira", NOW - timedelta(minutes=1))
        other = make_request("smartsheet", NOW - timedelta(minutes=1))
        runs = self.cycle(NOW)
        self.assertEqual(
            set(CollectRequest.objects.filter(id__in=[first.id, second.id]).values_list("run_id", flat=True)),
            {runs["jira"].id},
        )
        other.refresh_from_db()
        self.assertEqual(other.run_id, runs["smartsheet"].id)

    @override_settings(JIRA_API_TOKEN="")
    def test_config_missing_failure_links_request(self):
        seed_runs(NOW - timedelta(hours=2))
        request = make_request("jira", NOW - timedelta(seconds=5))
        runs = self.cycle(NOW)
        self.assertEqual((runs["jira"].kind, runs["jira"].status), ("full", "failed"))
        self.assertEqual(runs["jira"].error, "설정 없음: JIRA_API_TOKEN")
        request.refresh_from_db()
        self.assertEqual(request.run_id, runs["jira"].id)

    @override_settings(JIRA_API_TOKEN="")
    def test_repeated_config_failure_links_request_to_reused_row(self):
        seed_runs(NOW - timedelta(hours=2))
        first = self.cycle(NOW)["jira"]
        request = make_request("jira", NOW + timedelta(seconds=5))
        second = self.cycle(NOW + CYCLE)["jira"]
        self.assertEqual(second.id, first.id)
        request.refresh_from_db()
        self.assertEqual(request.run_id, first.id)

    def test_lock_not_acquired_keeps_request_pending(self):
        seed_runs(NOW - timedelta(hours=2))
        request = make_request("jira", NOW - timedelta(seconds=5))
        holder = other_connection()
        try:
            with holder.cursor() as cursor:
                cursor.execute("SELECT pg_advisory_lock(%s)", [runner.LOCK_KEY])
            with FakeRemote():
                self.assertIsNone(runner.run_once(NOW))
        finally:
            holder.close()
        request.refresh_from_db()
        self.assertIsNone(request.run_id)

    def test_pending_request_beats_full_backoff(self):
        seed_runs(NOW - timedelta(hours=2))
        make_run("jira", "full", "failed", NOW - timedelta(minutes=1))
        self.assertEqual(runner.next_kind("jira", NOW), "incremental")
        make_request("jira", NOW - timedelta(seconds=5))
        self.assertEqual(runner.next_kind("jira", NOW), "full")


@collect_settings
class FillPauseRequestTests(PostgresTestCase):
    def test_jira_request_ends_fill_pause(self):
        failing = two_people_remote()
        failing.failing = {("acc-kim", "2026/12/16")}
        run_cycle(failing)
        self.assertTrue(fill_jira.fill_backing_off(NOW + CYCLE))
        make_request("jira", NOW + timedelta(seconds=10))
        self.assertFalse(fill_jira.fill_backing_off(NOW + CYCLE))
        runs = run_cycle(two_people_remote(), NOW + CYCLE)
        self.assertEqual(
            sorted((run.kind, run.status) for run in runs if run.tool == "jira"), [("fill", "ok"), ("full", "ok")],
        )

    def test_smartsheet_request_does_not_end_fill_pause(self):
        jira_full_ok(NOW - timedelta(days=1))
        CollectRun.objects.create(tool="jira", kind="fill", status="failed", started_at=NOW, fill_day=NOW.date())
        make_request("smartsheet", NOW + timedelta(seconds=10))
        self.assertTrue(fill_jira.fill_backing_off(NOW + CYCLE))


class RequestCleanupTests(PostgresTestCase):
    def test_linked_requests_older_than_seven_days_removed_pending_kept(self):
        old_run = make_run("jira", "full", "ok", NOW - timedelta(days=8))
        old_run.finished_at = NOW - timedelta(days=8)
        old_run.save()
        recent_run = make_run("jira", "full", "ok", NOW - timedelta(days=6))
        recent_run.finished_at = NOW - timedelta(days=6)
        recent_run.save()
        make_request("jira", NOW - timedelta(days=8), run=old_run)
        recent = make_request("jira", NOW - timedelta(days=6), run=recent_run)
        pending = make_request("smartsheet", NOW - timedelta(days=30))
        self.assertEqual(cleanup.cleanup(NOW), 1)
        self.assertEqual(set(CollectRequest.objects.values_list("id", flat=True)), {recent.id, pending.id})

    def test_deleting_run_or_user_keeps_request(self):
        user = person("sys", Tier.SYSTEM_ADMIN)
        run = make_run("jira", "full", "ok", NOW)
        request = CollectRequest.objects.create(tool="jira", requested_at=NOW, requested_by=user, run=run)
        run.delete()
        user.delete()
        request.refresh_from_db()
        self.assertEqual((request.run_id, request.requested_by_id), (None, None))


@collect_settings
@without_fill
class InterruptedRunTests(PostgresTestCase):
    def cycle(self, now):
        with FakeRemote(), mock.patch.object(runner.full_jira, "run", return_value=None),                 mock.patch.object(runner.full_smartsheet, "run", return_value=None):
            return runner.run_once(now)

    def test_running_full_is_closed_then_admin_request_is_accepted(self):
        old = make_run("jira", "full", "running", NOW - timedelta(minutes=5))
        admin = bearer(person("sys", Tier.SYSTEM_ADMIN))
        with mock.patch("django.utils.timezone.now", return_value=NOW):
            self.assertEqual(admin.post(FULL_REQUEST, {"tool": "jira"}, format="json").status_code, 429)
        CollectRequest.objects.all().delete()
        self.cycle(NOW)
        old.refresh_from_db()
        self.assertEqual((old.status, old.error), ("failed", "수집기 재시작으로 중단"))
        self.assertIsNotNone(old.finished_at)
        with mock.patch("django.utils.timezone.now", return_value=NOW + timedelta(seconds=20)):
            self.assertEqual(admin.post(FULL_REQUEST, {"tool": "jira"}, format="json").status_code, 202)

    def test_interrupted_full_does_not_back_off_and_full_runs_same_cycle(self):
        make_run("jira", "full", "running", NOW - timedelta(minutes=5))
        make_run("smartsheet", "full", "running", NOW - timedelta(minutes=5))
        runs = self.cycle(NOW)
        self.assertEqual(
            sorted((run.tool, run.kind, run.status) for run in runs),
            [("jira", "full", "ok"), ("smartsheet", "full", "ok")],
        )

    def test_run_started_at_this_cycle_is_not_closed(self):
        run = make_run("jira", "incremental", "running", NOW)
        self.cycle(NOW)
        run.refresh_from_db()
        self.assertEqual(run.status, "running")

    def test_real_failure_still_backs_off(self):
        make_run("jira", "full", "ok", NOW - timedelta(days=1))
        make_run("smartsheet", "full", "ok", NOW - timedelta(days=1))
        make_run("jira", "full", "failed", NOW - timedelta(minutes=5))
        self.assertTrue(runner.full_backing_off("jira", NOW))


@collect_settings
class InterruptedFillTests(PostgresTestCase):
    def test_interrupted_fill_does_not_back_off(self):
        jira_full_ok(NOW - timedelta(days=2))
        make_run("jira", "fill", "running", NOW - timedelta(minutes=5))
        runs = run_cycle(two_people_remote())
        filled = [run for run in runs if run.kind == "fill"]
        self.assertEqual([run.status for run in filled], ["ok"])
