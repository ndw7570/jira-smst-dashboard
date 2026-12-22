from datetime import timedelta
from unittest import mock

from django.core.cache import cache
from django.db import IntegrityError, connection, transaction
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from users import login_log
from users.models import LoginEvent, UserProfile
from users.tests.test_tier import who

Tier = UserProfile.Tier
LOGIN = "/users/auth/login/"
GOOGLE = "/users/auth/google/"
VERIFY = "google.oauth2.id_token.verify_oauth2_token"
SECRET = "Pw-SYNTHETIC-never-stored-91"
CREDENTIAL = "eyJhbGciOi.SECRET-CREDENTIAL-BODY.signature"
DOMAIN = "corp.example"
SYNTHETIC_IP = "192.0.2.10"
CHROME_WINDOWS = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)


def google_claims(email="Synth.Kim@corp.example"):
    return {"iss": "https://accounts.google.com", "email": email, "email_verified": True, "hd": DOMAIN}


def every_stored_text():
    with connection.cursor() as cursor:
        cursor.execute("SELECT * FROM login_event")
        return " ".join(str(value) for row in cursor.fetchall() for value in row)


class PasswordLoginEventTest(APITestCase):
    def setUp(self):
        cache.clear()
        self.admin = who("synth-admin", Tier.ADMIN)
        self.admin.set_password(SECRET)
        self.admin.save()

    def login(self, username, password=SECRET, **headers):
        extra = {"HTTP_USER_AGENT": CHROME_WINDOWS, "REMOTE_ADDR": SYNTHETIC_IP, **headers}
        return self.client.post(LOGIN, {"username": username, "password": password}, format="json", **extra)

    def test_success_row(self):
        res = self.login("synth-admin")
        self.assertEqual(res.status_code, 200, res.content)
        event = LoginEvent.objects.get()
        self.assertEqual(
            (event.login_id, event.user_id, event.result, event.fail_reason, event.method, event.ip, event.device,
             event.role, event.temp_password),
            ("synth-admin", self.admin.pk, "ok", None, "password", SYNTHETIC_IP, "Chrome, Windows", "admin", False),
        )
        self.assertEqual(event.user_agent, CHROME_WINDOWS)
        self.assertLess(abs((timezone.now() - event.at).total_seconds()), 60)

    def test_password_and_tokens_are_never_stored(self):
        res = self.login("synth-admin")
        stored = every_stored_text()
        self.assertNotIn(SECRET, stored)
        self.assertNotIn(res.json()["results"]["access"], stored)
        self.assertNotIn(res.json()["results"]["refresh"], stored)

    def test_temp_password_success_is_marked(self):
        UserProfile.objects.filter(user=self.admin).update(must_change_password=True)
        self.login("synth-admin")
        self.assertTrue(LoginEvent.objects.get().temp_password)

    def test_wrong_password_row_keeps_id_but_never_password(self):
        res = self.login("synth-admin", password=SECRET + "-wrong")
        self.assertEqual(res.status_code, 401)
        event = LoginEvent.objects.get()
        self.assertEqual(
            (event.login_id, event.user_id, event.result, event.fail_reason, event.role),
            ("synth-admin", self.admin.pk, "fail", "bad_password", None),
        )
        self.assertNotIn(SECRET, every_stored_text())

    def test_unknown_id_row(self):
        self.assertEqual(self.login("synth-nobody").status_code, 401)
        event = LoginEvent.objects.get()
        self.assertEqual(
            (event.login_id, event.user_id, event.result, event.fail_reason), ("synth-nobody", None, "fail", "no_user"),
        )

    def test_locked_account_row(self):
        self.admin.is_active = False
        self.admin.save()
        self.login("synth-admin")
        event = LoginEvent.objects.get()
        self.assertEqual((event.user_id, event.fail_reason), (self.admin.pk, "locked"))

    def test_expired_temp_password_row(self):
        UserProfile.objects.filter(user=self.admin).update(
            must_change_password=True, temp_password_expires_at=timezone.now() - timedelta(days=1),
        )
        res = self.login("synth-admin")
        self.assertEqual(res.status_code, 401)
        event = LoginEvent.objects.get()
        self.assertEqual((event.result, event.fail_reason, event.user_id), ("fail", "expired", self.admin.pk))

    def test_throttled_attempt_row(self):
        for _ in range(5):
            self.login("synth-admin", password="wrong")
        res = self.login("synth-admin", password="wrong")
        self.assertEqual(res.status_code, 429)
        last = LoginEvent.objects.order_by("-id").first()
        self.assertEqual((last.result, last.fail_reason, last.login_id), ("fail", "throttled", "synth-admin"))
        self.assertEqual(LoginEvent.objects.count(), 6)

    def test_long_values_are_cut_to_column_size(self):
        self.login("x" * 400, HTTP_USER_AGENT="A" * 500)
        event = LoginEvent.objects.get()
        self.assertEqual((len(event.login_id), len(event.user_agent)), (150, 300))

    def test_missing_user_agent_leaves_device_empty(self):
        self.client.post(LOGIN, {"username": "synth-admin", "password": SECRET}, format="json")
        event = LoginEvent.objects.get()
        self.assertEqual((event.user_agent, event.device), (None, None))

    @override_settings(LOGIN_LOG_KEEP_DAYS=0)
    def test_keep_days_zero_writes_nothing(self):
        self.assertEqual(self.login("synth-admin").status_code, 200)
        self.login("synth-nobody")
        self.assertFalse(LoginEvent.objects.exists())


@override_settings(GOOGLE_CLIENT_ID="client-id", GOOGLE_ALLOWED_DOMAIN=DOMAIN)
class GoogleLoginEventTest(APITestCase):
    def setUp(self):
        cache.clear()

    def login(self, **kw):
        if "side_effect" not in kw:
            kw.setdefault("return_value", google_claims())
        with mock.patch(VERIFY, **kw):
            return self.client.post(
                GOOGLE, {"credential": CREDENTIAL}, format="json", HTTP_USER_AGENT=CHROME_WINDOWS,
                REMOTE_ADDR=SYNTHETIC_IP,
            )

    def test_success_row(self):
        self.assertEqual(self.login().status_code, 200)
        event = LoginEvent.objects.get()
        self.assertEqual(
            (event.login_id, event.result, event.method, event.role, event.ip, event.user.username),
            ("synth.kim@corp.example", "ok", "google", "user", SYNTHETIC_IP, "synth.kim@corp.example"),
        )
        self.assertNotIn("SECRET-CREDENTIAL", every_stored_text())

    def test_invalid_token_row(self):
        self.assertEqual(self.login(side_effect=ValueError("bad")).status_code, 401)
        event = LoginEvent.objects.get()
        self.assertEqual(
            (event.login_id, event.result, event.fail_reason, event.method), ("", "fail", "google_denied", "google"),
        )
        self.assertNotIn("SECRET-CREDENTIAL", every_stored_text())

    def test_locked_google_account_row(self):
        user = who("synth.kim@corp.example", Tier.USER, active=False)
        user.email = "synth.kim@corp.example"
        user.save()
        self.assertEqual(self.login().status_code, 403)
        event = LoginEvent.objects.get()
        self.assertEqual(
            (event.login_id, event.user_id, event.fail_reason), ("synth.kim@corp.example", user.pk, "locked"),
        )

    @override_settings(GOOGLE_CLIENT_ID="")
    def test_google_off_row(self):
        self.assertEqual(self.login().status_code, 404)
        self.assertEqual(LoginEvent.objects.get().fail_reason, "google_off")

    @override_settings(LOGIN_LOG_KEEP_DAYS=0)
    def test_keep_days_zero_writes_nothing(self):
        self.assertEqual(self.login().status_code, 200)
        self.assertFalse(LoginEvent.objects.exists())


class DeviceTest(APITestCase):
    def test_device_summaries(self):
        cases = {
            CHROME_WINDOWS: "Chrome, Windows",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 "
            "Safari/537.36 Edg/131.0": "Edge, Windows",
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 "
            "Safari/605.1.15": "Safari, macOS",
            "Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0": "Firefox, Linux",
            "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) "
            "Version/17.5 Mobile/15E148 Safari/604.1": "Safari, iOS",
            "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile "
            "Safari/537.36": "Chrome, Android",
            "curl/8.4.0": "기타",
        }
        for agent, device in cases.items():
            self.assertEqual(login_log.device_of(agent), device, agent)
        self.assertIsNone(login_log.device_of(""))


class PruneTest(APITestCase):
    def add(self, days_ago):
        return LoginEvent.objects.create(
            at=timezone.now() - timedelta(days=days_ago), login_id="synth-u", result="ok", method="password",
        )

    @override_settings(LOGIN_LOG_KEEP_DAYS=30)
    def test_rows_past_keep_days_are_removed(self):
        self.add(31)
        kept = self.add(29)
        self.assertEqual(login_log.prune(timezone.now()), 1)
        self.assertEqual(list(LoginEvent.objects.values_list("id", flat=True)), [kept.id])

    @override_settings(LOGIN_LOG_KEEP_DAYS=0)
    def test_zero_leaves_rows_alone(self):
        self.add(400)
        self.assertEqual(login_log.prune(timezone.now()), 0)
        self.assertEqual(LoginEvent.objects.count(), 1)

    def test_rejects_unknown_codes(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            LoginEvent.objects.create(at=timezone.now(), login_id="u", result="maybe", method="password")
        with self.assertRaises(IntegrityError), transaction.atomic():
            LoginEvent.objects.create(at=timezone.now(), login_id="u", result="fail", fail_reason="x", method="password")
        with self.assertRaises(IntegrityError), transaction.atomic():
            LoginEvent.objects.create(at=timezone.now(), login_id="u", result="ok", method="sms")
        self.assertEqual(LoginEvent._meta.db_table, "login_event")
