from django.conf import settings
from django.core.checks import Warning, register

from sample.roles import USED_ROLES


@register()
def sample_roles_declared(app_configs, **kwargs):
    missing = [role for role in USED_ROLES if role not in settings.ROLES]
    if not missing:
        return []
    return [
        Warning(
            f"sample 이 쓰는 역할이 settings.ROLES 에 없습니다: {', '.join(missing)}",
            hint="도메인 앱은 쓰는 역할 코드를 settings.ROLES 에 등록한다",
            id="sample.W001",
        )
    ]
