import ipaddress
from pathlib import Path
import environ
from datetime import timedelta
from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent

env = environ.Env()


def positive_int_env(name, default):
    text = env.str(name, default="").strip()
    if not text:
        return default
    try:
        value = int(text)
    except ValueError:
        raise ImproperlyConfigured(f"{name} 은 1 이상의 정수") from None
    if value < 1:
        raise ImproperlyConfigured(f"{name} 은 1 이상의 정수")
    return value


def non_negative_int_env(name, default):
    text = env.str(name, default="").strip()
    if not text:
        return default
    try:
        value = int(text)
    except ValueError:
        raise ImproperlyConfigured(f"{name} 은 0 이상의 정수") from None
    if value < 0:
        raise ImproperlyConfigured(f"{name} 은 0 이상의 정수")
    return value


def optional_positive_int_env(name):
    text = env.str(name, default="").strip()
    return positive_int_env(name, None) if text else None


def true_only_env(name):
    return env.str(name, default="").strip().lower() == "true"


def networks_env(name, default):
    text = env.str(name, default="").strip() or default
    try:
        return tuple(str(ipaddress.ip_network(part.strip())) for part in text.split(",") if part.strip())
    except ValueError as error:
        raise ImproperlyConfigured(f"{name} 은 쉼표로 나눈 CIDR 목록: {error}") from None


if env.bool("DJANGO_READ_DOT_ENV", default=True):
    environ.Env.read_env(str(BASE_DIR / ".env"))
SECRET_KEY = env("DJANGO_SECRET_KEY")
DEBUG = env.bool("DJANGO_DEBUG", default=False)
ALLOWED_HOSTS = env.list("DJANGO_ALLOWED_HOSTS", default=[])

CORS_ALLOW_ALL_ORIGINS = False
CORS_ALLOWED_ORIGINS = env.list("CORS_ALLOWED_ORIGINS", default=[])
CORS_ALLOW_CREDENTIALS = True
CSRF_TRUSTED_ORIGINS = env.list("CSRF_TRUSTED_ORIGINS", default=[])

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "rest_framework_simplejwt",
    "rest_framework_simplejwt.token_blacklist",
    "django_filters",
    "corsheaders",
    "users",
    'drf_spectacular',
    'drf_spectacular_sidecar',
    "core",
    "usage",
]

if DEBUG:
    INSTALLED_APPS.append("sample")

ROLES: dict[str, str] = {"viewer": "열람자"}

JIRA_BASE_URL = env("JIRA_BASE_URL", default="")
JIRA_EMAIL = env("JIRA_EMAIL", default="")
JIRA_API_TOKEN = env("JIRA_API_TOKEN", default="")
JIRA_SITE_LABEL = env("JIRA_SITE_LABEL", default="")
JIRA_FLAGGED_FIELD = env("JIRA_FLAGGED_FIELD", default="").strip() or "customfield_10021"
JIRA_START_FIELD = env("JIRA_START_FIELD", default="").strip()
SMARTSHEET_TOKEN = env("SMARTSHEET_TOKEN", default="")
SMARTSHEET_PLAN_ID = env("SMARTSHEET_PLAN_ID", default="")
SMARTSHEET_PLAN_LABEL = env("SMARTSHEET_PLAN_LABEL", default="")
SMARTSHEET_REPORT_30D = env("SMARTSHEET_REPORT_30D", default="")
SMARTSHEET_REPORT_RISK = env("SMARTSHEET_REPORT_RISK", default="")
SMARTSHEET_REPORT_90D = env("SMARTSHEET_REPORT_90D", default="")
SMARTSHEET_WORKSPACES = env("SMARTSHEET_WORKSPACES", default="")
GOOGLE_CLIENT_ID = env("GOOGLE_CLIENT_ID", default="")
GOOGLE_ALLOWED_DOMAIN = env("GOOGLE_ALLOWED_DOMAIN", default="")
COLLECT_INTERVAL_SEC = env("COLLECT_INTERVAL_SEC", default="20")
COLLECT_DAILY_AT = env("COLLECT_DAILY_AT", default="03:00")
ACTIVITY_BACKFILL_DAYS = positive_int_env("ACTIVITY_BACKFILL_DAYS", 30)
DASHBOARD_MAX_DAYS = positive_int_env("DASHBOARD_MAX_DAYS", 365)
TV_ENABLED = env.bool("TV_ENABLED", default=True)
TV_ALLOWED_NETS = networks_env("TV_ALLOWED_NETS", "10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,127.0.0.0/8")
TV_SHOW_MONEY = env.bool("TV_SHOW_MONEY", default=False)
TV_SEAT_PRICE_JIRA = optional_positive_int_env("TV_SEAT_PRICE_JIRA")
TV_SEAT_PRICE_SMARTSHEET = optional_positive_int_env("TV_SEAT_PRICE_SMARTSHEET")
LOGIN_LOG_KEEP_DAYS = non_negative_int_env("LOGIN_LOG_KEEP_DAYS", 365)
PEOPLE_WORK_ENABLED = true_only_env("PEOPLE_WORK_ENABLED")
PEOPLE_WORK_TV_ENABLED = true_only_env("PEOPLE_WORK_TV_ENABLED")
SYSTEM_ADMIN_WRITABLE_PATHS = ["/api/usage/collect/full/"]

NO_PAGE_MAX_ROWS = env.int("NO_PAGE_MAX_ROWS", default=1000)

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "users.auth.TempPasswordGateAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "core.permissions.HasRole",
    ],
    "DEFAULT_FILTER_BACKENDS": [
        "django_filters.rest_framework.DjangoFilterBackend",
    ],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": "30/min",
        "user": "1000/hour",
        "login": "5/min",
    },
    "NUM_PROXIES": env.int("DJANGO_NUM_PROXIES", default=0) if DEBUG else env.int("DJANGO_NUM_PROXIES"),
    "EXCEPTION_HANDLER": "core.exceptions.frame_exception_handler",
}

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",

    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",

    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",

    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",

    "core.middleware.system_admin.SystemAdminReadOnlyMiddleware",
    "core.middleware.admin_readonly.AdminReadOnlyMiddleware",
]

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=30),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),

    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "CHECK_REVOKE_TOKEN": True,
    "TOKEN_REFRESH_SERIALIZER": "users.auth.LiveUserRefreshSerializer",

    "AUTH_HEADER_TYPES": ("Bearer",),
}

ROOT_URLCONF = "config.urls"

SPECTACULAR_SETTINGS = {
    "TITLE": "Django JWT API",
    "DESCRIPTION": "Django REST Framework JWT Authentication API",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "SERVE_PERMISSIONS": ["rest_framework.permissions.IsAuthenticated"],
    "SERVE_AUTHENTICATION": [
        "users.auth.TempPasswordGateAuthentication",
        "rest_framework.authentication.SessionAuthentication",
    ],
}

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

DATABASES = {
    "default": {**env.db("DATABASE_URL"), "ATOMIC_REQUESTS": True},
}

CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.db.DatabaseCache",
        "LOCATION": "django_cache",
    }
}


AUTH_PASSWORD_VALIDATORS = [
    {
        "NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
        "OPTIONS": {"min_length": 12},
    },
    {
        "NAME": "users.password_rules.MixedCharacterValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.CommonPasswordValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.NumericPasswordValidator",
    },
]


LANGUAGE_CODE = "ko-kr"
TIME_ZONE = "Asia/Seoul"
USE_I18N = True
USE_TZ = True


STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STATICFILES_DIRS = []

STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}


DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

SILENCED_SYSTEM_CHECKS: list[str] = []

if not DEBUG:
    SECURE_SSL_REDIRECT = env.bool("DJANGO_SECURE_SSL_REDIRECT", default=True)
    SESSION_COOKIE_SECURE = env.bool("DJANGO_COOKIE_SECURE", default=True)
    CSRF_COOKIE_SECURE = env.bool("DJANGO_COOKIE_SECURE", default=True)
    SECURE_HSTS_SECONDS = env.int("DJANGO_HSTS_SECONDS", default=31536000)
    SECURE_HSTS_INCLUDE_SUBDOMAINS = SECURE_HSTS_SECONDS > 0
    SECURE_HSTS_PRELOAD = env.bool("DJANGO_HSTS_PRELOAD", default=False)
    if not SECURE_HSTS_PRELOAD:
        SILENCED_SYSTEM_CHECKS.append("security.W021")
    X_FRAME_OPTIONS = "DENY"

SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
