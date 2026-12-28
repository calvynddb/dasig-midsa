"""Read-only metadata for curated citations. Requery by ID at answer time."""
from django.db.models import CharField, F, Value
from django.db.models.functions import Concat

from .models import ResourceVersion


def public_versions():
    return ResourceVersion.objects.public().values(
        "id", "title", "summary", "issuer", "category", "source_url", "effective", "expires",
        "review_due", "approved_at", "number", "audience", slug=F("resource__slug"),
        url=Concat(Value("/resources/"), F("resource__slug"), Value("/"), output_field=CharField()),
    )
