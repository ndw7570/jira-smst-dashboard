from django.test import SimpleTestCase

from usage.services.judge import norm, person_key, ss_cat


class PersonKeyTests(SimpleTestCase):
    def test_email_wins_and_is_lowercased(self):
        self.assertEqual(person_key("A@X.COM", "홍 길동"), "e:a@x.com")

    def test_name_without_spaces_and_underscores_when_no_email(self):
        self.assertEqual(person_key(None, "홍_길 동"), "n:홍길동")
        self.assertEqual(person_key("", "Hong Gil"), "n:honggil")

    def test_nothing_left_gives_none(self):
        self.assertIsNone(person_key(None, " _ "))
        self.assertIsNone(person_key(None, None))


class NormTests(SimpleTestCase):
    def test_removes_whitespace_and_underscores_and_lowercases(self):
        self.assertEqual(norm(" Ab_C　d "), "abcd")
        self.assertEqual(norm(None), "")


class SsCatTests(SimpleTestCase):
    def test_known_statuses(self):
        cases = {
            "Not Started": "todo", "진행 중": "prog", " Complete ": "done", "보류": "hold",
            "기타": "other", "": "other", None: "other",
        }
        for status, category in cases.items():
            with self.subTest(status=status):
                self.assertEqual(ss_cat(status), category)
