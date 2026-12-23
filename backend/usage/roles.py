import ipaddress

from django.conf import settings
from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import APIException
from rest_framework.permissions import BasePermission

from core import errors
from core.net import client_ip
from users import tier


class IsOperatorOrAbove(BasePermission):
    message = "운영자 이상만 볼 수 있습니다."

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        if user is None or not user.is_authenticated:
            return False
        return tier.at_least(user, tier.Tier.OPERATOR)


class IsAdminOrAbove(BasePermission):
    message = "관리자 이상만 볼 수 있습니다."

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        if user is None or not user.is_authenticated:
            return False
        return tier.at_least(user, tier.Tier.ADMIN)


class IsSystemAdmin(BasePermission):
    message = "시스템 관리자만 할 수 있습니다."

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        if user is None or not user.is_authenticated:
            return False
        return tier.tier_of(user) == tier.Tier.SYSTEM_ADMIN


TV_DISABLED = errors.add(errors.ErrorCode("TV_DISABLED", 40404, 404, _("찾을 수 없습니다.")))
TV_FORBIDDEN = errors.add(errors.ErrorCode("TV_FORBIDDEN", 40306, 403, _("사내망에서만 볼 수 있습니다.")))


class TvDisabled(APIException):
    status_code = TV_DISABLED.status
    error_code = TV_DISABLED.name
    default_detail = TV_DISABLED.message


class TvForbidden(APIException):
    status_code = TV_FORBIDDEN.status
    error_code = TV_FORBIDDEN.name
    default_detail = TV_FORBIDDEN.message


def inside(ip_text: str, networks) -> bool:
    try:
        ip = ipaddress.ip_address(ip_text.strip())
    except ValueError:
        return False
    return any(ip in ipaddress.ip_network(net) for net in networks)


class TvEnabled(BasePermission):
    def has_permission(self, request, view) -> bool:
        if not settings.TV_ENABLED:
            raise TvDisabled()
        return True


class TvNetworkOnly(BasePermission):
    def has_permission(self, request, view) -> bool:
        if not inside(client_ip(request), settings.TV_ALLOWED_NETS):
            raise TvForbidden()
        return True


PEOPLE_WORK_DISABLED = errors.add(
    errors.ErrorCode("people_work_disabled", 40307, 403, _("사람별 업무가 꺼져 있습니다.")),
)


class PeopleWorkDisabled(APIException):
    status_code = PEOPLE_WORK_DISABLED.status
    error_code = PEOPLE_WORK_DISABLED.name
    default_detail = PEOPLE_WORK_DISABLED.message


class PeopleWorkEnabled(BasePermission):
    def has_permission(self, request, view) -> bool:
        if not settings.PEOPLE_WORK_ENABLED:
            raise PeopleWorkDisabled()
        return True
