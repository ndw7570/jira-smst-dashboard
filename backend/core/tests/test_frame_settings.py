import os
import re
import runpy
import subprocess
from pathlib import Path
from unittest import mock

from django.test import SimpleTestCase

ROOT = Path(__file__).resolve().parent.parent.parent
SETTINGS = ROOT / "config" / "settings.py"

SYNTHETIC = {
    "DJANGO_SECRET_KEY": "synthetic-" + "x" * 50,
    "DATABASE_URL": "sqlite:///:memory:",
    "DJANGO_READ_DOT_ENV": "False",
}

PRODUCTION = {"DJANGO_NUM_PROXIES": "1"}


def load_settings(**overrides):
    values = {**SYNTHETIC, **overrides}
    with mock.patch.dict(os.environ, values, clear=True), \
            mock.patch("environ.Env.read_env") as read_env:
        namespace = runpy.run_path(str(SETTINGS))
    return namespace, read_env


class DotEnvSwitchTest(SimpleTestCase):
    def test_switch_off_skips_dot_env(self):
        _, read_env = load_settings(DJANGO_READ_DOT_ENV="False", **PRODUCTION)

        read_env.assert_not_called()

    def test_switch_on_reads_dot_env(self):
        _, read_env = load_settings(DJANGO_READ_DOT_ENV="True", **PRODUCTION)

        read_env.assert_called_once()

    def test_test_settings_turn_the_switch_off(self):
        self.assertEqual(os.environ.get("DJANGO_READ_DOT_ENV"), "False")


class ProductionSettingsAreDomainFreeTest(SimpleTestCase):
    def test_production_has_no_sample_app(self):
        namespace, _ = load_settings(DJANGO_DEBUG="False", **PRODUCTION)

        self.assertNotIn("sample", namespace["INSTALLED_APPS"])

    def test_debug_installs_the_sample_app(self):
        namespace, _ = load_settings(DJANGO_DEBUG="True")

        self.assertIn("sample", namespace["INSTALLED_APPS"])

    def test_production_tables_start_empty(self):
        namespace, _ = load_settings(DJANGO_DEBUG="False", **PRODUCTION)

        self.assertEqual(namespace["ROLES"], {"viewer": "열람자"})

    def test_urls_skip_sample_when_not_installed(self):
        with mock.patch("django.apps.apps.is_installed", return_value=False):
            namespace = runpy.run_path(str(ROOT / "config" / "urls.py"))

        routes = [str(p.pattern) for p in namespace["urlpatterns"]]
        self.assertNotIn("api/sample/", routes)


PRIVATE_IP = re.compile(
    r"\b(?:10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])|192\.168)\.\d{1,3}\.\d{1,3}\b"
)
AWS_ACCOUNT_ID = re.compile(r"(?<!\d)\d{12}(?!\d)")
LONG_NUMERIC_ID = re.compile(r"(?<!\d)\d{15,17}(?!\d)")
UUID = re.compile(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")
RFC1918_BLOCKS = ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")
SCANNED_SUFFIXES = {".py", ".example", ".txt", ".toml", ".cfg", ".ini", ".yml", ".yaml", ".json", ".md", ""}


def tracked_files():
    out = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard"],
        cwd=ROOT, capture_output=True, text=True, check=True,
    ).stdout
    for name in out.splitlines():
        path = ROOT / name
        if path.is_file() and path.suffix in SCANNED_SUFFIXES and path.name != ".env":
            yield path


class NoInternalValuesInRepoTest(SimpleTestCase):
    def test_no_private_ip_or_account_id(self):
        found = []
        for path in tracked_files():
            text = path.read_text(encoding="utf-8", errors="ignore")
            for block in RFC1918_BLOCKS:
                text = text.replace(block, "")
            for pattern in (PRIVATE_IP, AWS_ACCOUNT_ID, LONG_NUMERIC_ID, UUID):
                if pattern.search(text):
                    found.append(f"{path.relative_to(ROOT)}: {pattern.pattern[:20]}")
        self.assertEqual(found, [])


class NoRedisOrS3Test(SimpleTestCase):
    def test_no_redis_or_s3(self):
        for path in ROOT.glob("requirements*.txt"):
            text = path.read_text(encoding="utf-8").lower()
            for package in ("redis", "boto3", "django-storages"):
                self.assertNotIn(package, text, f"{path.name}: {package}")
        source = SETTINGS.read_text(encoding="utf-8")
        self.assertNotIn("REDIS", source)
        self.assertNotIn("AWS_", source)
        self.assertIn("django.core.cache.backends.db.DatabaseCache", source)
        namespace, _ = load_settings(DJANGO_DEBUG="True")
        self.assertEqual(namespace["CACHES"]["default"]["BACKEND"], "django.core.cache.backends.db.DatabaseCache")
        self.assertEqual(namespace["CACHES"]["default"]["LOCATION"], "django_cache")
        self.assertEqual(namespace["STORAGES"]["default"]["BACKEND"], "django.core.files.storage.FileSystemStorage")


ENV_READ = re.compile(r"""\benv(?:\.\w+)?\(\s*["']([A-Z][A-Z0-9_]*)["']""")
ENV_EXAMPLE = ROOT.parent / ".env.example"
ENV_READ_SOURCES = (SETTINGS, ROOT / "usage" / "services" / "settings_view.py")
NOT_IN_ENV_EXAMPLE = {"DATABASE_URL", "DJANGO_READ_DOT_ENV", "TEST_DATABASE_URL"}


class EnvExampleTest(SimpleTestCase):
    def test_env_example_lists_every_setting(self):
        read = set()
        for source in ENV_READ_SOURCES:
            read |= set(ENV_READ.findall(source.read_text(encoding="utf-8")))
        listed = {
            line.split("=", 1)[0]
            for line in ENV_EXAMPLE.read_text(encoding="utf-8").splitlines()
            if "=" in line and not line.startswith("#")
        }

        self.assertTrue(read)
        self.assertEqual(sorted((read - NOT_IN_ENV_EXAMPLE) - listed), [])
