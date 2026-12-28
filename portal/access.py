"""Shared officer access for editorial and resource views."""
from .accounts import has_capability as allowed


def newsroom(request):
    return allowed(request, "news.edit")
