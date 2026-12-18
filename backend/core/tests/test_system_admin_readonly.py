from django.contrib.auth import get_user_model
from django.test import override_settings
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import AccessToken

from users import tier as tier_svc
from users.models import UserProfile

User = get_user_model()
Tier = UserProfile.Tier


BUSINESS = "/api/business/"


def who(name: str, tier: str, role=None) -> User:
    user = User.objects.create_user(username=name, password="x")
    UserProfile.objects.create(user=user, role=role)
    tier_svc.set_tier(user, tier)
    user.refresh_from_db()
    return user


def detail_of(res) -> str:
    return res.json().get("message", "")


class SystemAdminWriteTest(APITestCase):
    def setUp(self):
        self.sys = who("ro-sys", Tier.SYSTEM_ADMIN)
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(self.sys)}",
        )

    def test_a_business_write_is_refused(self):
        res = self.client.post(BUSINESS, {}, format="json")

        self.assertEqual(res.status_code, 403, res.content)
        self.assertIn("권한 부여와 조회만", detail_of(res))

    def test_every_unsafe_method_is_refused(self):
        for call in (self.client.post, self.client.patch,
                     self.client.put, self.client.delete):
            res = call(f"{BUSINESS}1/", {}, format="json")

            self.assertEqual(res.status_code, 403, call.__name__)

    def test_reading_is_open(self):
        res = self.client.get(BUSINESS)

        self.assertNotEqual(res.status_code, 403, res.content)

    def test_granting_a_role_is_open(self):
        target = who("ro-target", Tier.USER)

        res = self.client.patch(
            f"/users/accounts/{target.pk}/role/",
            {"role": "role_a"}, format="json",
        )

        self.assertEqual(res.status_code, 200, res.content)

    def test_setting_a_tier_is_open(self):
        target = who("ro-target2", Tier.USER, role="role_a")

        res = self.client.patch(
            f"/users/accounts/{target.pk}/tier/",
            {"tier": Tier.ADMIN}, format="json",
        )

        self.assertEqual(res.status_code, 200, res.content)

    def test_changing_my_own_password_is_open(self):
        res = self.client.post(
            "/users/password/",
            {"current_password": "x", "new_password": "Str0ng!pass9"},
            format="json",
        )

        self.assertNotEqual(res.status_code, 403, res.content)

    def test_a_listed_writable_path_is_open(self):
        with override_settings(SYSTEM_ADMIN_WRITABLE_PATHS=[BUSINESS]):
            self.assertNotEqual(self.client.post(BUSINESS, {}, format="json").status_code, 403)
        self.assertEqual(self.client.post(f"{BUSINESS}1/", {}, format="json").status_code, 403)


class OtherTiersAreUntouchedTest(APITestCase):
    def test_an_admin_still_writes(self):
        boss = who("ro-admin", Tier.ADMIN, role="role_a")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(boss)}")

        res = self.client.post(BUSINESS, {}, format="json")

        self.assertNotEqual(res.status_code, 403, res.content)

    def test_an_anonymous_write_is_not_mistaken_for_a_system_admin(self):
        res = self.client.post(BUSINESS, {}, format="json")

        self.assertNotEqual(res.status_code, 403, res.content)


class SystemAdminInDjangoAdminTest(APITestCase):
    def setUp(self):
        self.master = who("adm-master", Tier.SYSTEM_ADMIN)
        self.client.force_login(self.master)

    def test_business_models_are_read_only(self):
        from sample.models import Category

        res = self.client.post("/admin/sample/category/add/", {"code": "x", "name": "x", "sort_order": 0})

        self.assertEqual(res.status_code, 403)
        self.assertFalse(Category.objects.filter(code="x").exists())

    def test_business_models_can_still_be_read(self):
        self.assertEqual(self.client.get("/admin/sample/category/").status_code, 200)

    def test_account_screens_are_read_only_too(self):
        res = self.client.post(f"/admin/auth/user/{self.master.pk}/change/", {"is_active": ""})

        self.assertEqual(res.status_code, 403)
        self.master.refresh_from_db()
        self.assertTrue(self.master.is_active)

    def test_every_staff_account_is_read_only_in_admin(self):
        root = User.objects.create_superuser(username="adm-root", password="x")
        self.client.force_login(root)

        self.assertEqual(self.client.post("/admin/auth/user/add/", {}).status_code, 403)

    def test_a_plain_staff_account_is_read_only_too(self):
        from django.contrib.auth.models import Permission

        staff = User.objects.create_user(username="adm-staff", password="x", is_staff=True)
        staff.user_permissions.set(Permission.objects.all())
        self.client.force_login(staff)

        res = self.client.post("/admin/auth/user/add/", {"username": "made-in-admin", "password1": "x", "password2": "x"})

        self.assertEqual(res.status_code, 403)
        self.assertFalse(User.objects.filter(username="made-in-admin").exists())

    def test_admin_login_stays_open(self):
        self.client.logout()

        self.assertNotEqual(self.client.post("/admin/login/", {}).status_code, 403)

    def test_login_and_logout_stay_open(self):
        self.assertNotEqual(self.client.post("/admin/logout/").status_code, 403)


class SessionCannotMaskTheTokenUserTest(APITestCase):
    def test_a_system_admin_token_on_someone_elses_session_is_still_read_only(self):
        plain = who("mask-plain", Tier.USER, role="role_a")
        master = who("mask-master", Tier.SYSTEM_ADMIN)
        self.client.force_login(plain)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(master)}")

        res = self.client.post(BUSINESS, {}, format="json")

        self.assertEqual(res.status_code, 403, res.content)
