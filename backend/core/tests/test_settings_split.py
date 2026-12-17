from pathlib import Path

from django.conf import settings
from django.test import SimpleTestCase

ROOT = Path(__file__).resolve().parent.parent.parent
CONFIG = ROOT / "config"
CORE = ROOT / "core"


class TestSettingsSplitTest(SimpleTestCase):
    def test_tests_run_on_their_own_settings_module(self):
        self.assertEqual(settings.SETTINGS_MODULE, "config.settings_test")

    def test_tests_never_touch_shared_db_or_redis(self):
        db = settings.DATABASES["default"]
        self.assertTrue(
            db["ENGINE"] == "django.db.backends.sqlite3" or db.get("HOST") in ("127.0.0.1", "localhost"),
            db.get("HOST"),
        )
        self.assertEqual(settings.CACHES["default"]["BACKEND"], "django.core.cache.backends.locmem.LocMemCache")
        self.assertEqual(settings.AWS_STORAGE_BUCKET_NAME, "")

    def test_runtime_settings_do_not_sniff_argv(self):
        self.assertNotIn("sys.argv", (CONFIG / "settings.py").read_text(encoding="utf-8"))


class ConfigIsSeparateFromCoreTest(SimpleTestCase):
    def test_project_files_live_in_config(self):
        for name in ("settings.py", "settings_test.py", "urls.py", "wsgi.py", "asgi.py"):
            self.assertTrue((CONFIG / name).is_file(), name)
            self.assertFalse((CORE / name).exists(), name)

    def test_entry_points_name_config(self):
        self.assertEqual(settings.ROOT_URLCONF, "config.urls")
        self.assertEqual(settings.WSGI_APPLICATION, "config.wsgi.application")
        self.assertIn("config.wsgi:application", (ROOT / "Dockerfile").read_text(encoding="utf-8"))
