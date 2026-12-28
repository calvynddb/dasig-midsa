"""Compatibility API for the existing token-authenticated JavaScript editor."""
import json
import re
from urllib.parse import unquote

from django.core.exceptions import RequestDataTooBig
from django.db import DatabaseError
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_exempt

from . import accounts, media, news
from .models import Article, Category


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
            return JsonResponse(news.feed())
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
    except Article.DoesNotExist:
        return JsonResponse({"error": "Article not found."}, status=404)
    except (OSError, DatabaseError):
        return JsonResponse({"error": "Storage unavailable."}, status=503)


def manage(request, route):
    method = request.method
    if route == "upload" and method == "POST":
        asset = media.store(request.body, unquote(request.headers.get("X-File-Name", "")))
        return JsonResponse({"url": "/uploads/" + asset.file.name.split("/")[-1]})
    if route == "news" and method == "GET":
        return JsonResponse(news.feed(editor=True))
    if route == "categories" and method == "POST":
        name = str(payload(request).get("name", "")).strip()[:40]
        slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
        if not slug:
            raise ValueError("Category name is required.")
        Category.objects.get_or_create(slug=slug, defaults={"name": name})
        return JsonResponse({"slug": slug})
    if route == "articles" and method == "POST":
        item = news.save(payload(request))
    elif re.fullmatch(r"articles/[a-z0-9-]+", route) and method in ("PUT", "DELETE"):
        slug = route.split("/")[1]
        if method == "DELETE":
            Article.objects.get(slug=slug).delete()
            return JsonResponse({"ok": True})
        item = news.save(payload(request), slug)
    else:
        return JsonResponse({"error": "Not found."}, status=404)
    return JsonResponse({"article": item, "today": news.today()})
