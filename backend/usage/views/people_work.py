import re

from django.conf import settings
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.exceptions import APIException
from rest_framework.views import APIView

from core import errors
from core.views.response import success_response
from usage.roles import IsAdminOrAbove, PeopleWorkEnabled
from usage.serializers.people_work import PeopleWorkResponse, PeopleWorkTicketsResponse
from usage.services import people_tickets, people_work
from usage.services.api_time import kst_day
from usage.services.period import Period, PeriodError, parse_period
from usage.views.dashboard import InvalidPeriod

INVALID_TOOL = errors.add(
    errors.ErrorCode("INVALID_TOOL", 40008, 400, _("tool 은 all, jira, smartsheet 가운데 하나입니다.")),
)
INVALID_TICKET_QUERY = errors.add(
    errors.ErrorCode(
        "INVALID_TICKET_QUERY", 40009, 400,
        _("person 은 꼭 넣고, stage 는 todo, doing, done 가운데 하나, unit 은 j:<숫자>, page 는 1 이상 정수입니다."),
    ),
)
UNIT_PATTERN = re.compile(r"j:(\d{1,18})")
PAGE_PATTERN = re.compile(r"[1-9]\d{0,8}")
PERIOD_PARAMETERS = [
    OpenApiParameter("start", str, description="YYYY-MM-DD"),
    OpenApiParameter("end", str, description="YYYY-MM-DD"),
]


class InvalidTool(APIException):
    status_code = INVALID_TOOL.status
    error_code = INVALID_TOOL.name
    default_detail = INVALID_TOOL.message


class InvalidTicketQuery(APIException):
    status_code = INVALID_TICKET_QUERY.status
    error_code = INVALID_TICKET_QUERY.name
    default_detail = INVALID_TICKET_QUERY.message


def period_params(params) -> dict:
    return {"from": params.get("start") or params.get("from"), "to": params.get("end") or params.get("to")}


def request_period(params) -> Period:
    try:
        return parse_period(period_params(params), kst_day(timezone.now()), settings.DASHBOARD_MAX_DAYS)
    except PeriodError as error:
        raise InvalidPeriod(str(error)) from error


def ticket_query(params) -> dict:
    person = params.get("person") or ""
    stage = params.get("stage") or ""
    unit = params.get("unit") or ""
    page = params.get("page") or "1"
    unit_match = UNIT_PATTERN.fullmatch(unit)
    if not person or stage not in people_work.STAGES or (unit and unit_match is None) \
            or not PAGE_PATTERN.fullmatch(page):
        raise InvalidTicketQuery()
    return {
        "person": person,
        "stage": stage,
        "unit_id": int(unit_match.group(1)) if unit_match else None,
        "page": int(page),
    }


class PeopleWorkView(APIView):
    permission_classes = [IsAdminOrAbove, PeopleWorkEnabled]

    @extend_schema(
        parameters=[
            *PERIOD_PARAMETERS,
            OpenApiParameter("tool", str, enum=list(people_work.TOOL_CHOICES), description="기본 all"),
        ],
        responses=PeopleWorkResponse,
    )
    def get(self, request):
        period = request_period(request.query_params)
        try:
            return success_response(people_work.build(period, request.query_params.get("tool") or "all"))
        except people_work.InvalidTool as error:
            raise InvalidTool() from error


class PeopleWorkTicketsView(APIView):
    permission_classes = [IsAdminOrAbove, PeopleWorkEnabled]

    @extend_schema(
        parameters=[
            OpenApiParameter("person", str, required=True, description="people-work 의 people[].key"),
            OpenApiParameter("stage", str, required=True, enum=list(people_work.STAGES)),
            OpenApiParameter("unit", str, description="j:<id>, Jira 스페이스만"),
            *PERIOD_PARAMETERS,
            OpenApiParameter("page", int, description=f"1 부터, 기본 1, 한 쪽 {people_tickets.PAGE_SIZE}건"),
        ],
        responses=PeopleWorkTicketsResponse,
    )
    def get(self, request):
        query = ticket_query(request.query_params)
        return success_response(people_tickets.build(request_period(request.query_params), **query))
