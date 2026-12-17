from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.test import SimpleTestCase


class PasswordPolicyTest(SimpleTestCase):
    def test_eleven_characters_rejected(self):
        with self.assertRaises(ValidationError):
            validate_password("Qz7-kp2-wr9")

    def test_twelve_characters_accepted(self):
        validate_password("Qz7-kp2-wr9x")
