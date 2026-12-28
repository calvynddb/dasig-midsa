"""Public reading pages. All story queries start at the publication boundary."""
import re
from pathlib import Path
from urllib.parse import urlencode

from django.conf import settings
from django.core.paginator import Paginator
from django.db import DatabaseError
from django.db.models import Case, Q, When
from django.shortcuts import render
from django.utils.html import escape
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_safe

from .models import Article


def picture(story):
    if story.cover_id:
        return "/uploads/" + Path(story.cover.file.name).name
    return story.external_cover


def summaries(stories):
    # Keep even very long bodies out of list queries.
    rows = list(stories.only("slug", "title", "published_at", "featured", "excerpt", "alt",
                             "external_cover", "category__name", "cover__file"))
    for row in rows:
        row.image = picture(row)
    return rows


def mosaic(live):
    # Communications clears a particular cover, not every future edit of its story.
    approved = getattr(settings, "MIDSA_MOSAIC_COVERS", {})
    if not approved:
        return []
    pairs = live.filter(slug__in=approved, cover__isnull=False).values_list(
        "slug", "cover__checksum", "cover__file"
    )
    files = {slug: "/uploads/" + Path(name).name for slug, digest, name in pairs
             if digest and approved[slug] == digest}
    return list(dict.fromkeys(files[key] for key in approved if key in files))[:4]


def home(live, params):
    return dict(title="MSU-IIT DOST Scholars’ Association", path="/",
                description="MIDSA news, resources and help for MSU-IIT DOST scholars.",
                stories=summaries(live.order_by("-featured", "-published_at", "-id")[:3]),
                photos=(mosaic(live) + [None] * 4)[:4])


def filters(params):
    return {key: params[key].strip()[:limit] for key, limit in
            (("q", 300), ("category", 50), ("year", 4), ("page", 8))
            if params.get(key, "").strip()}


def archive(live, params):
    state = filters(params)
    categories = dict(live.order_by("category__name").values_list(
        "category__slug", "category__name").distinct())
    years = [str(day.year) for day in live.dates("published_at", "year", order="DESC")]
    notices = []
    results = live
    for key, options, field in (("category", categories, "category__slug"),
                                ("year", years, "published_at__year")):
        if key in state:
            if state[key] in options:
                results = results.filter(**{field: state[key]})
            else:
                label = "years" if key == "year" else "categories"
                notices.append(f"That {key} is unavailable. Showing all {label}.")
                del state[key]
    if q := state.get("q"):
        results = results.filter(Q(title__icontains=q) | Q(excerpt__icontains=q))
    page = Paginator(results, 9).get_page(state.pop("page", "1"))
    query = urlencode(state)
    if page.number > 1:
        state["page"] = page.number
    suffix = urlencode(state)
    return dict(title="News archive", description="Search MIDSA news and announcements by category and year.",
                path="/news.html" + ("?" + suffix if suffix else ""), categories=categories,
                years=years, state=state, notices=notices, page=page,
                query=query, suffix=suffix, stories=summaries(page.object_list))


def body_html(body):
    # Mirror the editor preview. Escape before introducing the three supported formats.
    for block in re.split(r"\n{2,}", body.replace("\r\n", "\n")):
        text = str(escape(block.strip()))
        if text.startswith("## "):
            yield "<h2>" + text[3:] + "</h2>"
        elif text:
            text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
            yield "<p>" + text.replace("\n", "<br>") + "</p>"


def article(live, params):
    story = live.filter(slug=params.get("slug", "")).first()
    if not story:
        return dict(title="Story not found", status=404)
    story.image = picture(story)
    related = live.exclude(pk=story.pk).order_by(
        Case(When(category_id=story.category_id, then=0), default=1), "-published_at", "-id")
    return dict(title=story.title, story=story, content="".join(body_html(story.body)),
                description=story.excerpt or story.body.replace("**", "").replace("## ", "")[:180] or story.title,
                path="/article.html?" + urlencode({"slug": story.slug}),
                suffix=urlencode(filters(params)), stories=summaries(related[:3]))


@never_cache
@require_safe
def page(request, section):
    try:
        live = Article.objects.live().select_related("category", "cover").order_by("-published_at", "-id")
        context = section(live, request.GET)
    except DatabaseError:
        context = dict(title="News temporarily unavailable", status=503, photos=[None] * 4)
    if "path" in context:
        context["canonical"] = request.build_absolute_uri(context["path"])
        image = getattr(context.get("story"), "image", "") or "/assets/logo.png"
        context["share_image"] = request.build_absolute_uri(image)
    return render(request, f"reading/{section.__name__}.html",
                  dict(context, section=section.__name__), status=context.get("status", 200))
