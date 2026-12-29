"""Private PostgreSQL-backed covers, served only through portal.public.cover."""
from django.core.files.base import ContentFile
from django.core.files.storage import Storage

from .models import PrivateCover


class PrivateCoverStorage(Storage):
    def _open(self, name, mode="rb"):
        if mode != "rb":
            raise ValueError("Covers are read-only.")
        try:
            return ContentFile(bytes(PrivateCover.objects.get(pk=name).content), name=name)
        except PrivateCover.DoesNotExist:
            raise FileNotFoundError(name) from None

    def _save(self, name, content):
        PrivateCover.objects.create(name=name, content=content.read())
        return name

    def exists(self, name):
        return PrivateCover.objects.filter(pk=name).exists()

    def delete(self, name):
        PrivateCover.objects.filter(pk=name).delete()
