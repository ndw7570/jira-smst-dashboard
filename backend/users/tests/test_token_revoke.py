from django.core.cache import cache
from django.urls import reverse
from rest_framework.test import APITestCase

from users.models import UserProfile
from users.tests.test_tier import who

Tier = UserProfile.Tier
OLD = "x"
NEW = "Qz7-kp2-wr9x-new"


class TokenRevokeTest(APITestCase):
    def setUp(self):
        cache.clear()
        self.member = who("r-member")
        self.boss = who("r-boss", Tier.ADMIN)

    def login(self, username="r-member", password=OLD):
        res = self.client.post(reverse("token_obtain_pair"), {"username": username, "password": password}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        return res.data["results"]

    def me(self, access):
        self.client.force_authenticate(user=None)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        status = self.client.get(reverse("me")).status_code
        self.client.credentials()
        return status

    def refresh(self, token):
        self.client.credentials()
        return self.client.post(reverse("token_refresh"), {"refresh": token}, format="json")

    def change_password(self, access):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        res = self.client.post(reverse("password-change"), {"current_password": OLD, "new_password": NEW}, format="json")
        self.client.credentials()
        self.assertEqual(res.status_code, 200, res.data)
        return res.data["results"]

    def test_old_access_dies_after_own_password_change(self):
        tokens = self.login()
        self.change_password(tokens["access"])
        self.assertEqual(self.me(tokens["access"]), 401)

    def test_old_refresh_dies_after_own_password_change(self):
        tokens = self.login()
        self.change_password(tokens["access"])
        self.assertEqual(self.refresh(tokens["refresh"]).status_code, 401)

    def test_password_change_hands_back_working_tokens(self):
        tokens = self.login()
        fresh = self.change_password(tokens["access"])
        self.assertEqual(self.me(fresh["access"]), 200)
        self.assertEqual(self.refresh(fresh["refresh"]).status_code, 200)

    def test_admin_reset_kills_existing_tokens(self):
        tokens = self.login()
        self.client.force_authenticate(self.boss)
        self.assertEqual(self.client.post(f"/users/accounts/{self.member.pk}/password/reset/").status_code, 200)
        self.assertEqual(self.me(tokens["access"]), 401)
        self.assertEqual(self.refresh(tokens["refresh"]).status_code, 401)

    def test_locked_account_cannot_refresh(self):
        tokens = self.login()
        self.member.is_active = False
        self.member.save(update_fields=["is_active"])
        self.assertEqual(self.refresh(tokens["refresh"]).status_code, 401)

    def test_logout_kills_refresh(self):
        tokens = self.login()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
        res = self.client.post(reverse("logout"), {"refresh": tokens["refresh"]}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(self.refresh(tokens["refresh"]).status_code, 401)

    def test_cannot_logout_someone_else(self):
        theirs = self.login()
        mine = self.login("r-boss")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {mine['access']}")
        res = self.client.post(reverse("logout"), {"refresh": theirs["refresh"]}, format="json")
        self.assertEqual(res.status_code, 403)
        self.assertEqual(self.refresh(theirs["refresh"]).status_code, 200)
