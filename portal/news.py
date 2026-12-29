"""News validation and the shared public/editor response format."""
import re
from datetime import date
from pathlib import Path

from django.core.exceptions import ValidationError
from django.db import DatabaseError, IntegrityError, transaction
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_safe
from django.utils import timezone

from .models import Article, Category, MediaAsset, validate_external_cover

SLUG = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")
LOCAL = re.compile(r"/uploads/([\w-]+\.(?:png|jpg|jpeg|gif|webp))")
LIMITS = {"title": 200, "alt": 240, "caption": 240, "credit": 200,
          "excerpt": 300, "author": 100, "body": 100000}


def today():
    return timezone.localdate().isoformat()


def serialize(article, editor=True):
    item = {key: getattr(article, key) for key in LIMITS}
    item.update(slug=article.slug, category=article.category.slug, featured=article.featured,
                publishedAt=article.published_at.isoformat(),
                cover="/uploads/" + Path(article.cover.file.name).name
                if article.cover_id else article.external_cover)
    if article.second_id:
        item.update(second="/uploads/" + Path(article.second.file.name).name, second_alt=article.second_alt)
    if editor:
        item["status"] = article.status
    return item


def feed(editor=False):
    stories = Article.objects.select_related("category", "cover", "second").order_by("id")
    if not editor:
        stories = stories.live()
    data = {"categories": list(Category.objects.order_by("id").values("slug", "name")),
            "articles": [serialize(article, editor) for article in stories]}
    if editor:
        data["today"] = today()
    return data


def clean(data, old=None, *, categories=None, covers=None):
    fields = {}
    for key, limit in LIMITS.items():
        value = str(data.get(key, ""))[:limit]
        fields[key] = value if key == "body" else value.strip()
    if not fields["title"]:
        raise ValueError("Title is required.")
    slug = str(data.get("slug") or "").strip().lower() or re.sub(
        r"[^a-z0-9]+", "-", fields["title"].lower()).strip("-")[:80]
    if not SLUG.fullmatch(slug) or len(slug) > 255:
        raise ValueError("Slug can use lowercase letters, numbers and hyphens only.")
    if old and slug != old:
        raise ValueError("Existing story addresses cannot change.")
    key = data.get("category")
    if not isinstance(key, str):
        raise ValueError("Choose a category.")
    category = categories.get(key) if categories is not None else Category.objects.filter(slug=key).first()
    if not category:
        raise ValueError("Choose a category.")
    url = str(data.get("cover") or "").strip()
    cover = None
    if match := LOCAL.fullmatch(url):
        name = match[1]
        if covers is not None:
            cover = covers.get(name)
            if not cover:
                raise ValueError(f"Missing or invalid cover: {name}")
        else:
            cover = MediaAsset.objects.filter(file="covers/" + name).first()
            if not cover or not cover.file.storage.exists(cover.file.name):
                raise ValueError("Cover image is missing.")
        url = ""
    elif url:
        try:
            validate_external_cover(url)
        except ValidationError:
            raise ValueError("Cover must be an uploaded image or an https:// link.") from None
    second = None
    second_alt = ""
    if data.get("second"):
        match = LOCAL.fullmatch(str(data["second"]))
        second_alt = str(data.get("second_alt") or "").strip()
        if not match or covers is not None or not (cover or url) or not 0 < len(second_alt) <= 240:
            raise ValueError("A second panel needs a cover, an uploaded image and a description.")
        second = MediaAsset.objects.filter(file="covers/" + match[1]).first()
        if not second or second == cover or not second.file.storage.exists(second.file.name):
            raise ValueError("Choose a separate, available second image.")
    pub = str(data.get("publishedAt") or today())
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", pub):
        raise ValueError("Invalid date.")
    return dict(fields, slug=slug, category=category, cover=cover, external_cover=url,
                second=second, second_alt=second_alt,
                published_at=date.fromisoformat(pub), featured=bool(data.get("featured")),
                status="published" if data.get("status") == "published" else "draft")


def save(data, slug=None):
    try:
        with transaction.atomic():
            article = Article.objects.get(slug=slug) if slug else Article()
            for key, value in clean(data, slug).items():
                setattr(article, key, value)
            article.save(force_update=bool(slug))
            return serialize(article)
    except IntegrityError:
        if not slug and Article.objects.filter(slug=article.slug).exists():
            raise ValueError("That slug is already used.") from None
        raise


@never_cache
@require_safe
def public_feed(request):
    try:
        return JsonResponse(feed())
    except (DatabaseError, OSError):
        return JsonResponse({"error": "Storage unavailable."}, status=503)
