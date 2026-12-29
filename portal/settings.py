import os
import secrets
from pathlib import Path

from support.provider import configure

HELP_PROVIDER, HELP_PROVIDER_MONTHLY_CALLS = configure(os.environ)

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("MIDSA_DATA_DIR", BASE_DIR / "var")).resolve()
SECRET_KEY = os.environ.get("MIDSA_SECRET_KEY") or secrets.token_urlsafe(48)
ALLOWED_HOSTS = ["localhost", "127.0.0.1", "[::1]"]
ROOT_URLCONF = "portal.urls"
TIME_ZONE = "Asia/Manila"
USE_TZ = True
INSTALLED_APPS = ["django.contrib.auth", "django.contrib.contenttypes", "django.contrib.sessions", "portal", "resources", "support"]
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": DATA_DIR / "portal.sqlite3"}}
TEMPLATES = [{"BACKEND": "django.template.backends.django.DjangoTemplates", "APP_DIRS": True,
              "OPTIONS": {"context_processors": ["django.template.context_processors.request",
                                                  "django.contrib.auth.context_processors.auth", "portal.officers.navigation"]}}]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
DATA_UPLOAD_MAX_MEMORY_SIZE = 5_000_000
SESSION_COOKIE_AGE = 8 * 3600
SESSION_COOKIE_SAMESITE = "Strict"
LOGIN_URL = "/officers/login/"

MEDIA_ROOT = DATA_DIR / "media"
if DATA_DIR.is_relative_to((BASE_DIR / "assets").resolve()):
    raise ValueError("Keep MIDSA_DATA_DIR outside public assets.")

LOGIN_REDIRECT_URL = "/officers/"
LOGOUT_REDIRECT_URL = LOGIN_URL
SESSION_COOKIE_HTTPONLY = True
SESSION_EXPIRE_AT_BROWSER_CLOSE = True
CSRF_COOKIE_SAMESITE = "Strict"
SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = os.environ.get("MIDSA_HTTPS") == "1"
SECURE_SSL_REDIRECT = SESSION_COOKIE_SECURE
SECURE_REFERRER_POLICY = "same-origin"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation." + validator, "OPTIONS": options}
    for validator, options in [
        ("UserAttributeSimilarityValidator", {}),
        ("MinimumLengthValidator", {"min_length": 12}),
        ("CommonPasswordValidator", {}),
        ("NumericPasswordValidator", {}),
    ]
]

# Configure exact deployment hosts separately from the loopback development server.
if os.environ.get("MIDSA_ALLOWED_HOSTS"):
    ALLOWED_HOSTS = [host.strip() for host in os.environ["MIDSA_ALLOWED_HOSTS"].split(",") if host.strip()]
MIDDLEWARE.insert(0, "portal.public.security_headers")

WSGI_APPLICATION = "server.application"
PRODUCTION = bool(os.environ.get("VERCEL") == "1" or os.environ.get("VERCEL_ENV")
                  or os.environ.get("MIDSA_PRODUCTION") == "1" or os.environ.get("DATABASE_URL"))
DEMO = os.environ.get("MIDSA_DEMO") == "1"
if DEMO:
    from django.core.exceptions import ImproperlyConfigured

    if os.environ.get("DATABASE_URL") or os.environ.get("MIDSA_PRODUCTION") == "1":
        raise ImproperlyConfigured("Use a separate demo environment without production settings.")
    DATABASES = {"default": {"ENGINE": "django.db.backends.dummy"}}
    HELP_PROVIDER = None
    MIDDLEWARE = ["portal.public.security_headers", "django.middleware.security.SecurityMiddleware",
                  "django.middleware.common.CommonMiddleware",
                  "django.middleware.clickjacking.XFrameOptionsMiddleware"]
    TEMPLATES[0]["OPTIONS"]["context_processors"] = ["django.template.context_processors.request"]
    if PRODUCTION:
        ALLOWED_HOSTS = [host.strip() for host in os.environ.get("MIDSA_ALLOWED_HOSTS", "").split(",")
                         if host.strip()]
        ALLOWED_HOSTS.extend(os.environ[key] for key in
                             ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL")
                             if os.environ.get(key))
        if not ALLOWED_HOSTS or any("*" in host or host.startswith(".") for host in ALLOWED_HOSTS):
            raise ImproperlyConfigured("Configure exact demo hosts.")
        SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
        SECURE_SSL_REDIRECT = True
elif PRODUCTION:
    from .deployment import production_config

    SECRET_KEY, ALLOWED_HOSTS, DATABASES["default"] = production_config(os.environ)
    TRANSACTION_POOL = DATABASES["default"]["PORT"] == 6543
    if TRANSACTION_POOL:
        MIDDLEWARE.insert(2, "portal.private_schema.pooled_requests")
    STORAGES = {"default": {"BACKEND": "portal.storage.PrivateCoverStorage"}}
    SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = SECURE_SSL_REDIRECT = True
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    CSRF_TRUSTED_ORIGINS = ["https://" + host for host in ALLOWED_HOSTS]
