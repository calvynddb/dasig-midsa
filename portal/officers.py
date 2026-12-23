"""Compatibility API for the existing token-authenticated JavaScript editor."""
import json
import re
import secrets
from pathlib import Path

from django.core.exceptions import RequestDataTooBig
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_exempt

from . import accounts, news


def payload(request):
    if len(request.body) > 1_000_000:
        raise ValueError("Request too large.")
    data = json.loads(request.body or b"{}")
    if not isinstance(data, dict):
        raise ValueError("Expected a JSON object.")
    return data


@never_cache
@csrf_exempt  # This adapter only accepts explicit tokens. Cookie-based views use CSRF.
def api(request, endpoint):
    try:
        if request.method == "GET" and endpoint == "news":
            with news.lock:
                data = news.load()
            items = [{k: v for k, v in a.items() if k != "status"}
                     for a in data["articles"] if news.live(a)]
            return JsonResponse({"categories": data["categories"], "articles": items})
        if request.method == "POST" and endpoint == "login":
            return accounts.login(payload(request))
        if endpoint.startswith("admin/"):
            if not accounts.signed_in(request):
                return JsonResponse({"error": "Please sign in again."}, status=401)
            return manage(request, endpoint[6:])
        return JsonResponse({"error": "Not found."}, status=404)
    except RequestDataTooBig:
        return JsonResponse({"error": "Request too large."}, status=413)
    except ValueError as error:
        return JsonResponse({"error": str(error)}, status=400)
    except OSError:
        return JsonResponse({"error": "Storage unavailable."}, status=503)


def manage(request, route):
    method = request.method
    if route == "upload" and method == "POST":
        raw = request.body
        ext = next((ext for sig, ext in news.SIGS.items() if raw.startswith(sig)), None)
        if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
            ext = "webp"
        if not ext:
            raise ValueError("Use a JPG, PNG, GIF or WebP image.")
        path = Path(news.UP) / (secrets.token_hex(8) + "." + ext)
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(raw)
        return JsonResponse({"url": "/uploads/" + path.name})

    with news.lock:
        data = news.load()
        if route == "news" and method == "GET":
            return JsonResponse({**data, "today": news.today()})
        if route == "categories" and method == "POST":
            name = str(payload(request).get("name", "")).strip()[:40]
            slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
            if not slug:
                raise ValueError("Category name is required.")
            if not any(c["slug"] == slug for c in data["categories"]):
                data["categories"].append({"slug": slug, "name": name})
                news.save(data)
            return JsonResponse({"slug": slug})
        items = data["articles"]
        if route == "articles" and method == "POST":
            item = news.clean(payload(request), data)
            items.append(item)
        elif re.fullmatch(r"articles/[a-z0-9-]+", route) and method in ("PUT", "DELETE"):
            slug = route.split("/")[1]
            index = next((i for i, a in enumerate(items) if a["slug"] == slug), None)
            if index is None:
                return JsonResponse({"error": "Article not found."}, status=404)
            if method == "DELETE":
                items.pop(index)
                news.save(data)
                return JsonResponse({"ok": True})
            item = news.clean(payload(request), data, slug)
            items[index] = item
        else:
            return JsonResponse({"error": "Not found."}, status=404)
        news.save(data)
        return JsonResponse({"article": item, "today": news.today()})
