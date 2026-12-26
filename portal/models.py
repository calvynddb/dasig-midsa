from django.conf import settings
from django.db import models
from django.utils import timezone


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
    external_cover = models.URLField(max_length=2048, blank=True)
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
