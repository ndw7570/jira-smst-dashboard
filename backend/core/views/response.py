from rest_framework.response import Response

from core.errors import success_code


def envelope(data, message="", many=False, status=200, meta=None) -> dict:
    code = success_code(status)
    return {
        "success": True,
        "code": code.name,
        "code_no": code.number,
        "message": message,
        "meta": meta if meta is not None else {"count": len(data) if many else 1},
        "results": data,
    }


def success_response(data, message="", many=False, status=200):
    return Response(envelope(data, message, many, status), status=status)


class EnvelopeMixin:
    def finalize_response(self, request, response, *args, **kwargs):
        data = getattr(response, "data", None)
        already = isinstance(data, dict) and "success" in data
        if 200 <= response.status_code < 300 and isinstance(data, (dict, list)) and not already:
            response.data = envelope(data, many=isinstance(data, list), status=response.status_code)
        return super().finalize_response(request, response, *args, **kwargs)
