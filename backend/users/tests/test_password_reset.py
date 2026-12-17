from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from core.models.audit import AuditEntry
from users.models import UserProfile
from users.provision import TEMP_PASSWORD_DAYS

User = get_user_model()


def actor(name, tier=UserProfile.Tier.USER, role=None):
    user = User.objects.create_user(username=f"pw-{name}", password="OldPass!2026x")
    UserProfile.objects.create(user=user, tier=tier, role=role)
    return user


def client_as(user):
    c = APIClient()
    c.force_authenticate(user)
    return c


def url(user):
    return f"/users/accounts/{user.pk}/password/reset/"


class WhoMayResetTest(TestCase):
    def setUp(self):
        super().setUp()
        self.target = actor("target", role="role_a")

    def ok(self, tier):
        return client_as(actor(f"a{tier}", tier=tier)).post(url(self.target)).status_code

    def test_system_admin_may(self):
        self.assertEqual(self.ok(UserProfile.Tier.SYSTEM_ADMIN), 200)

    def test_admin_may(self):
        self.assertEqual(self.ok(UserProfile.Tier.ADMIN), 200)

    def test_an_operator_may_not(self):
        self.assertEqual(self.ok(UserProfile.Tier.OPERATOR), 403)

    def test_an_admin_may_not_reset_a_peer_admin(self):
        peer = actor("peer", tier=UserProfile.Tier.ADMIN)
        boss = actor("boss-a", tier=UserProfile.Tier.ADMIN)

        self.assertEqual(client_as(boss).post(url(peer)).status_code, 403)

    def test_a_system_admin_may_not_reset_another_system_admin(self):
        peer = actor("peer-m", tier=UserProfile.Tier.SYSTEM_ADMIN)
        boss = actor("boss-m", tier=UserProfile.Tier.SYSTEM_ADMIN)

        self.assertEqual(client_as(boss).post(url(peer)).status_code, 403)

    def test_a_plain_user_may_not(self):
        self.assertEqual(self.ok(UserProfile.Tier.USER), 403)

    def test_a_strong_role_does_not_help(self):
        hr = actor("hr-only", tier=UserProfile.Tier.USER, role="role_a")
        self.assertEqual(client_as(hr).post(url(self.target)).status_code, 403)

    def test_anonymous_may_not(self):
        self.assertIn(APIClient().post(url(self.target)).status_code, (401, 403))


class ResetTest(TestCase):
    def setUp(self):
        super().setUp()
        self.boss = actor("boss", tier=UserProfile.Tier.SYSTEM_ADMIN)
        self.target = actor("t", role="role_a")

    def reset(self):
        return client_as(self.boss).post(url(self.target))

    def test_the_password_actually_changes(self):
        res = self.reset()

        self.target.refresh_from_db()
        self.assertFalse(self.target.check_password("OldPass!2026x"))
        self.assertTrue(self.target.check_password(res.data["results"]["temp_password"]))

    def test_the_plaintext_comes_back_once(self):
        got = self.reset().data["results"]

        self.assertTrue(got["temp_password"])
        self.assertEqual(got["temp_password_days"], TEMP_PASSWORD_DAYS)

    def test_it_is_marked_temporary_again(self):
        self.reset()

        p = UserProfile.objects.get(user=self.target)
        self.assertTrue(p.must_change_password)
        self.assertIsNotNone(p.temp_password_expires_at)

    def test_it_leaves_a_trail(self):
        self.reset()

        row = AuditEntry.objects.filter(action="비밀번호 재발급").first()
        self.assertIsNotNone(row)
        self.assertEqual(row.actor_id, self.boss.pk)
        self.assertIn(f"#{self.target.pk}", row.detail)
        self.assertNotIn(self.target.username, row.detail)

    def test_the_trail_does_not_leak_the_password(self):
        password = self.reset().data["results"]["temp_password"]

        row = AuditEntry.objects.get(action="비밀번호 재발급")
        self.assertNotIn(password, row.detail or "")

    def test_two_resets_give_different_passwords(self):
        first = self.reset().data["results"]["temp_password"]
        second = self.reset().data["results"]["temp_password"]

        self.assertNotEqual(first, second)

    def test_resetting_your_own_is_refused(self):
        res = client_as(self.boss).post(url(self.boss))

        self.assertEqual(res.status_code, 400)
        self.boss.refresh_from_db()
        self.assertTrue(self.boss.check_password("OldPass!2026x"))

    def test_a_missing_account_is_404(self):
        self.assertEqual(
            client_as(self.boss).post("/users/accounts/999999/password/reset/").status_code,
            404,
        )
