import os

os.environ["DJANGO_READ_DOT_ENV"] = "False"
os.environ.setdefault("DJANGO_SECRET_KEY", "test-only-not-a-secret-0123456789abcdef0123456789")
os.environ.setdefault("DATABASE_URL", "sqlite:///:memory:")
os.environ.setdefault("DJANGO_DEBUG", "True")
os.environ["AWS_S3_BUCKET"] = ""
os.environ.setdefault("DJANGO_NUM_PROXIES", "1")

from config.settings import *

DATABASES = {"default": {**env.db("TEST_DATABASE_URL", default="sqlite:///:memory:"), "ATOMIC_REQUESTS": True}}

SILENCED_SYSTEM_CHECKS = ["fields.W163"]

CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}

INSTALLED_APPS = [*(a for a in INSTALLED_APPS if a != "sample"), "sample", "core.tests.fixture_app"]

ROLES = {
    "role_a": "역할 A",
    "role_b": "역할 B",
    "role_c": "역할 C",
    "role_d": "역할 D",
    "role_e": "역할 E",
}
