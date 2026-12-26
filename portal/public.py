from django.conf import settings
from django.db import DatabaseError
from django.http import FileResponse, Http404, JsonResponse
from django.shortcuts import redirect
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_safe

from . import accounts
from .models import Article, MediaAsset


@require_safe
def static_file(request, name):
    path = settings.BASE_DIR / name
    if not path.is_file():
        raise Http404
    return FileResponse(path.open("rb"))


def about(request):
    return redirect("/midsa.html#about")


@never_cache
@require_safe
def cover(request, name):
    try:
        asset = MediaAsset.objects.get(file="covers/" + name)
        if not accounts.signed_in(request) and not Article.objects.live().filter(cover=asset).exists():
            raise Http404
        return FileResponse(asset.file.open("rb"), content_type=asset.content_type)
    except (MediaAsset.DoesNotExist, FileNotFoundError):
        raise Http404 from None
    except (OSError, DatabaseError):
        return JsonResponse({"error": "Storage unavailable."}, status=503)
