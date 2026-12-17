from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

User = get_user_model()


class SchemaNeedsLoginTest(APITestCase):
    def test_anonymous_gets_no_schema_or_docs(self):
        for path in ("/schema/", "/docs/", "/redoc/"):
            self.assertIn(self.client.get(path).status_code, (401, 403), path)

    def test_logged_in_user_reads_the_schema(self):
        self.client.force_authenticate(User.objects.create_user(username="reader", password="x"))

        self.assertEqual(self.client.get("/schema/").status_code, 200)
