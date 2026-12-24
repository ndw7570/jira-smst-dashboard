import string

from django.core.exceptions import ValidationError
from django.utils.translation import gettext as _

SHORT_LENGTH = 8
SHORT_KINDS = 3
LONG_LENGTH = 12
LONG_KINDS = 2
HELP = "8자 이상 3가지 또는 12자 이상 2가지(대소문자, 숫자, 특수문자)"


def kinds_of(password):
    mixed_case = any(c.isupper() for c in password) and any(c.islower() for c in password)
    has_digit = any(c.isdigit() for c in password)
    has_symbol = any(c in string.punctuation for c in password)
    return sum([mixed_case, has_digit, has_symbol])


def strong_enough(password):
    kinds = kinds_of(password)
    if len(password) >= LONG_LENGTH:
        return kinds >= LONG_KINDS
    return len(password) >= SHORT_LENGTH and kinds >= SHORT_KINDS


class MixedCharacterValidator:
    def validate(self, password, user=None):
        if not strong_enough(password):
            raise ValidationError(_(HELP), code="password_not_mixed")

    def get_help_text(self):
        return _(HELP)
