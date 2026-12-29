"""Public reading pages. All story queries start at the publication boundary."""
import re
from pathlib import Path
from urllib.parse import urlencode

from django.conf import settings
from django.core.paginator import Paginator
from django.db import DatabaseError
from django.db.models import Case, Q, When
from django.shortcuts import render
from django.utils.html import escape, format_html, format_html_join
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_safe

from support.public import Query
from .models import Article, HighlightRevision


# MIDSA organizational publication, page 6. Shared even during news outages.
ACADEMIC_YEAR = "2026–2027"
COHORTS = (("Seniors", 244), ("Juniors", 209), ("Sophomores", 205), ("Freshies", 139))
SCHOLAR_TOTAL = sum(count for _, count in COHORTS)


def picture(story):
    if story.cover_id:
        if story.cover.file.name == f"covers/bulletin-{story.slug}.webp":
            return f"/assets/{story.slug}.webp"
        return "/uploads/" + Path(story.cover.file.name).name
    return story.external_cover


def headline(title):
    # Keep hyphenated words together without changing copied text or metadata.
    if "-" not in title:
        return title
    return format_html_join("", "{}", (
        (format_html("<span>{}</span>", part) if "-" in part else part,)
        for part in re.findall(r"\s+|\S+", title)
    ))


def first_author(byline):
    name = byline.strip().removeprefix("//").partition(",")[0].strip()
    return re.sub(r"\s+via\s+MIDSA\s*Bulletin$", "", name, flags=re.IGNORECASE).strip()


def preview_lead(text):
    words = list(re.finditer(r"\S+", text))
    if not words:
        return ""
    prefix = text[:words[min(len(words), 35) - 1].end()]
    return prefix.rstrip(".,;:!?…—–- \t\r\n") + "...."


def summaries(stories):
    # Keep even very long bodies out of list queries.
    rows = list(stories.only("slug", "title", "published_at", "featured", "excerpt", "author", "alt",
                             "external_cover", "second_id", "category__name", "cover__file"))
    for row in rows:
        row.image = picture(row)
        row.headline = headline(row.title)
    return rows


def home(live, params):
    if settings.DEMO:
        from .demo import PROGRAMS
        return dict(title="MIDSA Bulletin", path="/", stories=live[:4], highlights=PROGRAMS,
                    description="MIDSA Bulletin reports by event date.")
    entries = HighlightRevision.published().annotate(article_slug=HighlightRevision.live_slug()).select_related(
        "cover").only("title", "description", "action", "target", "article_id", "cover__file", "alt", "credit")
    stories = summaries(live.order_by("-featured", "-published_at", "-id")[:4])
    return dict(title="MSU-IIT DOST Scholars’ Association", path="/",
                description="MIDSA news, resources and help for MSU-IIT DOST scholars.",
                stories=stories, highlights=list(entries), question_form=Query(),
                screen_configured=settings.HELP_PROVIDER is not None and settings.HELP_PROVIDER_MONTHLY_CALLS > 0)


def about(live, params):
    return dict(title="About MIDSA", path="/about/",
                description="Meet the MSU-IIT DOST Scholars’ Association, explore our Patriot Scholar "
                            "values and programs, and contact us about tutoring, events or partnerships.")


def filters(params):
    return {key: params[key].strip()[:limit] for key, limit in
            (("q", 300), ("category", 50), ("year", 4), ("page", 8))
            if params.get(key, "").strip()}


def archive(live, params):
    state = filters(params)
    if settings.DEMO:
        categories = {item.category.slug: item.category.name for item in live}
        years = sorted({str(item.published_at.year) for item in live}, reverse=True)
    else:
        categories = dict(live.order_by("category__name").values_list(
            "category__slug", "category__name").distinct())
        years = [str(day.year) for day in live.dates("published_at", "year", order="DESC")]
    notices = []
    results = live
    for key, options, field in (("category", categories, "category__slug"),
                                ("year", years, "published_at__year")):
        if key in state:
            if state[key] in options:
                if settings.DEMO:
                    results = [item for item in results if state[key] == (
                        item.category.slug if key == "category" else str(item.published_at.year))]
                else:
                    results = results.filter(**{field: state[key]})
            else:
                label = "years" if key == "year" else "categories"
                notices.append(f"That {key} is unavailable. Showing all {label}.")
                del state[key]
    if q := state.get("q"):
        if settings.DEMO:
            results = [item for item in results if q.casefold() in (item.title + " " + item.excerpt).casefold()]
        else:
            results = results.filter(Q(title__icontains=q) | Q(excerpt__icontains=q))
    page = Paginator(results, 9).get_page(state.pop("page", "1"))
    query = urlencode(state)
    if page.number > 1:
        state["page"] = page.number
    suffix = urlencode(state)
    return dict(title="News archive", description="Search MIDSA news and announcements by category and year.",
                path="/news.html" + ("?" + suffix if suffix else ""), categories=categories,
                years=years, state=state, notices=notices, page=page,
                active_category=categories.get(state.get("category")),
                filter_count=sum(key in state for key in ("category", "year")),
                query=query, suffix=suffix, stories=page.object_list if settings.DEMO else summaries(page.object_list))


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
    slug = params.get("slug", "")
    story = (next((item for item in live if item.slug == slug), None) if settings.DEMO
             else live.select_related("second").filter(slug=slug).first())
    if not story:
        return dict(title="Story not found", status=404)
    if settings.DEMO:
        related = sorted((item for item in live if item != story), key=lambda item: item.category != story.category)
    else:
        story.image = picture(story)
        if story.image.startswith("/assets/") and not story.second_id:
            from .demo import catalog
            original = next((item for item in catalog() if item.slug == story.slug), None)
            if original:
                story.hashtags, story.source = original.hashtags, original.source
        if story.second_id:
            story.second_image = "/uploads/" + Path(story.second.file.name).name
        story.headline = headline(story.title)
        related = summaries(live.exclude(pk=story.pk).order_by(
            Case(When(category_id=story.category_id, then=0), default=1), "-published_at", "-id")[:3])
    return dict(title=story.title, story=story, content="".join(body_html(story.body)),
                description=story.excerpt or story.body.replace("**", "").replace("## ", "")[:180] or story.title,
                path="/article.html?" + urlencode({"slug": story.slug}),
                suffix=urlencode(filters(params)), stories=related[:3])


@never_cache
@require_safe
def page(request, section):
    try:
        if settings.DEMO:
            from .demo import catalog
            live = catalog()
        else:
            live = Article.objects.live().select_related("category", "cover").order_by("-published_at", "-id")
        context = section(live, request.GET)
    except DatabaseError:
        context = dict(title="News temporarily unavailable", status=503)
    for item in context.get("stories", ()):
        item.preview = preview_lead(item.excerpt)
        item.first_author = first_author(item.author)
    if section in (home, about):
        context.update(dots=[(label, range(count)) for label, count in COHORTS], academic_year=ACADEMIC_YEAR, cohorts=COHORTS, scholar_total=SCHOLAR_TOTAL)
    if "path" in context:
        context["canonical"] = request.build_absolute_uri(context["path"])
        image = getattr(context.get("story"), "image", "") or "/assets/logo.png"
        context["share_image"] = request.build_absolute_uri(image)
    return render(request, f"reading/{section.__name__}.html",
                  dict(context, demo=settings.DEMO, section=section.__name__), status=context.get("status", 200))
