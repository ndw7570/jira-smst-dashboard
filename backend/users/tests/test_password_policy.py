from django.contrib.auth.password_validation import validate_password
from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.test import SimpleTestCase
from django.urls import reverse
from rest_framework.test import APITestCase

from users.models import UserProfile
from users.tests.test_tier import who

Tier = UserProfile.Tier
TEMP = "x"


class MixedCharacterRuleTest(SimpleTestCase):
    def test_eight_chars_with_all_three_kinds_pass(self):
        validate_password("Qz7-kp2w")

    def test_eight_chars_with_two_kinds_fail(self):
        for password in ("Qz7kp2wr", "qz7-kp2w", "Qz-kp!wr"):
            with self.subTest(password=password), self.assertRaises(ValidationError):
                validate_password(password)

    def test_twelve_chars_with_two_kinds_pass(self):
        for password in ("Qzkpwrx7abcd", "Qz-kpwrxabcd", "qz7-kp2wr9xa", "QZ7-KP2WR9XA"):
            with self.subTest(password=password):
                validate_password(password)

    def test_twelve_chars_with_one_kind_fail(self):
        for password in ("Qzkpwrxabcde", "qzkpwrxabcd7", "QZKPWRXABCD7", "938274615038", "-!?-!?-!?-!?"):
            with self.subTest(password=password), self.assertRaises(ValidationError):
                validate_password(password)

    def test_seven_chars_with_all_three_kinds_fail(self):
        with self.assertRaises(ValidationError):
            validate_password("Qz7-kp2")

    def test_eleven_chars_with_two_kinds_fail(self):
        with self.assertRaises(ValidationError):
            validate_password("Qz7kp2wr9xa")

    def test_help_text_is_short(self):
        from users.password_rules import MixedCharacterValidator

        self.assertEqual(MixedCharacterValidator().get_help_text(), "8자 이상 3가지 또는 12자 이상 2가지(대소문자, 숫자, 특수문자)")


class PasswordChangePolicyTest(APITestCase):
    def setUp(self):
        cache.clear()
        who("p-op", Tier.OPERATOR)
        UserProfile.objects.filter(user__username="p-op").update(must_change_password=True)
        res = self.client.post(reverse("token_obtain_pair"), {"username": "p-op", "password": TEMP}, format="json")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['results']['access']}")

    def change(self, new):
        return self.client.post(
            reverse("password-change"), {"current_password": TEMP, "new_password": new}, format="json",
        )

    def test_seven_characters_gives_400(self):
        self.assertEqual(self.change("Qz7-kp2").status_code, 400)

    def test_one_kind_gives_400(self):
        self.assertEqual(self.change("qzkpwrxabcdef").status_code, 400)

    def test_valid_password_changes(self):
        self.assertEqual(self.change("Qz7-kp2-wr9x").status_code, 200)


class TempPasswordMeetsPolicyTest(SimpleTestCase):
    def test_generated_temp_passwords_pass_the_validators(self):
        from users import provision

        for _ in range(200):
            validate_password(provision.make_temp_password())
