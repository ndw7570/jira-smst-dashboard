from django.conf import settings
from django.core.checks import Error, register


@register()
def frame_settings_valid(app_configs, **kwargs):
    roles = settings.ROLES
    if isinstance(roles, dict) and all(isinstance(k, str) and isinstance(v, str) for k, v in roles.items()):
        return []
    return [Error(
        "settings.ROLES 는 {역할 코드: 이름} 문자열 사전이어야 합니다",
        id="users.E002",
    )]
