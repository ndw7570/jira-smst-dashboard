from django.test import SimpleTestCase, override_settings

from sample.models import Category
from sample.tests.helpers import SampleCase
from users.checks import frame_settings_valid

ITEMS = "/api/sample/items/"
CATEGORIES = "/api/sample/categories/"


class BadFilterValueIs400Test(SampleCase):
    def test_non_number_id_filter(self):
        res = self.as_user(self.reader).get(f"{ITEMS}?category=abc")

        self.assertEqual(res.status_code, 400)
        self.assertIn("category", [e["field"] for e in res.data["errors"]])

    def test_non_number_in_list_filter(self):
        res = self.as_user(self.reader).get(f"{ITEMS}?owner=x1")

        self.assertEqual(res.status_code, 400)

    def test_good_value_still_filters(self):
        self.make_item()

        res = self.as_user(self.reader).get(f"{ITEMS}?category={self.category.pk}")

        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(res.data["results"]), 1)


class UniqueAmongLiveRowsTest(SampleCase):
    def create(self, code):
        return self.as_user(self.editor).post(CATEGORIES, {"code": code, "name": "분류"}, format="json")

    def test_reusing_a_deleted_code_works(self):
        Category.objects.create(code="dup", name="지울 분류").delete()

        self.assertEqual(self.create("dup").status_code, 201)

    def test_clashing_with_a_live_code_is_400(self):
        Category.objects.create(code="live", name="살아 있음")

        res = self.create("live")

        self.assertEqual(res.status_code, 400)


class FrameSettingsCheckTest(SimpleTestCase):
    def ids(self):
        return [e.id for e in frame_settings_valid(None)]

    def test_current_test_settings_pass(self):
        self.assertEqual(self.ids(), [])

    @override_settings(ROLES=["role_a"])
    def test_roles_must_be_a_mapping(self):
        self.assertIn("users.E002", self.ids())


class RolesAreReadPerRequestTest(SampleCase):
    @override_settings(ROLES={"role_a": "역할 A", "role_new": "새 역할"})
    def test_a_role_added_later_can_read(self):
        from sample.tests.helpers import person

        newcomer = person("newcomer", "role_new")

        res = self.as_user(newcomer).get(ITEMS)

        self.assertEqual(res.status_code, 200)

    def test_all_roles_follows_settings(self):
        from core.permissions import ALL_ROLES

        with override_settings(ROLES={"only": "하나"}):
            self.assertEqual(tuple(ALL_ROLES), ("only",))
            self.assertIn("only", ALL_ROLES)
