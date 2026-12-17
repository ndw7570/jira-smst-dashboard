from unittest import mock

from django.core.cache import cache
from django.test import SimpleTestCase
from django.urls import reverse
from django.utils.functional import Promise
from rest_framework_simplejwt.tokens import AccessToken

from core import errors
from core.text import josa
from sample.tests.helpers import SampleCase, person
from users import provision

ITEMS = "/api/sample/items/"


class SuccessShapeTest(SampleCase):
    def assertEnvelope(self, body, code, code_no):
        self.assertIs(body["success"], True)
        self.assertEqual(body["code"], code)
        self.assertEqual(body["code_no"], code_no)
        self.assertIn("message", body)
        self.assertIn("meta", body)
        self.assertIn("results", body)

    def test_paginated_list(self):
        self.assertEnvelope(self.as_user(self.reader).get(ITEMS).json(), "OK", 20000)

    def test_unpaginated_list(self):
        body = self.as_user(self.reader).get(f"{ITEMS}?no_page=1").json()

        self.assertEnvelope(body, "OK", 20000)
        self.assertIsInstance(body["results"], list)

    def test_create(self):
        res = self.as_user(self.editor).post(ITEMS, {"title": "새", "category": self.category.pk}, format="json")

        self.assertEqual(res.status_code, 201)
        self.assertEnvelope(res.json(), "CREATED", 20100)

    def test_login(self):
        provision_user = person("login-user")
        provision_user.set_password("Login!pass2026x")
        provision_user.save()

        body = self.client.post(
            reverse("token_obtain_pair"), {"username": "login-user", "password": "Login!pass2026x"}, format="json",
        ).json()

        self.assertEnvelope(body, "OK", 20000)
        self.assertIn("access", body["results"])


class ErrorShapeTest(SampleCase):
    def assertError(self, res, status, code, code_no):
        body = res.json()
        self.assertEqual(res.status_code, status, body)
        self.assertIs(body["success"], False)
        self.assertEqual(body["code"], code)
        self.assertEqual(body["code_no"], code_no)
        self.assertTrue(body["message"])
        self.assertIsInstance(body["errors"], list)
        self.assertTrue(body["request_id"])
        return body

    def test_validation(self):
        res = self.as_user(self.editor).post(ITEMS, {"category": self.category.pk}, format="json")

        body = self.assertError(res, 400, "VALIDATION_FAILED", 40001)
        self.assertIn("title", [e["field"] for e in body["errors"]])
        self.assertTrue(all({"field", "code", "message"} <= set(e) for e in body["errors"]))

    def test_unknown_query_param(self):
        self.assertError(self.as_user(self.reader).get(f"{ITEMS}?nope=1"), 400, "UNKNOWN_QUERY_PARAM", 40002)

    def test_bad_filter_value(self):
        body = self.assertError(self.as_user(self.reader).get(f"{ITEMS}?category=abc"), 400, "INVALID_FILTER_VALUE", 40003)
        self.assertEqual(body["errors"][0]["field"], "category")

    def test_anonymous(self):
        self.assertError(self.client.get(ITEMS), 401, "AUTH_REQUIRED", 40101)

    def test_bad_token(self):
        self.client.credentials(HTTP_AUTHORIZATION="Bearer not-a-token")

        self.assertError(self.client.get(ITEMS), 401, "TOKEN_INVALID", 40103)

    def test_expired_temp_password(self):
        user, _ = provision.create_account(login_id="exp@example.com", role="role_a")
        user.profile.temp_password_expires_at = "2000-01-01T00:00:00Z"
        user.profile.save(update_fields=["temp_password_expires_at"])
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(user)}")

        self.assertError(self.client.get("/users/me/"), 401, "TEMP_PASSWORD_EXPIRED", 40104)

    def test_permission(self):
        res = self.as_user(self.reader).post(ITEMS, {"title": "x", "category": self.category.pk}, format="json")

        self.assertError(res, 403, "PERMISSION_DENIED", 40301)

    def test_password_change_required(self):
        user, _ = provision.create_account(login_id="temp@example.com", role="role_a")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(user)}")

        self.assertError(self.client.get(ITEMS), 403, "PASSWORD_CHANGE_REQUIRED", 40302)

    def test_system_admin_readonly(self):
        master = person("ro-master", tier="master")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(master)}")

        self.assertError(self.client.post(ITEMS, {}, format="json"), 403, "SYSTEM_ADMIN_READONLY", 40303)

    def test_not_found(self):
        self.assertError(self.as_user(self.reader).get(f"{ITEMS}999999/"), 404, "NOT_FOUND", 40401)

    def test_method_not_allowed(self):
        self.assertError(self.as_user(self.admin).put("/users/me/", {}, format="json"), 405, "METHOD_NOT_ALLOWED", 40501)

    def test_state_conflict(self):
        target = person("cf-target", "role_a")

        res = self.as_user(self.admin).patch(f"/users/accounts/{target.pk}/tier/", {"tier": "user"}, format="json")

        self.assertError(res, 409, "STATE_CONFLICT", 40901)

    def test_rate_limited(self):
        cache.clear()
        for _ in range(5):
            self.client.post(reverse("token_obtain_pair"), {"username": "x", "password": "y"}, format="json")

        res = self.client.post(reverse("token_obtain_pair"), {"username": "x", "password": "y"}, format="json")

        self.assertError(res, 429, "RATE_LIMITED", 42901)
        cache.clear()

    def test_server_error_hides_details(self):
        with mock.patch("sample.views.item.ItemViewSet.list", side_effect=RuntimeError("secret detail")):
            res = self.as_user(self.reader).get(ITEMS)

        body = self.assertError(res, 500, "SERVER_ERROR", 50001)
        self.assertNotIn("secret detail", str(body))

    def test_errors_are_json_even_on_non_json_views(self):
        res = self.client.get("/schema/")

        self.assertEqual(res.status_code, 401)
        self.assertTrue(res["Content-Type"].startswith("application/json"), res["Content-Type"])
        self.assertEqual(res.json()["code"], "AUTH_REQUIRED")

    def test_request_id_is_echoed(self):
        res = self.client.get(ITEMS, HTTP_X_REQUEST_ID="req-123")

        self.assertEqual(res.json()["request_id"], "req-123")


class CodeTableTest(SimpleTestCase):
    def test_names_and_numbers_are_unique(self):
        table = list(errors.CODES.values())

        self.assertEqual(len({c.number for c in table}), len(table))

    def test_number_starts_with_http_status(self):
        for c in errors.CODES.values():
            self.assertEqual(c.number // 100, c.status, c.name)

    def test_default_messages_are_translatable(self):
        for c in errors.CODES.values():
            self.assertIsInstance(c.message, Promise, c.name)

    def test_domain_apps_add_rows_but_cannot_clash(self):
        added = errors.ErrorCode("SAMPLE_TEST_ONLY", 40999, 409, "테스트")
        errors.add(added)
        try:
            with self.assertRaises(ValueError):
                errors.add(errors.ErrorCode("OTHER", 40999, 409, "번호 겹침"))
            with self.assertRaises(ValueError):
                errors.add(errors.ErrorCode("SAMPLE_TEST_ONLY", 40998, 409, "이름 겹침"))
            with self.assertRaises(ValueError):
                errors.add(errors.ErrorCode("WRONG_STATUS", 40097, 409, "HTTP 불일치"))
        finally:
            errors.CODES.pop("SAMPLE_TEST_ONLY")


class JosaRieulTest(SimpleTestCase):
    def test_rieul_takes_ro(self):
        self.assertEqual(josa("서울", "으로/로"), "로")

    def test_other_batchim_takes_euro(self):
        self.assertEqual(josa("집", "으로/로"), "으로")

    def test_no_batchim_takes_ro(self):
        self.assertEqual(josa("바다", "으로/로"), "로")

    def test_other_pairs_unchanged(self):
        self.assertEqual(josa("서울", "이/가"), "이")


class SubCodeMustMatchStatusTest(SimpleTestCase):
    def test_a_sub_code_from_another_status_is_ignored(self):
        from rest_framework.exceptions import ValidationError

        from core.exceptions import resolve

        self.assertEqual(resolve(ValidationError("x", code="in_use")).name, "VALIDATION_FAILED")
