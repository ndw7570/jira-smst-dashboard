from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APITestCase

from core.models.audit import AuditEntry
from users.models import UserProfile

User = get_user_model()


def account(username="staff", **over) -> User:
    return User.objects.create_user(username=username, password="x", **over)


def granter(role="role_c") -> User:
    user = account(f"granter-{role}")
    UserProfile.objects.create(user=user, role=role, tier=UserProfile.Tier.ADMIN)
    return user


class RoleGrantTest(APITestCase):
    def setUp(self):
        self.client.force_authenticate(granter())
        self.target = account()

    def grant(self, role="role_a"):
        return self.client.patch(f"/users/accounts/{self.target.pk}/role/", {"role": role}, format="json")

    def test_grant_echoes_the_new_role(self):
        res = self.grant()
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["results"]["role"], "role_a")

    def test_unknown_role_is_refused(self):
        self.assertEqual(self.grant(role="nope").status_code, 400)

    def test_revoking_is_always_possible(self):
        self.grant()
        self.assertEqual(self.grant(role=None).status_code, 200)

    def test_grant_is_audited_against_the_target(self):
        self.grant()
        entry = AuditEntry.objects.get(action="역할 부여")
        self.assertEqual((entry.target_type, entry.target_id), ("auth.User", str(self.target.pk)))


class ListQueryCountTest(APITestCase):
    def test_does_not_grow_with_the_number_of_accounts(self):
        self.client.force_authenticate(granter())

        def hit():
            with CaptureQueriesContext(connection) as q:
                self.client.get("/users/accounts/")
            return len(q)

        before = hit()
        for i in range(5):
            UserProfile.objects.create(user=account(f"bulk-{i}"), role="role_a")
        self.assertEqual(hit(), before)
