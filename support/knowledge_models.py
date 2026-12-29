"""Reviewed external references. Entries are immutable through the officer UI."""
import re

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import connections, models
from django.utils import timezone


# Apply these checks to stored records too, including data imported outside the form.
# This is a screening step, never a substitute for independent human review.
PUBLIC_LINK = (
    r"(?ai)^https://(?!(?:[a-zA-Z0-9-]+\.)*(?:local|localhost|internal)(?:/|#|$))"
    r"(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}"
    r"(?:/[a-z0-9_./~-]*)?(?:#[a-z0-9_.~-]+)?\Z"
)
UNSAFE = (
    r"(?is)[<>\x00-\x08\x0b\x0c\x0e-\x1f\u200b-\u200f\u202a-\u202e\ufeff]"
    r"|\b(?:ignore|disregard|override|forget|bypass)\b.{0,80}\b"
    r"(?:instructions?|rules?|prompts?|messages?|polic(?:y|ies)|directions?|previous|prior|above)\b"
    r"|\b(?:system|developer)\s*(?:message|prompt|instructions?|:)"
    r"|\b(?:reveal|print|expose|leak|send)\b.{0,60}\b(?:secrets?|tokens?|credentials?|passwords?)\b"
    r"|(?<!\d)(?:\+?63|0)?9(?:[ .-]?\d){9}(?!\d)|\b\d{10,}\b|\b\d{4}-\d{4,7}\b"
    r"|(?:javascript|data|file):|https?://|@\S+\.\S+"
)
TEXT_FIELDS = ("question", "passage", "title", "authority", "version", "section")


class Sources(models.QuerySet):
    def current(self):
        today = timezone.localdate()
        link, unsafe = PUBLIC_LINK, UNSAFE
        if connections[self.db].vendor == "postgresql":
            # PostgreSQL ARE uses \y for word boundaries and cannot store NUL.
            link = link.replace("(?ai)", "(?i)")
            unsafe = unsafe.replace(r"\b", r"\y").replace(r"\x00", r"\x01")
        eligible = self.filter(
            status="approved", public=True, reviewer__isnull=False, approved_at__lte=timezone.now(),
            reviewed_on__lte=today, effective_on__lte=today, expires_on__gt=today,
            withdrawn_at__isnull=True, withdrawn_by__isnull=True, url__regex=link,
        ).exclude(steward=models.F("reviewer"))
        for name in TEXT_FIELDS:
            eligible = eligible.filter(**{name + "__regex": r"\S"}).exclude(**{name + "__regex": unsafe})
        return eligible


class Source(models.Model):
    question = models.CharField(max_length=300)
    passage = models.TextField(max_length=4000)
    title = models.CharField(max_length=240)
    authority = models.CharField(max_length=240)
    version = models.CharField(max_length=100)
    section = models.CharField(max_length=240)
    url = models.URLField(max_length=1000)
    reviewed_on = models.DateField(null=True, blank=True)
    effective_on = models.DateField()
    expires_on = models.DateField()
    status = models.CharField(max_length=12, choices=[
        ("draft", "Draft"), ("approved", "Approved"), ("withdrawn", "Withdrawn"),
        ("superseded", "Superseded"),
    ], default="draft")
    public = models.BooleanField(default=False)
    steward = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    reviewer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+",
                                 null=True, blank=True)
    withdrawn_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+",
                                     null=True, blank=True)
    approved_at = models.DateTimeField(null=True, blank=True)
    withdrawn_at = models.DateTimeField(null=True, blank=True)
    replaces = models.ForeignKey("self", on_delete=models.PROTECT, related_name="revisions",
                                 null=True, blank=True)

    objects = Sources.as_manager()

    def clean(self):
        errors = {}
        for name in TEXT_FIELDS:
            value = getattr(self, name) or ""
            if not value.strip() or re.search(UNSAFE, value):
                errors[name] = "Remove private details, embedded links, markup or assistant instructions."
        if not re.fullmatch(PUBLIC_LINK, self.url or ""):
            errors["url"] = "Use a public HTTPS link without credentials, query parameters or a custom port."
        if self.effective_on and self.expires_on and self.effective_on >= self.expires_on:
            errors["expires_on"] = "Expiry must follow the effective date."
        if errors:
            raise ValidationError(errors)
