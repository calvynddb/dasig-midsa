from django.conf import settings
from django.db import DatabaseError
from django.db.models import Q
from django.http import FileResponse, Http404, HttpResponse, JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_safe

from .access import newsroom
from .models import Article, HighlightRevision, MediaAsset


@require_safe
def static_file(request, name):
    path = settings.BASE_DIR / name
    if not path.is_file():
        raise Http404
    response = FileResponse(path.open("rb"))
    response["Cache-Control"] = "public, max-age=3600" if name.startswith("assets/") else "no-cache"
    return response


@never_cache
@require_safe
def cover(request, name):
    try:
        asset = MediaAsset.objects.get(file="covers/" + name)
        if not (Article.objects.live().filter(Q(cover=asset) | Q(second=asset)).exists() or newsroom(request)
                or HighlightRevision.published().filter(cover=asset).exists()):
            raise Http404
        return FileResponse(asset.file.open("rb"), content_type=asset.content_type)
    except (MediaAsset.DoesNotExist, FileNotFoundError):
        raise Http404 from None
    except (OSError, DatabaseError):
        return JsonResponse({"error": "Storage unavailable."}, status=503)


def security_headers(get_response):
    from .recovery import HOLD

    def local_response(request):
        try:
            (settings.DATA_DIR / HOLD).stat()
        except FileNotFoundError:
            response = get_response(request)
        except OSError:
            response = HttpResponse("Service unavailable.", status=503)
        else:
            response = HttpResponse("Service paused for recovery.", status=503)
        return response

    def protect(request):
        response = get_response(request) if settings.DEMO else local_response(request)
        if response.status_code == 503:
            response["Cache-Control"] = "no-store"
        response.setdefault("Content-Security-Policy", (
            "default-src 'self'; object-src 'none'; base-uri 'none'; "
            "frame-ancestors 'none'; form-action 'self'; img-src 'self' https:"
        ))
        return response
    return protect
