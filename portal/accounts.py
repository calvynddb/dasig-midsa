"""Temporary token adapter until individual accounts replace the shared editor."""
import hmac
import os
import secrets
import time

from django.http import JsonResponse

PASSWORD = os.environ.get("MIDSA_ADMIN_PASSWORD") or secrets.token_urlsafe(18)
sessions = {}


def login(data):
    if not hmac.compare_digest(str(data.get("password", "")).encode(), PASSWORD.encode()):
        time.sleep(1)
        return JsonResponse({"error": "Wrong password."}, status=401)
    token = secrets.token_urlsafe(24)
    sessions[token] = time.time() + 8 * 3600
    return JsonResponse({"token": token})


def signed_in(request):
    return sessions.get(request.headers.get("X-Admin-Token", ""), 0) > time.time()
