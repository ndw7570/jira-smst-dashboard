import unittest

from django.db import connection
from django.test import TestCase


class PostgresTestCase(TestCase):
    @classmethod
    def setUpClass(cls):
        if connection.vendor != "postgresql":
            raise unittest.SkipTest("usage 는 PostgreSQL 전용")
        super().setUpClass()
