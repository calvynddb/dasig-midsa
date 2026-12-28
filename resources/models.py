from django.conf import settings
from django.db import models
from django.utils import timezone


class Resource(models.Model):
    slug = models.SlugField(unique=True, max_length=100)
    generation = models.PositiveIntegerField(default=0)
    current = models.ForeignKey("ResourceVersion", null=True, on_delete=models.PROTECT, related_name="+")


class Versions(models.QuerySet):
    def public(self):
        today = timezone.localdate()
        return self.filter(
            resource__current_id=models.F("id"), approved_at__isnull=False,
            approved_by__isnull=False, audience="public", effective__lte=today,
            review_due__gt=today,
        ).filter(models.Q(expires__gt=today) | models.Q(expires=None))


class ResourceVersion(models.Model):
    resource = models.ForeignKey(Resource, related_name="versions", on_delete=models.PROTECT)
    number = models.PositiveIntegerField()
    title = models.CharField(max_length=180)
    category = models.CharField(max_length=60)
    summary = models.TextField(max_length=4000)
    issuer = models.CharField(max_length=160)
    source_url = models.URLField(max_length=500)
    audience = models.CharField(max_length=10, choices=[("restricted", "Document managers"),
                                                     ("public", "Public")], default="restricted")
    effective = models.DateField()
    expires = models.DateField(null=True, blank=True)
    review_due = models.DateField()
    file_format = models.CharField(max_length=3, blank=True, choices=[("txt", "TXT"), ("pdf", "PDF")])
    content = models.BinaryField(null=True)
    size = models.PositiveIntegerField(default=0)
    checksum = models.CharField(max_length=64, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT,
                                    related_name="+")
    approved_at = models.DateTimeField(null=True)
    objects = Versions.as_manager()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("resource", "number"), name="unique_resource_version"),
            models.CheckConstraint(condition=~models.Q(approved_by=models.F("created_by")),
                                   name="resource_second_reviewer"),
        ]


class ResourceEvent(models.Model):
    version = models.ForeignKey(ResourceVersion, on_delete=models.PROTECT)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    action = models.CharField(max_length=24)
    created_at = models.DateTimeField(auto_now_add=True)
