from django.test import SimpleTestCase
from rest_framework.settings import api_settings
from rest_framework.test import APIRequestFactory
from rest_framework.throttling import AnonRateThrottle


class ProxyIdentTest(SimpleTestCase):
    def test_drf_reads_num_proxies(self):
        self.assertEqual(api_settings.NUM_PROXIES, 1)

    def test_spoofed_forwarded_for_is_ignored(self):
        request = APIRequestFactory().post(
            "/", HTTP_X_FORWARDED_FOR="198.51.100.7, 203.0.113.9", REMOTE_ADDR="192.0.2.10"
        )
        self.assertEqual(AnonRateThrottle().get_ident(request), "203.0.113.9")
