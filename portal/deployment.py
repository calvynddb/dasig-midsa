"""Deployment validation without database connections or filesystem writes."""
import re
from urllib.parse import parse_qsl, unquote, urlsplit

from django.core.exceptions import ImproperlyConfigured


def production_config(env):
    secret = env.get("MIDSA_SECRET_KEY", "")
    if len(secret.strip()) < 50:
        raise ImproperlyConfigured("Set a persistent random MIDSA_SECRET_KEY of at least 50 characters.")
    hosts = [host.strip().lower() for host in env.get("MIDSA_ALLOWED_HOSTS", "").split(",")]
    if any(not re.fullmatch(r"[a-z0-9-]+(?:\.[a-z0-9-]+)+", host) for host in hosts):
        raise ImproperlyConfigured("Set MIDSA_ALLOWED_HOSTS to exact comma-separated DNS names.")
    try:
        url = urlsplit(env.get("DATABASE_URL", ""))
        options = dict(parse_qsl(url.query, strict_parsing=True))
        options.setdefault("sslmode", "require")
        if (url.scheme not in {"postgres", "postgresql"} or not url.hostname or not url.username
                or not url.password or not re.fullmatch(r"/[^/]+", url.path) or url.fragment
                or options.keys() - {"sslmode", "channel_binding"}
                or options["sslmode"] not in {"require", "verify-ca", "verify-full"}):
            raise ValueError
        database = {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": unquote(url.path[1:]), "HOST": url.hostname, "PORT": url.port or 5432,
            "USER": unquote(url.username), "PASSWORD": unquote(url.password),
            "OPTIONS": options, "CONN_MAX_AGE": 0, "DISABLE_SERVER_SIDE_CURSORS": True,
        }
    except ValueError:
        raise ImproperlyConfigured("Set DATABASE_URL to a complete TLS PostgreSQL URL.") from None
    return secret, hosts, database
