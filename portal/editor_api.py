"""Read-only compatibility feed for signed-in editors."""
from django.db import DatabaseError
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_safe

from . import accounts, news


@never_cache
@require_safe
def feed(request):
    try:
        if not accounts.signed_in(request):
            return JsonResponse({"error": "Please sign in again."}, status=401)
        if not accounts.has_capability(request, "news.edit"):
            return JsonResponse({"error": "News access required."}, status=403)
        return JsonResponse(news.feed(editor=True))
    except (OSError, DatabaseError):
        return JsonResponse({"error": "Storage unavailable."}, status=503)
