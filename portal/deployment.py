"""Deployment validation without database connections or filesystem writes."""
import re
from urllib.parse import parse_qsl, unquote, urlsplit

from django.core.exceptions import ImproperlyConfigured


def production_config(env):
    secret = env.get("MIDSA_SECRET_KEY", "")
    if len(secret.strip()) < 50:
        raise ImproperlyConfigured("Set a persistent random MIDSA_SECRET_KEY of at least 50 characters.")
    vercel = env.get("VERCEL") == "1" or bool(env.get("VERCEL_ENV"))
    names = env.get("MIDSA_ALLOWED_HOSTS", "").split(",")
    if vercel:
        names.extend(env.get(key, "") for key in
                     ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"))
    hosts = list(dict.fromkeys(host.strip().lower() for host in names if host.strip()))
    label = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
    if not hosts or any(len(host) > 253 or not re.fullmatch(fr"{label}(?:\.{label})+", host) for host in hosts):
        raise ImproperlyConfigured("Set MIDSA_ALLOWED_HOSTS to exact comma-separated DNS names.")
    try:
        value = env.get("DATABASE_URL") or (env.get("POSTGRES_URL") if vercel else "")
        url = urlsplit(value or "")
        pairs = parse_qsl(url.query, strict_parsing=True)
        options = dict(pairs)
        if len(options) != len(pairs) or options.pop("pgbouncer", "true") != "true":
            raise ValueError
        if options.get("channel_binding", "prefer") not in {"prefer", "require"}:
            raise ValueError
        options.setdefault("sslmode", "require")
        if (url.scheme not in {"postgres", "postgresql"} or not url.hostname or not url.username
                or not url.password or not re.fullmatch(r"/[^/]+", url.path) or url.fragment
                or not re.fullmatch(r"[A-Za-z0-9_.:-]+", url.hostname) or url.port == 0
                or not re.fullmatch(r"[A-Za-z0-9_.-]+", unquote(url.path[1:]))
                or options.keys() - {"sslmode", "channel_binding"}
                or options["sslmode"] not in {"require", "verify-ca", "verify-full"}):
            raise ValueError
        database = {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": unquote(url.path[1:]), "HOST": url.hostname, "PORT": url.port or 5432,
            "USER": unquote(url.username), "PASSWORD": unquote(url.password),
            "OPTIONS": {**options, "prepare_threshold": None}, "CONN_MAX_AGE": 0, "DISABLE_SERVER_SIDE_CURSORS": True,
        }
    except ValueError:
        raise ImproperlyConfigured("Set DATABASE_URL or Vercel POSTGRES_URL to a complete TLS PostgreSQL URL.") from None
    return secret, hosts, database
