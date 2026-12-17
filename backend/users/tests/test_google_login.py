import logging
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import IntegrityError
from google.auth.exceptions import TransportError
from django.test import override_settings
from rest_framework.test import APIClient, APITestCase

from users.models import UserProfile
from users.tests.test_tier import who

User = get_user_model()
Tier = UserProfile.Tier
URL = "/users/auth/google/"
DASHBOARD = "/api/usage/dashboard/"
VERIFY = "google.oauth2.id_token.verify_oauth2_token"
CREDENTIAL = "eyJhbGciOi.SECRET-CREDENTIAL-BODY.signature"
DOMAIN = "interx.example"


def claims(**over):
    base = {
        "iss": "https://accounts.google.com",
        "email": "Kim@interx.example",
        "email_verified": True,
        "hd": DOMAIN,
    }
    return {**base, **over}


@override_settings(GOOGLE_CLIENT_ID="client-id", GOOGLE_ALLOWED_DOMAIN=DOMAIN)
class GoogleLoginTest(APITestCase):
    def setUp(self):
        cache.clear()

    def login(self, payload=None, **kw):
        if "side_effect" not in kw:
            kw["return_value"] = claims() if payload is None else payload
        with mock.patch(VERIFY, **kw) as verify:
            res = self.client.post(URL, {"credential": CREDENTIAL}, format="json")
        self.verify = verify
        return res

    def test_first_login_creates_one_ordinary_account(self):
        res = self.login()
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(set(res.data["results"]), {"access", "refresh"})
        user = User.objects.get(username="kim@interx.example")
        self.assertFalse(user.has_usable_password())
        self.assertEqual(user.email, "kim@interx.example")
        self.assertEqual(user.profile.tier, Tier.USER)
        self.assertFalse(user.profile.must_change_password)

    def test_verify_is_called_with_client_id(self):
        self.login()
        args = self.verify.call_args.args
        self.assertEqual(args[0], CREDENTIAL)
        self.assertEqual(args[2], "client-id")

    def test_second_login_keeps_account_count(self):
        self.login()
        self.login()
        self.assertEqual(User.objects.count(), 1)

    def test_existing_id_account_with_same_email_is_used(self):
        existing = who("kim-id", Tier.OPERATOR)
        User.objects.filter(pk=existing.pk).update(email="kim@interx.example")
        before = User.objects.get(pk=existing.pk).password
        res = self.login()
        self.assertEqual(res.status_code, 200)
        self.assertEqual(User.objects.count(), 1)
        self.assertEqual(User.objects.get(pk=existing.pk).password, before)

    def test_issuer_without_scheme_is_accepted(self):
        self.assertEqual(self.login(claims(iss="accounts.google.com")).status_code, 200)

    def test_signature_failure_gives_401_and_no_account(self):
        res = self.login(side_effect=ValueError("bad"))
        self.assertEqual(res.status_code, 401)
        self.assertEqual(res.data["code"], "GOOGLE_TOKEN_INVALID")
        self.assertEqual(User.objects.count(), 0)

    def test_wrong_issuer_gives_401(self):
        res = self.login(claims(iss="https://evil.example"))
        self.assertEqual((res.status_code, res.data["code"]), (401, "GOOGLE_TOKEN_INVALID"))

    def test_unverified_email_gives_401(self):
        res = self.login(claims(email_verified=False))
        self.assertEqual((res.status_code, res.data["code"]), (401, "GOOGLE_TOKEN_INVALID"))
        self.assertEqual(User.objects.count(), 0)

    def test_other_domain_gives_403(self):
        res = self.login(claims(hd="other.example"))
        self.assertEqual((res.status_code, res.data["code"]), (403, "DOMAIN_NOT_ALLOWED"))
        self.assertEqual(User.objects.count(), 0)

    def test_missing_hd_gives_403(self):
        payload = claims()
        del payload["hd"]
        self.assertEqual(self.login(payload).status_code, 403)

    def test_locked_account_gives_403(self):
        locked = who("kim-locked", active=False)
        User.objects.filter(pk=locked.pk).update(email="kim@interx.example")
        res = self.login()
        self.assertEqual((res.status_code, res.data["code"]), (403, "ACCOUNT_LOCKED"))

    def test_username_only_match_is_refused_without_changes(self):
        admin = User.objects.create_superuser(username="kim@interx.example", password="x")
        before = User.objects.get(pk=admin.pk).password
        with self.assertLogs("users.google_login", "WARNING") as captured:
            res = self.login()
        self.assertEqual((res.status_code, res.data["code"]), (409, "GOOGLE_ACCOUNT_CONFLICT"))
        self.assertEqual(User.objects.count(), 1)
        self.assertEqual(User.objects.get(pk=admin.pk).password, before)
        self.assertIn(str(admin.pk), "|".join(captured.output))
        self.assertNotIn("kim@", "|".join(captured.output))

    def test_duplicate_email_is_refused_and_pks_logged(self):
        first, second = who("dup-1"), who("dup-2")
        User.objects.filter(pk__in=[first.pk, second.pk]).update(email="kim@interx.example")
        with self.assertLogs("users.google_login", "WARNING") as captured:
            res = self.login()
        self.assertEqual((res.status_code, res.data["code"]), (409, "GOOGLE_ACCOUNT_CONFLICT"))
        self.assertIn(f"[{first.pk}, {second.pk}]", "|".join(captured.output))

    def test_transport_error_gives_503_and_logs_class_name_only(self):
        with self.assertLogs("users.google_login", "ERROR") as captured:
            res = self.login(side_effect=TransportError(CREDENTIAL))
        self.assertEqual((res.status_code, res.data["code"]), (503, "GOOGLE_UNAVAILABLE"))
        self.assertIn("TransportError", "|".join(captured.output))
        self.assertNotIn(CREDENTIAL, "|".join(captured.output))
        self.assertEqual(User.objects.count(), 0)

    def test_create_race_uses_the_account_made_meanwhile(self):
        winner = who("race-winner")
        User.objects.filter(pk=winner.pk).update(email="kim@interx.example")
        with mock.patch("users.google_login._by_email", side_effect=[[], [winner]]),                 mock.patch("users.google_login._create", side_effect=IntegrityError("dup")):
            res = self.login()
        self.assertEqual(res.status_code, 200, res.data)

    def test_create_race_with_ambiguous_result_gives_409(self):
        a, b = who("race-a"), who("race-b")
        with mock.patch("users.google_login._by_email", side_effect=[[], [a, b]]),                 mock.patch("users.google_login._create", side_effect=IntegrityError("dup")):
            res = self.login()
        self.assertEqual((res.status_code, res.data["code"]), (409, "GOOGLE_ACCOUNT_CONFLICT"))

    def test_missing_credential_gives_400(self):
        self.assertEqual(self.client.post(URL, {}, format="json").status_code, 400)

    def test_sixth_attempt_in_a_minute_gives_429(self):
        statuses = [self.login().status_code for _ in range(6)]
        self.assertEqual(statuses[:5], [200] * 5)
        self.assertEqual(statuses[5], 429)

    def test_credential_and_jwt_never_reach_logs(self):
        with self.assertLogs(level=logging.DEBUG) as captured:
            logging.getLogger("probe").debug("start")
            res = self.login()
            self.login(side_effect=ValueError(CREDENTIAL))
        text = "\n".join(captured.output)
        self.assertNotIn(CREDENTIAL, text)
        self.assertNotIn("SECRET-CREDENTIAL-BODY", text)
        self.assertNotIn(res.data["results"]["access"], text)
        self.assertNotIn(res.data["results"]["refresh"], text)


class GoogleLoginDisabledTest(APITestCase):
    def setUp(self):
        cache.clear()

    def post(self):
        with mock.patch(VERIFY) as verify:
            res = self.client.post(URL, {"credential": CREDENTIAL}, format="json")
        verify.assert_not_called()
        return res

    @override_settings(GOOGLE_CLIENT_ID="", GOOGLE_ALLOWED_DOMAIN="")
    def test_empty_settings_give_404(self):
        res = self.post()
        self.assertEqual((res.status_code, res.data["code"]), (404, "GOOGLE_LOGIN_DISABLED"))

    @override_settings(GOOGLE_CLIENT_ID="client-id", GOOGLE_ALLOWED_DOMAIN="")
    def test_missing_domain_alone_also_disables(self):
        self.assertEqual(self.post().status_code, 404)


@override_settings(GOOGLE_CLIENT_ID="client-id", GOOGLE_ALLOWED_DOMAIN=DOMAIN)
class GoogleAccountDashboardTest(APITestCase):
    def setUp(self):
        cache.clear()

    def test_new_google_account_is_403_until_raised_to_operator(self):
        with mock.patch(VERIFY, return_value=claims()):
            res = self.client.post(URL, {"credential": CREDENTIAL}, format="json")
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['results']['access']}")
        self.assertEqual(client.get(DASHBOARD).status_code, 403)
