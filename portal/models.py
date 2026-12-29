import re
from urllib.parse import urlencode, urlsplit

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import URLValidator
from django.db import models
from django.utils import timezone


def validate_external_cover(value):
    # Validate the origin separately so long signed paths and queries stay intact.
    if not value.startswith("https://") or re.search(r"[\s\x00-\x1f\x7f]", value):
        raise ValidationError("Invalid HTTPS cover.")
    try:
        parts = urlsplit(value)
        if not parts.hostname or "\\" in parts.netloc or parts.port == 0:
            raise ValidationError("Invalid HTTPS cover.")
        URLValidator(schemes=["https"])("https://" + parts.netloc)
    except ValueError:
        raise ValidationError("Invalid HTTPS cover.") from None


class Category(models.Model):
    slug = models.SlugField(unique=True)
    name = models.CharField(max_length=40)


class MediaAsset(models.Model):
    file = models.FileField(upload_to="covers", unique=True, max_length=255)
    original_name = models.CharField(max_length=255, blank=True)
    content_type = models.CharField(max_length=50)
    size = models.PositiveIntegerField()
    checksum = models.CharField(max_length=64)
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)


class ArticleQuerySet(models.QuerySet):
    def live(self):
        return self.filter(status="published", published_at__lte=timezone.localdate())


class Article(models.Model):
    slug = models.SlugField(unique=True, max_length=255)
    title = models.CharField(max_length=200)
    category = models.ForeignKey(Category, on_delete=models.PROTECT)
    author = models.CharField(max_length=100, blank=True)
    excerpt = models.CharField(max_length=300, blank=True)
    body = models.TextField(max_length=100000, blank=True)
    status = models.CharField(max_length=9, choices=[("draft", "Draft"), ("published", "Published")])
    published_at = models.DateField()
    featured = models.BooleanField(default=False)
    cover = models.ForeignKey(MediaAsset, null=True, blank=True, on_delete=models.PROTECT)
    second = models.ForeignKey(MediaAsset, null=True, blank=True, on_delete=models.PROTECT,
                               related_name="second_articles")
    second_alt = models.CharField(max_length=240, blank=True)
    external_cover = models.TextField(blank=True, validators=[validate_external_cover])
    alt = models.CharField(max_length=240, blank=True)
    caption = models.CharField(max_length=240, blank=True)
    credit = models.CharField(max_length=200, blank=True)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    objects = ArticleQuerySet.as_manager()

    class Meta:
        constraints = [
            models.CheckConstraint(condition=models.Q(cover=None) | models.Q(external_cover=""),
                                   name="one_cover_source"),
            models.CheckConstraint(condition=models.Q(status__in=["draft", "published"]),
                                   name="valid_article_status"),
        ]

class OfficerTerm(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    ends_on = models.DateField()
    generation = models.PositiveIntegerField(default=0)
    code_digest = models.CharField(max_length=64, blank=True)
    code_until = models.DateTimeField(null=True)


class AccessEvent(models.Model):
    actor_id = models.PositiveBigIntegerField()
    target_id = models.PositiveBigIntegerField()
    action = models.CharField(max_length=24)
    before = models.JSONField()
    after = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)


class AccessAttempt(models.Model):
    key = models.CharField(max_length=64, primary_key=True)
    expires = models.DateTimeField(db_index=True)
    count = models.PositiveIntegerField(default=0)


class ArticleRevision(models.Model):
    """Append-only editorial snapshots. Article holds the last approved public copy."""
    article = models.ForeignKey(Article, on_delete=models.CASCADE, related_name="revisions")
    number = models.PositiveIntegerField()
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    actor_name = models.CharField(max_length=150)
    created_at = models.DateTimeField(auto_now_add=True)
    action = models.CharField(max_length=40)
    state = models.CharField(max_length=12)
    snapshot = models.JSONField()
    cover = models.ForeignKey(MediaAsset, null=True, on_delete=models.PROTECT, related_name="revisions")
    second = models.ForeignKey(MediaAsset, null=True, on_delete=models.PROTECT, related_name="second_revisions")

    class Meta:
        ordering = ["-number"]
        constraints = [
            models.UniqueConstraint(fields=["article", "number"], name="unique_story_revision"),
        ]


PROGRAMS = {
    "dungawisko": "DungawIsko MIDSA Tutorials",
    "midsaccelerate": "MIDSAccelerate",
    "bisig": "BISIG",
    "leadership": "Leadership Development Opportunities",
    "midsakuna": "MIDSAkuna",
    "midsagakay": "MIDSAgakay",
    "midserbisyo": "MIDSerbisyo",
    "organization-fair": "Organization Fair",
    "general-assembly": "General Assembly",
    "alay-sa-graduates": "Alay sa Graduates",
    "midsapparel": "MIDSApparel",
}


class Highlight(models.Model):
    """Stable identity across editorial revisions, including withdrawal."""
    created_at = models.DateTimeField(auto_now_add=True)


class HighlightRevision(models.Model):
    highlight = models.ForeignKey(Highlight, on_delete=models.CASCADE, related_name="revisions")
    number = models.PositiveIntegerField()
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    actor_name = models.CharField(max_length=150)
    created_at = models.DateTimeField(auto_now_add=True)
    action = models.CharField(max_length=20)
    state = models.CharField(max_length=12)
    live = models.BooleanField(default=False)
    title = models.CharField(max_length=80)
    description = models.CharField(max_length=180)
    target = models.CharField(max_length=32, choices=PROGRAMS, blank=True)
    article = models.ForeignKey(Article, null=True, blank=True, on_delete=models.SET_NULL)
    position = models.PositiveSmallIntegerField(null=True, blank=True)
    cover = models.ForeignKey(MediaAsset, null=True, blank=True, on_delete=models.PROTECT,
                              related_name="highlights")
    alt = models.CharField(max_length=160, blank=True)
    credit = models.CharField(max_length=100, blank=True)

    class Meta:
        ordering = ["-number"]
        constraints = [
            models.UniqueConstraint(fields=["highlight", "number"], name="unique_highlight_revision"),
            models.UniqueConstraint(fields=["highlight"], condition=models.Q(live=True), name="one_live_revision"),
            models.CheckConstraint(condition=models.Q(target="") | models.Q(article=None),
                                   name="single_highlight_destination"),
            models.CheckConstraint(condition=models.Q(live=False) | models.Q(state="published"),
                                   name="only_approved_highlights_live"),
        ]

    @classmethod
    def published(cls):
        return cls.objects.filter(live=True, state="published").order_by(
            models.F("position").asc(nulls_last=True), "highlight_id")

    # Only queries annotated with the public article projection may produce a link.
    article_slug = None

    @staticmethod
    def live_slug():
        return models.Subquery(Article.objects.live().filter(pk=models.OuterRef("article_id")).values("slug"))

    @property
    def destination(self):
        if self.target in PROGRAMS:
            return "/about/#" + self.target
        if self.article_id and self.article_slug:
            return "/article.html?" + urlencode({"slug": self.article_slug})
        return ""

    @property
    def destination_label(self):
        if self.article_id:
            return self.article_slug or "Article unavailable (no link)"
        return PROGRAMS.get(self.target, "No link")

    @property
    def image(self):
        if self.cover_id:
            try:
                if self.cover.file.storage.exists(self.cover.file.name):
                    return "/uploads/" + self.cover.file.name.rsplit("/", 1)[-1]
            except OSError:
                pass
        return ""


class PrivateCover(models.Model):
    name = models.CharField(primary_key=True, max_length=255)
    content = models.BinaryField()
