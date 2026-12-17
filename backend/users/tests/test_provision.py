from datetime import timedelta

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from users import provision
from users.models import UserProfile

User = get_user_model()
GOOD = "Frame-base!2026#pw"


def granter(role="role_c", tier=UserProfile.Tier.ADMIN) -> User:
    user = User.objects.create_user(username=f"granter-{role}-{tier}", password=GOOD)
    UserProfile.objects.create(user=user, role=role, tier=tier)
    return user


class CreateTest(APITestCase):
    def setUp(self):
        super().setUp()
        self.client.force_authenticate(granter())

    def create(self, **over):
        body = {
            "login_id": "user1@example.com",
            "role": "role_a",
        }
        body.update(over)
        return self.client.post(reverse("accounts"), body, format="json")

    def test_makes_the_account_and_role_at_once(self):
        res = self.create()

        self.assertEqual(res.status_code, 201)
        profile = UserProfile.objects.get(user__username="user1@example.com")
        self.assertEqual(profile.role, "role_a")

    def test_everyone_is_a_plain_user(self):
        self.create()

        user = User.objects.get(username="user1@example.com")
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)

    def test_the_temp_password_comes_back_once(self):
        res = self.create()

        self.assertIn("temp_password", res.data["results"])
        self.assertEqual(len(res.data["results"]["temp_password"]), provision.TEMP_PASSWORD_LENGTH)

    def test_the_temp_password_is_never_in_the_list(self):
        self.create()

        rows = self.client.get(reverse("accounts")).data["results"]
        for row in rows:
            self.assertNotIn("temp_password", row)

    def test_it_is_only_a_hash_on_disk(self):
        res = self.create()

        user = User.objects.get(username="user1@example.com")
        self.assertNotEqual(user.password, res.data["results"]["temp_password"])
        self.assertTrue(user.check_password(res.data["results"]["temp_password"]))

    def test_a_role_is_required(self):
        res = self.create(role="")

        self.assertEqual(res.status_code, 400)
        self.assertFalse(User.objects.filter(username="user1@example.com").exists())

    def test_an_admin_may_issue_with_any_role(self):
        self.client.force_authenticate(granter("role_b"))

        res = self.create(role="role_c")

        self.assertEqual(res.status_code, 201, res.data)

    def test_a_plain_user_cannot_issue_whatever_their_role(self):
        self.client.force_authenticate(
            granter("role_c", tier=UserProfile.Tier.USER),
        )

        self.assertEqual(self.create().status_code, 403)

    def test_a_duplicate_login_id_is_refused(self):
        self.create()

        res = self.create()

        self.assertEqual(res.status_code, 400)

    def test_outsiders_cannot_issue(self):
        self.client.force_authenticate(
            granter("role_d", tier=UserProfile.Tier.USER),
        )

        self.assertEqual(self.create().status_code, 403)


class PasswordChangeTest(APITestCase):
    def setUp(self):
        super().setUp()
        self.client.force_authenticate(granter())
        res = self.client.post(reverse("accounts"), {
            "login_id": "user1@example.com",
            "role": "role_a",
        }, format="json")
        self.temp = res.data["results"]["temp_password"]
        self.user = User.objects.get(username="user1@example.com")
        self.client.force_authenticate(self.user)

    def change(self, **over):
        body = {"current_password": self.temp, "new_password": GOOD}
        body.update(over)
        return self.client.post(reverse("password-change"), body, format="json")

    def test_the_flag_is_on_until_they_change_it(self):
        me = self.client.get(reverse("me")).data["results"]
        self.assertTrue(me["must_change_password"])

        self.change()

        self.assertFalse(self.client.get(reverse("me")).data["results"]["must_change_password"])

    def test_the_new_password_works(self):
        self.change()

        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(GOOD))

    def test_the_current_password_must_match(self):
        res = self.change(current_password="아무거나")

        self.assertEqual(res.status_code, 400)

    def test_a_weak_password_is_refused(self):
        res = self.change(new_password="12345678")

        self.assertEqual(res.status_code, 400)

    def test_the_same_password_is_refused(self):
        self.assertEqual(self.change(new_password=self.temp).status_code, 400)

    def test_a_role_less_account_may_still_change_it(self):
        UserProfile.objects.filter(user=self.user).update(role=None)

        self.assertEqual(self.change().status_code, 200)


class ExpiryTest(APITestCase):
    def test_an_expired_temp_password_cannot_log_in(self):
        user, password = provision.create_account(
            login_id="user1@example.com", role="role_a",
        )
        UserProfile.objects.filter(user=user).update(
            temp_password_expires_at=timezone.now() - timedelta(days=1),
        )

        res = self.client.post(
            reverse("token_obtain_pair"),
            {"username": "user1@example.com", "password": password}, format="json",
        )

        self.assertEqual(res.status_code, 401)
        self.assertEqual(res.data["code"], "TEMP_PASSWORD_EXPIRED")

    def test_a_fresh_one_can(self):
        _, password = provision.create_account(
            login_id="user1@example.com", role="role_a",
        )

        res = self.client.post(
            reverse("token_obtain_pair"),
            {"username": "user1@example.com", "password": password}, format="json",
        )

        self.assertEqual(res.status_code, 200)

    def test_a_token_stops_working_once_the_temp_password_expires(self):
        user, password = provision.create_account(
            login_id="user1@example.com", role="role_a",
        )
        access = self.client.post(
            reverse("token_obtain_pair"),
            {"username": "user1@example.com", "password": password}, format="json",
        ).data["results"]["access"]
        UserProfile.objects.filter(user=user).update(
            temp_password_expires_at=timezone.now() - timedelta(minutes=1),
        )

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        res = self.client.post(
            "/users/password/", {"current_password": password, "new_password": GOOD}, format="json",
        )

        self.assertEqual(res.status_code, 401)

    def test_changing_it_clears_the_expiry(self):
        user, password = provision.create_account(
            login_id="user1@example.com", role="role_a",
        )

        provision.change_password(user, current=password, new=GOOD)

        profile = UserProfile.objects.get(user=user)
        self.assertFalse(profile.must_change_password)
        self.assertIsNone(profile.temp_password_expires_at)


class LockTest(APITestCase):
    def setUp(self):
        super().setUp()
        self.actor = granter()
        self.client.force_authenticate(self.actor)
        self.user, self.password = provision.create_account(
            login_id="user1@example.com", role="role_a",
        )

    def lock(self, user=None, **over):
        body = {"is_active": False, "reason": "퇴사"}
        body.update(over)
        return self.client.patch(
            reverse("account-active", args=[(user or self.user).pk]), body, format="json",
        )

    def test_locking_keeps_the_row_and_the_role(self):
        res = self.lock()

        self.assertEqual(res.status_code, 200)
        self.user.refresh_from_db()
        profile = UserProfile.objects.get(user=self.user)
        self.assertFalse(self.user.is_active)
        self.assertEqual(profile.role, "role_a")

    def test_a_locked_account_cannot_log_in(self):
        self.lock()

        res = self.client.post(
            reverse("token_obtain_pair"),
            {"username": "user1@example.com", "password": self.password}, format="json",
        )

        self.assertEqual(res.status_code, 401)

    def test_a_live_token_stops_working_at_once(self):
        tokens = self.client.post(
            reverse("token_obtain_pair"),
            {"username": "user1@example.com", "password": self.password}, format="json",
        ).data["results"]
        self.client.force_authenticate(self.actor)
        self.lock()

        self.client.force_authenticate(user=None)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
        res = self.client.get(reverse("me"))

        self.assertEqual(res.status_code, 401)

    def test_reopening_brings_the_same_account_back(self):
        self.lock()

        res = self.client.patch(
            reverse("account-active", args=[self.user.pk]),
            {"is_active": True, "reason": "다시 열기"}, format="json",
        )

        self.assertEqual(res.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.is_active)
        self.assertEqual(UserProfile.objects.get(user=self.user).role, "role_a")

    def test_a_reason_is_required(self):
        self.assertEqual(self.lock(reason="  ").status_code, 400)

    def test_the_same_state_twice_is_refused(self):
        self.lock()

        self.assertEqual(self.lock().status_code, 409)

    def test_you_cannot_lock_yourself_out(self):
        res = self.lock(user=self.actor)

        self.assertEqual(res.status_code, 403)

    def test_the_system_admin_cannot_be_locked(self):
        top = granter("role_a", tier=UserProfile.Tier.SYSTEM_ADMIN)

        self.assertEqual(self.lock(user=top).status_code, 403)

    def test_a_peer_admin_cannot_be_locked(self):
        boss = granter("role_b", tier=UserProfile.Tier.ADMIN)

        self.assertEqual(self.lock(user=boss).status_code, 403)

    def test_outsiders_cannot_lock(self):
        self.client.force_authenticate(
            granter("role_d", tier=UserProfile.Tier.USER),
        )

        self.assertEqual(self.lock().status_code, 403)

    def test_the_reason_is_written_down(self):
        from core.models.audit import AuditEntry

        self.lock(reason="2026-10-31 퇴사")

        entry = AuditEntry.objects.get(action="계정 잠금")
        self.assertIn("2026-10-31 퇴사", entry.detail)


class AccountCreateRolesTest(APITestCase):
    def setUp(self):
        self.client.force_authenticate(granter())

    def test_a_new_account_cannot_take_the_all_role(self):
        res = self.client.post(reverse("accounts"), {"login_id": "all@example.com", "role": "all"}, format="json")

        self.assertEqual(res.status_code, 403)
        self.assertFalse(User.objects.filter(username="all@example.com").exists())

    def test_role_choices_follow_settings(self):
        from django.test import override_settings

        with override_settings(ROLES={"role_new": "새 역할"}):
            res = self.client.post(reverse("accounts"), {"login_id": "new@example.com", "role": "role_new"}, format="json")

        self.assertEqual(res.status_code, 201, res.data)
