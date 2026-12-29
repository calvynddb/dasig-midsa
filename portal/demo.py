"""Read-only catalog. No ORM, stateful services or officer endpoints."""
import json
from datetime import date
from pathlib import Path
from types import SimpleNamespace

from django.shortcuts import render
from django.urls import path
from django.utils.text import slugify
from django.views.decorators.http import require_safe

from .reading import headline


def catalog():
    reports = json.loads(Path(__file__).with_name("bulletin.json").read_text(encoding="utf-8-sig"))
    stories = []
    for report in reports:
        images = ["/assets/" + photo[0] for photo in report["photos"]]
        title = report["title"]
        category = SimpleNamespace(name=report["category"], slug=slugify(report["category"]))
        stories.append(SimpleNamespace(
            slug=report["slug"], title=title, headline=headline(title), category=category,
            author=report["authors"], source=report["source"], excerpt=report["excerpt"],
            body=report["body"], published_at=date.fromisoformat(report["eventDate"]),
            image=images[0], alt=f"MIDSA Bulletin, {title}, panel 1",
            second_image=images[1] if len(images) > 1 else "", second_alt=f"{title}, panel 2",
        ))
    return sorted(stories, key=lambda story: story.published_at, reverse=True)


@require_safe
def information(request, title):
    return render(request, "reading/demo.html", dict(title=title, demo=True))


demo_pages = [
    path("resources/", information, {"title": "Resources"}),
    path("help/", information, {"title": "Help Desk"}),
    path("help/contact/", information, {"title": "Help Desk"}),
]
