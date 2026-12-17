import logging
import re
import uuid

from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import ProtectedError
from django.http import Http404
from rest_framework import exceptions as drf
from rest_framework.views import exception_handler as drf_exception_handler, set_rollback
from rest_framework.renderers import JSONRenderer
from rest_framework.response import Response
from rest_framework_simplejwt.exceptions import InvalidToken

from core.errors import CODES, ErrorCode

logger = logging.getLogger("core.errors")

REQUEST_ID_HEADER = "HTTP_X_REQUEST_ID"
SAFE_REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{1,100}$")

BY_CLASS = (
    (InvalidToken, "TOKEN_INVALID"),
    (drf.NotAuthenticated, "AUTH_REQUIRED"),
    (drf.AuthenticationFailed, "AUTH_FAILED"),
    (drf.PermissionDenied, "PERMISSION_DENIED"),
    (drf.ValidationError, "VALIDATION_FAILED"),
    (drf.ParseError, "VALIDATION_FAILED"),
    (drf.NotFound, "NOT_FOUND"),
    (drf.MethodNotAllowed, "METHOD_NOT_ALLOWED"),
    (drf.NotAcceptable, "NOT_ACCEPTABLE"),
    (drf.UnsupportedMediaType, "UNSUPPORTED_MEDIA_TYPE"),
    (drf.Throttled, "RATE_LIMITED"),
)


def request_id_of(request) -> str:
    raw = getattr(request, "META", {}).get(REQUEST_ID_HEADER, "")
    if raw and SAFE_REQUEST_ID.match(raw):
        return raw
    if not hasattr(request, "_frame_request_id"):
        request._frame_request_id = uuid.uuid4().hex
    return request._frame_request_id


def error_body(code: ErrorCode, request, message=None, errors=None) -> dict:
    return {
        "success": False,
        "code": code.name,
        "code_no": code.number,
        "message": str(message or code.message),
        "errors": errors or [],
        "request_id": request_id_of(request),
    }


def _leaf_codes(codes) -> set:
    if isinstance(codes, dict):
        return set().union(*(_leaf_codes(v) for v in codes.values())) if codes else set()
    if isinstance(codes, list):
        return set().union(*(_leaf_codes(v) for v in codes)) if codes else set()
    return {codes}


def resolve(exc: drf.APIException) -> ErrorCode:
    named = getattr(exc, "error_code", None)
    if named:
        return CODES[named]
    leaves = {str(c).upper() for c in _leaf_codes(exc.get_codes())}
    if len(leaves) == 1 and next(iter(leaves)) in CODES:
        named_by_leaf = CODES[next(iter(leaves))]
        if named_by_leaf.status == exc.status_code:
            return named_by_leaf
    for cls, name in BY_CLASS:
        if isinstance(exc, cls):
            return CODES[name]
    same_status = [c for c in CODES.values() if c.status == exc.status_code]
    return same_status[0] if same_status else CODES["SERVER_ERROR"]


def _flatten(detail, field=None) -> list[dict]:
    if isinstance(detail, dict):
        rows = []
        for key, value in detail.items():
            name = None if key == "non_field_errors" else (f"{field}.{key}" if field else str(key))
            rows.extend(_flatten(value, name))
        return rows
    if isinstance(detail, list):
        rows = []
        for value in detail:
            rows.extend(_flatten(value, field))
        return rows
    return [{"field": field, "code": getattr(detail, "code", "invalid"), "message": str(detail)}]


def _message(exc: drf.APIException, code: ErrorCode):
    if isinstance(exc, drf.ValidationError) or not isinstance(exc.detail, str):
        return code.message
    if str(exc.detail) == str(exc.default_detail):
        return code.message
    return exc.detail


class InUse(drf.APIException):
    status_code = 409
    error_code = "IN_USE"
    default_detail = "사용 중이라 할 수 없습니다."


def frame_exception_handler(exc, context):
    request = context.get("request")
    if isinstance(exc, ProtectedError):
        exc = InUse(exc.args[0] if exc.args else None)
    elif isinstance(exc, DjangoValidationError):
        exc = drf.ValidationError(exc.message_dict if hasattr(exc, "error_dict") else exc.messages)
    if request is not None:
        request.accepted_renderer = JSONRenderer()
        request.accepted_media_type = JSONRenderer.media_type
    response = drf_exception_handler(exc, context)
    if response is None:
        logger.exception("처리하지 못한 예외 request_id=%s", request_id_of(request))
        set_rollback()
        response = Response(error_body(CODES["SERVER_ERROR"], request), status=500)
        response["X-Request-ID"] = request_id_of(request)
        return response

    exc = exc if isinstance(exc, drf.APIException) else _as_api_exception(exc)
    code = resolve(exc)
    errors = _flatten(exc.detail) if isinstance(exc, drf.ValidationError) else []
    response.data = error_body(code, request, _message(exc, code), errors)
    response["X-Request-ID"] = request_id_of(request)
    return response


def _as_api_exception(exc):
    if isinstance(exc, Http404):
        return drf.NotFound()
    if isinstance(exc, DjangoPermissionDenied):
        return drf.PermissionDenied()
    return drf.APIException()
