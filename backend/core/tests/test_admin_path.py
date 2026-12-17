from django.test import SimpleTestCase
from django.urls import reverse

from core.middleware.system_admin import OPEN_PREFIXES


class AdminPathTest(SimpleTestCase):
    def test_admin_index_has_trailing_slash(self):
        self.assertEqual(reverse("admin:index"), "/admin/")

    def test_admin_subpages_live_under_admin_slash(self):
        self.assertEqual(reverse("admin:login"), "/admin/login/")

    def test_open_prefix_does_not_match_lookalike_paths(self):
        self.assertFalse("/administrator/x".startswith(OPEN_PREFIXES))
        self.assertTrue("/admin/login/".startswith(OPEN_PREFIXES))
