from pathlib import Path

import django
from django.test import SimpleTestCase

ROOT = Path(__file__).resolve().parent.parent.parent
UNUSED = {
    "django-extensions", "django-debug-toolbar", "streamlit", "pandas", "numpy", "plotly",
    "matplotlib", "openpyxl", "requests", "pyyaml", "black", "isort", "pytest",
    "gspread", "oauth2client", "google-auth", "coverage",
}


def pinned(path: Path) -> dict[str, str]:
    pins = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith(("#", "-r")):
            name, _, version = line.partition("==")
            pins[name.lower()] = version
    return pins


class RequirementsTest(SimpleTestCase):
    def test_runtime_requirements_hold_only_used_packages(self):
        self.assertEqual(UNUSED & pinned(ROOT / "requirements.txt").keys(), set())

    def test_django_is_the_lts_line(self):
        self.assertTrue(pinned(ROOT / "requirements.txt")["django"].startswith("5.2."))
        self.assertEqual(django.VERSION[:2], (5, 2))

    def test_dev_tools_live_in_dev_requirements(self):
        self.assertIn("coverage", pinned(ROOT / "requirements-dev.txt"))
