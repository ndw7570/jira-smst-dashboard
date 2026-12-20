import os
from unittest import mock

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.test import SimpleTestCase

from config.settings import networks_env, optional_positive_int_env, positive_int_env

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


TV_NAME = "P021_TEST_TV_VALUE"


def read_with(reader, value, *args):
    with mock.patch.dict(os.environ):
        os.environ.pop(TV_NAME, None)
        if value is not None:
            os.environ[TV_NAME] = value
        return reader(TV_NAME, *args)


class TvSettingsTests(SimpleTestCase):
    def test_networks_env(self):
        self.assertEqual(read_with(networks_env, None, "127.0.0.0/8"), ("127.0.0.0/8",))
        self.assertEqual(
            read_with(networks_env, " 198.51.100.0/24 , 203.0.113.0/24", "127.0.0.0/8"),
            ("198.51.100.0/24", "203.0.113.0/24"),
        )
        for value in ("abc", "198.51.100.1/24"):
            with self.subTest(value=value), self.assertRaises(ImproperlyConfigured):
                read_with(networks_env, value, "127.0.0.0/8")

    def test_optional_price(self):
        self.assertIsNone(read_with(optional_positive_int_env, None))
        self.assertIsNone(read_with(optional_positive_int_env, " "))
        self.assertEqual(read_with(optional_positive_int_env, "15000"), 15000)
        with self.assertRaises(ImproperlyConfigured):
            read_with(optional_positive_int_env, "0")

    def test_tv_defaults(self):
        self.assertIs(settings.TV_ENABLED, True)
        self.assertIs(settings.TV_SHOW_MONEY, False)
        self.assertIsNone(settings.TV_SEAT_PRICE_JIRA)
        self.assertIsNone(settings.TV_SEAT_PRICE_SMARTSHEET)
        self.assertEqual(len(settings.TV_ALLOWED_NETS), 4)
