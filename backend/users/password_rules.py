import string

from django.core.exceptions import ValidationError
from django.utils.translation import gettext as _


class MixedCharacterValidator:
    def validate(self, password, user=None):
        has_letter = any(c.isalpha() for c in password)
        has_digit = any(c.isdigit() for c in password)
        has_symbol = any(c in string.punctuation for c in password)
        if not (has_letter and has_digit and has_symbol):
            raise ValidationError(
                _("비밀번호는 영문, 숫자, 기호를 각각 1개 이상 포함해야 합니다."),
                code="password_not_mixed",
            )

    def get_help_text(self):
        return _("비밀번호는 영문, 숫자, 기호를 각각 1개 이상 포함해야 합니다.")
