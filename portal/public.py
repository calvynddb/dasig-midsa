from django.conf import settings
from django.http import FileResponse, Http404
from django.shortcuts import redirect
from django.views.decorators.http import require_safe


@require_safe
def static_file(request, name):
    path = settings.BASE_DIR / name
    if not path.is_file():
        raise Http404
    return FileResponse(path.open("rb"))


def about(request):
    return redirect("/midsa.html#about")
