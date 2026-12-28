from functools import wraps

from django.core.cache import cache
from django.db import DatabaseError
from django.shortcuts import render
from django.utils.crypto import salted_hmac
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.debug import sensitive_post_parameters

from portal.accounts import has_capability


def error(request, status, message):
    return render(request, "support/error.html", {"message": message}, status=status)


def allowed(request, bucket, limit):
    # Trust only the server's address. Configure proxy normalization upstream.
    address = request.META.get("REMOTE_ADDR", "")
    key = "support:" + bucket + ":" + salted_hmac("support", address).hexdigest()
    try:
        if cache.add(key, 1, timeout=60):
            return True
        return cache.incr(key) <= limit
    except (ValueError, OSError):
        return False


def endpoint(capability=None, bucket=None, limit=10):
    def decorate(view):
        @never_cache
        @sensitive_post_parameters()
        @csrf_protect
        @wraps(view)
        def wrapped(request, *args, **kwargs):
            try:
                if request.method == "POST":
                    size = request.META.get("CONTENT_LENGTH") or "0"
                    if not size.isascii() or not size.isdigit() or len(size) > 9 or int(size) > 98304:
                        return error(request, 413, "Please shorten the request and try again.")
                if capability and not has_capability(request, capability):
                    return error(request, 403, "You need officer access for this page.")
                if bucket and request.method == "POST" and not allowed(request, bucket, limit):
                    response = error(request, 429, "Too many attempts. Try again in one minute.")
                    response["Retry-After"] = "60"
                    return response
                return view(request, *args, **kwargs)
            except DatabaseError:
                return error(request, 503, "Help records are unavailable. Try again later.")
        return wrapped
    return decorate
