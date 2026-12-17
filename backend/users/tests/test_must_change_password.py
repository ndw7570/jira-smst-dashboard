from django.core.cache import cache
from django.urls import reverse
from rest_framework.test import APITestCase

from users.models import UserProfile
from users.tests.test_tier import who

Tier = UserProfile.Tier
TEMP = "x"
NEW = "Qz7-kp2-wr9x-new"


class TempPasswordGateTest(APITestCase):
    def setUp(self):
        cache.clear()
        self.admin = who("g-admin", Tier.ADMIN)
        UserProfile.objects.filter(user=self.admin).update(must_change_password=True)
        res = self.client.post(reverse("token_obtain_pair"), {"username": "g-admin", "password": TEMP}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        self.tokens = res.data["results"]

    def call(self, method, name, access=None, **body):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access or self.tokens['access']}")
        return getattr(self.client, method)(reverse(name), body or None, format="json")

    def test_other_api_is_blocked_until_password_changes(self):
        res = self.call("get", "accounts")
        self.assertEqual(res.status_code, 403)
        self.assertEqual(res.data["code"], "PASSWORD_CHANGE_REQUIRED")

    def test_me_password_change_and_logout_stay_open(self):
        self.assertEqual(self.call("get", "me").status_code, 200)
        self.assertEqual(self.call("post", "logout", refresh=self.tokens["refresh"]).status_code, 200)

    def test_after_change_everything_opens(self):
        res = self.call("post", "password-change", current_password=TEMP, new_password=NEW)
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(self.call("get", "accounts", access=res.data["results"]["access"]).status_code, 200)
