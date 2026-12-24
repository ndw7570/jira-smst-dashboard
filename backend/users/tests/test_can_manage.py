from types import SimpleNamespace

from django.test import SimpleTestCase
from rest_framework.test import APITestCase

from users import tier as tier_svc
from users.models import UserProfile
from users.tests.test_tier import who

Tier = UserProfile.Tier


class HigherTierIsUntouchableTest(APITestCase):
    def setUp(self):
        self.master = who("m-master", Tier.SYSTEM_ADMIN)
        self.admin = who("m-admin", Tier.ADMIN)
        self.peer_admin = who("m-admin2", Tier.ADMIN)

    def as_actor(self, actor):
        self.client.force_authenticate(actor)
        return self.client

    def test_admin_cannot_reset_master_password(self):
        res = self.as_actor(self.admin).post(f"/users/accounts/{self.master.pk}/password/reset/")
        self.assertEqual(res.status_code, 403)

    def test_admin_cannot_lock_master(self):
        res = self.as_actor(self.admin).patch(
            f"/users/accounts/{self.master.pk}/active/",
            {"is_active": False, "reason": "x"}, format="json",
        )
        self.assertEqual(res.status_code, 403)
        self.master.refresh_from_db()
        self.assertTrue(self.master.is_active)

    def test_admin_cannot_delete_master(self):
        res = self.as_actor(self.admin).delete(f"/users/accounts/{self.master.pk}/")
        self.assertEqual(res.status_code, 403)

    def test_admin_cannot_change_master_role(self):
        res = self.as_actor(self.admin).patch(
            f"/users/accounts/{self.master.pk}/role/", {"role": "role_b"}, format="json",
        )
        self.assertEqual(res.status_code, 403)
        self.assertIsNone(UserProfile.objects.get(user=self.master).role)

    def test_an_admin_manages_another_admin(self):
        res = self.as_actor(self.admin).patch(
            f"/users/accounts/{self.peer_admin.pk}/tier/", {"tier": "operator"}, format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(tier_svc.tier_of(self.peer_admin), Tier.OPERATOR)

    def test_an_admin_grants_admin(self):
        target = who("m-user", Tier.USER)
        res = self.as_actor(self.admin).patch(f"/users/accounts/{target.pk}/tier/", {"tier": "admin"}, format="json")
        self.assertEqual(res.status_code, 200)

    def test_an_admin_deletes_another_admin(self):
        res = self.as_actor(self.admin).delete(f"/users/accounts/{self.peer_admin.pk}/")
        self.assertIn(res.status_code, (200, 204))

    def test_an_admin_cannot_grant_system_admin(self):
        target = who("m-user2", Tier.USER)
        res = self.as_actor(self.admin).patch(f"/users/accounts/{target.pk}/tier/", {"tier": "master"}, format="json")
        self.assertEqual(res.status_code, 403)

    def test_an_admin_cannot_change_a_system_admin(self):
        res = self.as_actor(self.admin).patch(f"/users/accounts/{self.master.pk}/tier/", {"tier": "admin"}, format="json")
        self.assertEqual(res.status_code, 403)

    def test_an_admin_still_cannot_reissue_another_admin_password(self):
        res = self.as_actor(self.admin).post(f"/users/accounts/{self.peer_admin.pk}/password/reset/")
        self.assertEqual(res.status_code, 403)

    def test_a_system_admin_manages_an_admin(self):
        res = self.as_actor(self.master).patch(
            f"/users/accounts/{self.peer_admin.pk}/active/",
            {"is_active": False, "reason": "x"}, format="json",
        )
        self.assertEqual(res.status_code, 200)

    def test_one_function_decides(self):
        self.assertTrue(tier_svc.can_manage(self.admin, self.peer_admin))
        self.assertTrue(tier_svc.can_manage(self.master, who("m-master2", Tier.SYSTEM_ADMIN)))
        self.assertTrue(tier_svc.can_manage(self.master, self.admin))
        self.assertFalse(tier_svc.can_manage(self.admin, self.master))


def fake(tier):
    return SimpleNamespace(is_authenticated=True, is_superuser=False, is_staff=False, profile=SimpleNamespace(tier=tier))


class TierRuleWithoutDbTest(SimpleTestCase):
    def test_admin_grants_user_operator_and_admin(self):
        self.assertEqual(tier_svc.grantable_tiers(fake(Tier.ADMIN)), (Tier.USER, Tier.OPERATOR, Tier.ADMIN))

    def test_system_admin_grants_as_before(self):
        self.assertEqual(tier_svc.grantable_tiers(fake(Tier.SYSTEM_ADMIN)), (Tier.USER, Tier.OPERATOR, Tier.ADMIN))

    def test_operator_and_user_grant_nothing(self):
        for tier in (Tier.OPERATOR, Tier.USER):
            with self.subTest(tier=tier):
                self.assertEqual(tier_svc.grantable_tiers(fake(tier)), ())

    def test_admin_manages_up_to_admin_but_not_system_admin(self):
        admin = fake(Tier.ADMIN)
        for tier, expected in ((Tier.USER, True), (Tier.OPERATOR, True), (Tier.ADMIN, True), (Tier.SYSTEM_ADMIN, False)):
            with self.subTest(tier=tier):
                self.assertEqual(tier_svc.can_manage(admin, fake(tier)), expected)

    def test_system_admin_manages_everyone(self):
        for tier in (Tier.USER, Tier.OPERATOR, Tier.ADMIN, Tier.SYSTEM_ADMIN):
            with self.subTest(tier=tier):
                self.assertTrue(tier_svc.can_manage(fake(Tier.SYSTEM_ADMIN), fake(tier)))

    def test_operator_manages_only_lower(self):
        operator = fake(Tier.OPERATOR)
        self.assertTrue(tier_svc.can_manage(operator, fake(Tier.USER)))
        self.assertFalse(tier_svc.can_manage(operator, fake(Tier.OPERATOR)))

    def test_password_reissue_stays_lower_only(self):
        self.assertFalse(tier_svc.outranks(fake(Tier.ADMIN), fake(Tier.ADMIN)))
        self.assertTrue(tier_svc.outranks(fake(Tier.ADMIN), fake(Tier.OPERATOR)))
