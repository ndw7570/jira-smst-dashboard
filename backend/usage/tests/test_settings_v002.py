import os
from unittest import mock

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.test import SimpleTestCase

from config.settings import positive_int_env

NAME = "P021_TEST_POSITIVE_INT"


def read(value, default=30):
    with mock.patch.dict(os.environ):
        os.environ.pop(NAME, None)
        if value is not None:
            os.environ[NAME] = value
        return positive_int_env(NAME, default)


class PositiveIntEnvTests(SimpleTestCase):
    def test_missing_or_blank_gives_default(self):
        self.assertEqual(read(None), 30)
        self.assertEqual(read(""), 30)
        self.assertEqual(read("", 365), 365)

    def test_number_is_used(self):
        self.assertEqual(read("7"), 7)

    def test_not_integer_or_below_one_is_improperly_configured(self):
        for value in ("abc", "0", "-3"):
            with self.subTest(value=value), self.assertRaisesMessage(ImproperlyConfigured, f"{NAME} 은 1 이상의 정수"):
                read(value)

    def test_settings_defaults(self):
        self.assertEqual((settings.ACTIVITY_BACKFILL_DAYS, settings.DASHBOARD_MAX_DAYS), (30, 365))
