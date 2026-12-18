from django.test import TestCase

from usage.models import SsUser
from usage.services.upsert_smartsheet import contacts


class ContactsTests(TestCase):
    def test_multi_contact(self):
        cell = {"objectValue": {"objectType": "MULTI_CONTACT", "values": [
            {"email": "A@X.COM", "name": "에이"}, {"email": "b@x.com", "name": "비"},
        ]}}
        self.assertEqual(contacts(cell), [{"email": "a@x.com", "name": "에이"}, {"email": "b@x.com", "name": "비"}])
        self.assertEqual(SsUser.objects.count(), 2)

    def test_single_contact(self):
        cell = {"objectValue": {"objectType": "CONTACT", "email": "c@x.com", "name": "씨"}}
        self.assertEqual(contacts(cell), [{"email": "c@x.com", "name": "씨"}])

    def test_text_cell_keeps_name_without_user(self):
        cell = {"objectValue": "홍길동, 김철수", "displayValue": "홍길동, 김철수"}
        self.assertEqual(contacts(cell), [{"email": "", "name": "홍길동, 김철수"}])
        self.assertEqual(SsUser.objects.count(), 0)

    def test_text_containing_values_word(self):
        self.assertEqual(contacts({"objectValue": "values"}), [{"email": "", "name": "values"}])

    def test_empty_cell(self):
        self.assertEqual(contacts(None), [])
        self.assertEqual(contacts({}), [])
        self.assertEqual(contacts({"objectValue": ""}), [])
