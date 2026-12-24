import string

from django.core.exceptions import ValidationError
from django.utils.translation import gettext as _

KINDS_NEEDED = 2
HELP = "12자 이상, 대소문자 숫자 특수문자 중 2가지"


def kinds_of(password):
    mixed_case = any(c.isupper() for c in password) and any(c.islower() for c in password)
    has_digit = any(c.isdigit() for c in password)
    has_symbol = any(c in string.punctuation for c in password)
    return sum([mixed_case, has_digit, has_symbol])


class MixedCharacterValidator:
    def validate(self, password, user=None):
        if kinds_of(password) < KINDS_NEEDED:
            raise ValidationError(_(HELP), code="password_not_mixed")

    def get_help_text(self):
        return _(HELP)
