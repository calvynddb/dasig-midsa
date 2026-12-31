"""Bundled public catalog for explicit seeding and published story metadata."""
import json
from datetime import date
from pathlib import Path
from types import SimpleNamespace

from django.utils.text import slugify


PROGRAMS = (
    dict(title="DungawIsko MIDSA Tutorials", destination="/about/#dungawisko",
         description="Scholars lead review sessions on challenging subjects before major exams."),
    dict(title="BISIG", destination="/about/#bisig",
         description="Webinars cover stress management, finance, leadership and health."),
    dict(title="MIDSAkuna", destination="/about/#midsakuna",
         description="Scholars learn disaster preparedness and practical response skills."),
    dict(title="MIDSAccelerate", destination="/about/#midsaccelerate",
         description="Mentoring and review for aspiring DOST-SEI scholars."),
    dict(title="MIDSerbisyo", destination="/about/#midserbisyo",
         description="Printing, water refills and supplies for scholars."),
)


def catalog():
    reports = json.loads(Path(__file__).with_name("bulletin.json").read_text(encoding="utf-8-sig"))
    stories = []
    for report in reports:
        paragraphs = report["paragraphs"]
        title = report["title"]
        category = SimpleNamespace(name=report["category"], slug=slugify(report["category"]))
        stories.append(SimpleNamespace(
            slug=report["slug"], title=title, category=category,
            author=report["byline"], source=report["source"], hashtags=report["hashtags"],
            excerpt=paragraphs[0], body="\n\n".join(paragraphs),
            published_at=date.fromisoformat(report["eventDate"]),
            preview_path=f"/assets/{report['slug']}",
            image=f"/assets/{report['slug']}.webp", alt=f"MIDSA Bulletin spread for {title}",
        ))
    return sorted(stories, key=lambda story: story.published_at, reverse=True)
