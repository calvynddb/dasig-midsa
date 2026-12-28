"""Django group names are the portable capability contract."""
from functools import wraps

from django.contrib.auth import logout
from django.contrib.auth.signals import user_logged_in
from django.contrib.auth.views import redirect_to_login
from django.dispatch import receiver
from django.shortcuts import render
from django.utils import timezone
from django.views.decorators.cache import never_cache

ROLES = {
    "accounts.manage": "Account administrator",
    "news.edit": "News editor",
    "news.publish": "News publisher (includes editing)",
    "documents.manage": "Document manager",
    "helpdesk.manage": "Help desk officer",
    "knowledge.manage": "Knowledge reviewer",
}


def current(user):
    term = getattr(user, "officerterm", None)
    return user.is_authenticated and user.is_active and (
        term is None or term.ends_on >= timezone.localdate()
    )


@receiver(user_logged_in)
def bind_term(sender, request, user, **kwargs):
    request.session["officer_generation"] = getattr(getattr(user, "officerterm", None), "generation", 0)


def signed_in(request):
    user = request.user
    if not current(user):
        return False
    term = getattr(user, "officerterm", None)
    return term is None or request.session.get("officer_generation") == term.generation


def has_capability(request, capability):
    if capability not in ROLES or not signed_in(request):
        return False
    if request.user.is_superuser:
        return True
    if not hasattr(request, "_officer_roles"):
        request._officer_roles = set(request.user.groups.values_list("name", flat=True))
    return capability in request._officer_roles or (
        capability == "news.edit" and "news.publish" in request._officer_roles
    )


def officer_required(capability=None):
    def decorate(view):
        @never_cache
        @wraps(view)
        def protected(request, *args, **kwargs):
            if not signed_in(request):
                if request.user.is_authenticated:
                    logout(request)
                return redirect_to_login(request.path)
            if not (has_capability(request, capability) if capability else
                    any(has_capability(request, role) for role in ROLES)):
                return render(request, "officers/access.html", {
                    "heading": "Access unavailable",
                    "detail": "Ask an account administrator to check your assigned role.",
                }, status=403)
            return view(request, *args, **kwargs)
        return protected
    return decorate
