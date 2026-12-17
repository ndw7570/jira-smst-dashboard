import tempfile
from pathlib import Path

from django.test import SimpleTestCase

from rules import check

GOOD_VIEW = (
    "from core.views.common import BaseCommonViewSet\n\n\n"
    "class ShopViewSet(BaseCommonViewSet):\n"
    "    allowed_roles = {}\n"
    "    FILTER_FIELDS = {}\n"
)


class RepoFollowsItsRulesTest(SimpleTestCase):
    def test_no_violations(self):
        self.assertEqual(check.run(), [])

    def test_rules_file_names_the_real_apps(self):
        rules = check.load()

        for app in (*rules["apps"]["frame"], rules["apps"]["config"], *rules["apps"]["domain"]):
            self.assertTrue((check.ROOT / app / "__init__.py").is_file(), app)


class CheckerCatchesViolationsTest(SimpleTestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.rules = check.load()
        self.rules["apps"] = {"frame": ["core", "users"], "config": "config", "domain": ["shop"]}
        for package in ("core", "users", "config", "shop", "core/middleware"):
            self.write(f"{package}/__init__.py", "")
        for package in self.rules["layout"]["domain_app_packages"]:
            self.write(f"shop/{package}/__init__.py", "")
        for name in self.rules["layout"]["domain_app_files"]:
            self.write(f"shop/{name}", "")
        self.write("shop/views/shop.py", GOOD_VIEW)

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, name: str, text: str):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")

    def ids(self):
        return {line.split()[0] for line in check.run(self.root, self.rules)}

    def test_clean_fake_project_passes(self):
        self.assertEqual(self.ids(), set())

    def test_frame_importing_a_domain_app(self):
        self.write("core/text.py", "import shop\n")
        self.assertIn("DEP-1", self.ids())

    def test_frame_importing_config(self):
        self.write("users/x.py", "from config import settings\n")
        self.assertIn("DEP-1", self.ids())

    def test_core_reaching_users_outside_its_doors(self):
        self.write("core/text.py", "from users import tier\n")
        self.assertIn("DEP-2", self.ids())

    def test_core_door_may_reach_users(self):
        self.write("core/permissions.py", "from users import tier\n")
        self.assertEqual(self.ids(), set())

    def test_domain_importing_another_domain(self):
        self.rules["apps"]["domain"] = ["shop", "blog"]
        self.write("blog/__init__.py", "")
        for package in self.rules["layout"]["domain_app_packages"]:
            self.write(f"blog/{package}/__init__.py", "")
        for name in self.rules["layout"]["domain_app_files"]:
            self.write(f"blog/{name}", "")
        self.write("shop/services/x.py", "from blog.models import Post\n")
        self.assertIn("DEP-3", self.ids())

    def test_domain_app_missing_a_folder(self):
        (self.root / "shop/services/__init__.py").unlink()
        self.assertIn("LAY-1", self.ids())

    def test_domain_app_using_a_single_file(self):
        self.write("shop/models.py", "")
        self.assertIn("LAY-1", self.ids())

    def test_domain_app_missing_roles(self):
        (self.root / "shop/roles.py").unlink()
        self.assertIn("LAY-2", self.ids())

    def test_frame_module_too_long(self):
        self.write("users/views.py", "x = 1\n" * (self.rules["layout"]["frame_module_split_lines"] + 1))
        self.assertIn("LAY-3", self.ids())

    def test_uppercase_file_name(self):
        self.write("shop/services/Pricing.py", "")
        self.assertIn("LAY-4", self.ids())

    def test_viewset_without_roles(self):
        self.write("shop/views/bad.py", GOOD_VIEW.replace("    allowed_roles = {}\n", ""))
        self.assertIn("VIEW-1", self.ids())

    def test_viewset_with_two_filter_styles(self):
        self.write("shop/views/bad.py", GOOD_VIEW + "    filterset_class = None\n")
        self.assertIn("VIEW-2", self.ids())

    def test_viewset_overriding_get_queryset(self):
        self.write("shop/views/bad.py", GOOD_VIEW + "\n    def get_queryset(self):\n        return None\n")
        self.assertIn("VIEW-3", self.ids())

    def test_api_view_without_permissions(self):
        self.write("shop/views/bad.py", "from rest_framework.views import APIView\n\n\nclass Bad(APIView):\n    pass\n")
        self.assertIn("VIEW-4", self.ids())

    def test_domain_building_raw_responses(self):
        self.write("shop/views/bad.py", "from rest_framework.response import Response\n\n\ndef f():\n    return Response({})\n")
        self.assertIn("RES-1", self.ids())

    def test_comments_are_caught(self):
        self.write("users/x.py", "x = 1  # note\n")
        self.assertIn("CODE-1", self.ids())

    def test_comments_in_migrations_are_ignored(self):
        self.write("shop/migrations/0001_initial.py", "# Generated\n")
        self.assertEqual(self.ids(), set())
