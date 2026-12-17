import re
import time

import requests

TIMEOUT_SEC = 30
MAX_RATE_RETRIES = 3
DEFAULT_RETRY_AFTER_SEC = 2
MAX_RETRY_AFTER_SEC = 60
NUMERIC_SEGMENT = re.compile(r"(?<!/api)/\d+")


class ApiCallError(Exception):
    def __init__(self, status, method, endpoint, kind=None):
        endpoint = NUMERIC_SEGMENT.sub("/{id}", endpoint)
        self.status = status
        self.method = method
        self.endpoint = endpoint
        label = f"HTTP {status}" if status is not None else kind
        super().__init__(f"{label} {method} {endpoint}")


def retry_after_seconds(reply):
    raw = reply.headers.get("Retry-After")
    try:
        seconds = int(raw)
    except (TypeError, ValueError):
        return DEFAULT_RETRY_AFTER_SEC
    return min(max(seconds, 0), MAX_RETRY_AFTER_SEC)


class Http:
    def __init__(self, base_url, auth_headers, sleep=time.sleep):
        self.base_url = base_url
        self.auth_headers = auth_headers
        self.sleep = sleep
        self.calls = 0

    def get(self, path, params):
        return self.send("GET", path, params=params)

    def post(self, path, json):
        return self.send("POST", path, body=json)

    def send(self, method, path, params=None, body=None):
        retries = 0
        while True:
            reply = self.attempt(method, path, params, body)
            if reply.status_code == 429 and retries < MAX_RATE_RETRIES:
                retries += 1
                self.sleep(retry_after_seconds(reply))
                continue
            if reply.status_code >= 400:
                raise ApiCallError(reply.status_code, method, path)
            try:
                return reply.json()
            except ValueError:
                raise ApiCallError(None, method, path, kind="BAD_JSON") from None

    def attempt(self, method, path, params, body):
        self.calls += 1
        try:
            return requests.request(
                method,
                self.base_url + path,
                headers=self.auth_headers,
                params=params,
                json=body,
                timeout=TIMEOUT_SEC,
            )
        except requests.Timeout:
            raise ApiCallError(None, method, path, kind="TIMEOUT") from None
        except requests.RequestException:
            raise ApiCallError(None, method, path, kind="NETWORK") from None
