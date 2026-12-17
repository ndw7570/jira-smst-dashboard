from sample.tests.helpers import SampleCase

ITEMS = "/api/sample/items/"


class RoleTableTests(SampleCase):
    def test_anonymous_is_refused(self):
        self.assertEqual(self.client.get(ITEMS).status_code, 401)

    def test_account_without_role_is_refused(self):
        self.assertEqual(self.as_user(self.nobody).get(ITEMS).status_code, 403)

    def test_any_declared_role_reads(self):
        self.assertEqual(self.as_user(self.reader).get(ITEMS).status_code, 200)

    def test_reader_cannot_write(self):
        res = self.as_user(self.reader).post(ITEMS, {"title": "x", "category": self.category.pk})
        self.assertEqual(res.status_code, 403)

    def test_editor_writes(self):
        res = self.as_user(self.editor).post(ITEMS, {"title": "x", "category": self.category.pk})
        self.assertEqual(res.status_code, 201)

    def test_editor_cannot_approve(self):
        item = self.make_item(status="submitted")
        res = self.as_user(self.editor).post(f"{ITEMS}{item.pk}/approve/")
        self.assertEqual(res.status_code, 403)

    def test_admin_tier_holds_every_role(self):
        item = self.make_item(status="submitted")
        res = self.as_user(self.admin).post(f"{ITEMS}{item.pk}/approve/")
        self.assertEqual(res.status_code, 200)

    def test_api_view_is_keyed_by_http_method(self):
        client = self.as_user(self.reader)
        self.assertEqual(client.get("/api/sample/overview/").status_code, 200)
        self.assertEqual(client.post("/api/sample/overview/").status_code, 403)
