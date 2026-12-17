import os
import secrets
import subprocess
import sys
from io import StringIO

from django.core.management import call_command
from django.test import SimpleTestCase, override_settings

from core.tests.test_frame_settings import ROOT, load_settings
from sample.models import Category
from sample.tests.helpers import SampleCase

ITEMS = "/api/sample/items/"
CATEGORIES = "/api/sample/categories/"


class SchemaIsCleanTest(SimpleTestCase):
    def test_schema_generates_without_warnings(self):
        call_command("spectacular", "--validate", "--fail-on-warn", stdout=StringIO(), stderr=StringIO())

    def test_jwt_scheme_is_documented(self):
        out = StringIO()
        call_command("spectacular", "--format", "openapi-json", stdout=out, stderr=StringIO())

        self.assertIn('"bearerFormat": "JWT"', out.getvalue())


class ProxyCountIsConfiguredTest(SimpleTestCase):
    def test_production_requires_it(self):
        from django.core.exceptions import ImproperlyConfigured

        with self.assertRaises(ImproperlyConfigured):
            load_settings(DJANGO_DEBUG="False")

    def test_production_reads_it(self):
        namespace, _ = load_settings(DJANGO_DEBUG="False", DJANGO_NUM_PROXIES="2")

        self.assertEqual(namespace["REST_FRAMEWORK"]["NUM_PROXIES"], 2)

    def test_debug_defaults_to_none_in_front(self):
        namespace, _ = load_settings(DJANGO_DEBUG="True")

        self.assertEqual(namespace["REST_FRAMEWORK"]["NUM_PROXIES"], 0)


class UnpagedListIsCappedTest(SampleCase):
    def setUp(self):
        super().setUp()
        for i in range(3):
            self.make_item(title=f"t{i}")

    @override_settings(NO_PAGE_MAX_ROWS=2)
    def test_over_the_cap_is_refused(self):
        res = self.as_user(self.reader).get(f"{ITEMS}?no_page=1")

        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["code"], "TOO_MANY_ROWS")

    @override_settings(NO_PAGE_MAX_ROWS=3)
    def test_at_the_cap_is_served(self):
        res = self.as_user(self.reader).get(f"{ITEMS}?no_page=1")

        self.assertEqual(len(res.data["results"]), 3)

    @override_settings(NO_PAGE_MAX_ROWS=1)
    def test_view_level_unpaged_lists_are_capped_too(self):
        Category.objects.create(code="c2", name="둘")

        self.assertEqual(self.as_user(self.reader).get(CATEGORIES).status_code, 400)

    @override_settings(NO_PAGE_MAX_ROWS=1)
    def test_options_are_capped_too(self):
        Category.objects.create(code="c3", name="셋")

        self.assertEqual(self.as_user(self.reader).get(f"{CATEGORIES}?view=options").status_code, 400)

    @override_settings(NO_PAGE_MAX_ROWS=1)
    def test_paged_lists_are_not_affected(self):
        self.assertEqual(self.as_user(self.reader).get(ITEMS).status_code, 200)

    def test_default_cap_is_1000(self):
        from django.conf import settings

        self.assertEqual(settings.NO_PAGE_MAX_ROWS, 1000)


class HstsPreloadIsOptInTest(SimpleTestCase):
    def test_off_by_default_and_only_w021_is_silenced(self):
        namespace, _ = load_settings(DJANGO_DEBUG="False", DJANGO_NUM_PROXIES="1")

        self.assertFalse(namespace["SECURE_HSTS_PRELOAD"])
        self.assertEqual(namespace["SILENCED_SYSTEM_CHECKS"], ["security.W021"])

    def test_opting_in_turns_it_on_and_silences_nothing(self):
        namespace, _ = load_settings(DJANGO_DEBUG="False", DJANGO_NUM_PROXIES="1", DJANGO_HSTS_PRELOAD="True")

        self.assertTrue(namespace["SECURE_HSTS_PRELOAD"])
        self.assertEqual(namespace["SILENCED_SYSTEM_CHECKS"], [])


class DeployCheckIsCleanTest(SimpleTestCase):
    def test_synthetic_production_has_no_deploy_warnings(self):
        env = {
            "PATH": os.environ.get("PATH", ""),
            "SYSTEMROOT": os.environ.get("SYSTEMROOT", ""),
            "DJANGO_READ_DOT_ENV": "False",
            "DJANGO_DEBUG": "False",
            "DJANGO_SECRET_KEY": secrets.token_urlsafe(50),
            "DATABASE_URL": "sqlite:///:memory:",
            "AWS_S3_BUCKET": "synthetic-bucket",
            "DJANGO_NUM_PROXIES": "1",
            "DJANGO_ALLOWED_HOSTS": "api.example.com",
        }
        done = subprocess.run(
            [sys.executable, "manage.py", "check", "--deploy", "--fail-level", "WARNING", "--settings=config.settings"],
            cwd=ROOT, env=env, capture_output=True, text=True,
        )

        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)


class MigrationsAreCompleteTest(SimpleTestCase):
    databases = {"default"}

    def test_models_and_migrations_agree(self):
        call_command("makemigrations", "--check", "--dry-run", stdout=StringIO(), stderr=StringIO())
