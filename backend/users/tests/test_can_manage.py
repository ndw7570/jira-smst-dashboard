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

    def test_same_tier_is_refused(self):
        res = self.as_actor(self.admin).patch(
            f"/users/accounts/{self.peer_admin.pk}/active/",
            {"is_active": False, "reason": "x"}, format="json",
        )
        self.assertEqual(res.status_code, 403)
        self.peer_admin.refresh_from_db()
        self.assertTrue(self.peer_admin.is_active)

    def test_a_system_admin_manages_an_admin(self):
        res = self.as_actor(self.master).patch(
            f"/users/accounts/{self.peer_admin.pk}/active/",
            {"is_active": False, "reason": "x"}, format="json",
        )
        self.assertEqual(res.status_code, 200)

    def test_one_function_decides(self):
        self.assertFalse(tier_svc.can_manage(self.admin, self.peer_admin))
        self.assertTrue(tier_svc.can_manage(self.master, who("m-master2", Tier.SYSTEM_ADMIN)))
        self.assertTrue(tier_svc.can_manage(self.master, self.admin))
        self.assertFalse(tier_svc.can_manage(self.admin, self.master))
