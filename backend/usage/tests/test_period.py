from datetime import date

from django.test import SimpleTestCase

from usage.services.period import Period, PeriodError, parse_period

TODAY = date(2026, 12, 17)


class ParsePeriodTests(SimpleTestCase):
    def parse(self, **params):
        return parse_period(params, TODAY, 365)

    def assert_error(self, message, **params):
        with self.assertRaises(PeriodError) as caught:
            self.parse(**params)
        self.assertEqual(str(caught.exception), message)

    def test_default_is_last_30_days(self):
        p = self.parse()
        self.assertEqual((p.start, p.end, p.today, p.days), (date(2026, 11, 18), TODAY, TODAY, 30))

    def test_explicit_range(self):
        p = self.parse(**{"from": "2026-12-11", "to": "2026-12-17"})
        self.assertEqual((p.start, p.end, p.days), (date(2026, 12, 11), TODAY, 7))

    def test_single_day_today(self):
        p = self.parse(**{"from": "2026-12-17", "to": "2026-12-17"})
        self.assertEqual(p.days, 1)

    def test_prev_period(self):
        p = Period(date(2026, 12, 11), TODAY, TODAY)
        self.assertEqual((p.prev_start, p.prev_end), (date(2026, 12, 4), date(2026, 12, 10)))

    def test_only_from(self):
        self.assert_error("from · to 를 함께 주세요", **{"from": "2026-12-11"})

    def test_only_to(self):
        self.assert_error("from · to 를 함께 주세요", to="2026-12-11")

    def test_bad_format(self):
        self.assert_error("날짜 형식은 YYYY-MM-DD 입니다", **{"from": "2026-13-01", "to": "2026-12-17"})

    def test_compact_format_rejected(self):
        self.assert_error("날짜 형식은 YYYY-MM-DD 입니다", **{"from": "20261201", "to": "2026-12-17"})

    def test_start_after_end(self):
        self.assert_error("시작일이 종료일보다 늦습니다", **{"from": "2026-12-12", "to": "2026-12-11"})

    def test_end_after_today(self):
        self.assert_error("종료일이 오늘보다 늦습니다", **{"from": "2026-12-11", "to": "2026-12-18"})

    def test_length_366_rejected(self):
        self.assert_error("조회 기간은 최대 365일입니다", **{"from": "2025-12-17", "to": "2026-12-17"})

    def test_length_365_allowed(self):
        self.assertEqual(self.parse(**{"from": "2025-12-18", "to": "2026-12-17"}).days, 365)
