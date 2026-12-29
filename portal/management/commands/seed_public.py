"""Explicit release seed. Only bundled public material, never a database dump."""
from datetime import date, timedelta
import os

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from portal import media
from portal.accounts import current
from portal.demo import PROGRAMS, catalog
from portal.models import Article, Category, Highlight, HighlightRevision
from resources.models import Resource, ResourceEvent, ResourceVersion
from support.knowledge_models import Source


# Navigation guidance only. Reviewers must check these links before publication.
REFERENCES = (
    ("dost-sei-helpdesk", "DOST-SEI", "DOST-SEI Helpdesk", "https://helpdesk.sei.dost.gov.ph/",
     "Where can scholars ask about scholarship benefits?",
     "Contact the DOST-SEI Helpdesk for scholarship requirements and benefit inquiries."),
    ("msu-iit-admissions", "MSU-IIT", "MSU-IIT Admissions, Scholarships and Grants",
     "https://msuiit.edu.ph/offices/admissions/index.php",
     "Where can students find MSU-IIT admissions information?",
     "Visit the MSU-IIT admissions page for information about admissions, scholarships and grants."),
)


def seed_references(steward_id, reviewer_id, reviewed_on):
    if not (steward_id and reviewer_id and reviewed_on) or steward_id == reviewer_id:
        raise CommandError("Supply distinct existing steward and reviewer IDs and the actual review date.")
    today = timezone.localdate()
    due = reviewed_on + timedelta(days=180)
    if not reviewed_on <= today < due:
        raise CommandError("Review must be current.")
    officers = get_user_model().objects.in_bulk([steward_id, reviewer_id])
    roles = {"documents.manage", "knowledge.manage"}
    if len(officers) != 2 or any(not current(u) or not (
        u.is_superuser or roles.issubset(u.groups.values_list("name", flat=True))
    ) for u in officers.values()):
        raise CommandError("Both reviewers must hold current document and knowledge permissions.")
    now = timezone.now()
    for slug, issuer, title, url, question, answer in REFERENCES:
        if not Source.objects.filter(question=question).exists():
            source = Source(question=question, passage=answer, title=title, authority=issuer,
                            version="Public directory v1", section="Contact and guidance", url=url,
                            reviewed_on=reviewed_on, effective_on=reviewed_on, expires_on=due,
                            status="approved", public=True, steward_id=steward_id,
                            reviewer_id=reviewer_id, approved_at=now)
            source.full_clean()
            source.save()
        doc, created = Resource.objects.get_or_create(slug=slug)
        if created:
            version = ResourceVersion.objects.create(
                resource=doc, number=1, title=title, category="Scholarships", summary=answer,
                issuer=issuer, source_url=url, audience="public", effective=reviewed_on, review_due=due,
                created_by_id=steward_id, approved_by_id=reviewer_id, approved_at=now)
            doc.current = version
            doc.save(update_fields=["current"])
            ResourceEvent.objects.create(version=version, actor_id=reviewer_id, action="approve")


class Command(BaseCommand):
    help = "Insert missing public reports and programs. Optionally import independently reviewed public links."

    def add_arguments(self, parser):
        parser.add_argument("--steward-id", type=int)
        parser.add_argument("--reviewer-id", type=int)
        parser.add_argument("--reviewed-on", type=date.fromisoformat)

    def handle(self, steward_id, reviewer_id, reviewed_on, **options):
        if settings.DEMO or (settings.PRODUCTION and (
                not os.environ.get("DATABASE_URL") or settings.TRANSACTION_POOL)):
            raise CommandError("Use an explicit direct/session DATABASE_URL for production seeding.")
        with transaction.atomic():
            if any(v is not None for v in (steward_id, reviewer_id, reviewed_on)):
                seed_references(steward_id, reviewer_id, reviewed_on)
            else:
                self.stdout.write("FAQ and resource publication skipped pending independent review.")
            for story in catalog():
                if Article.objects.filter(slug=story.slug).exists():
                    continue
                category, _ = Category.objects.get_or_create(
                    slug=story.category.slug, defaults={"name": story.category.name})
                raw = (settings.BASE_DIR / story.image.lstrip("/")).read_bytes()
                cover = media.store(raw, filename=f"bulletin-{story.slug}.webp")
                Article.objects.create(
                    slug=story.slug, title=story.title, category=category, author=story.author,
                    excerpt=" ".join(story.excerpt.split()[:35]), body=story.body,
                    published_at=story.published_at, status="published", cover=cover,
                    alt=story.alt, credit="MIDSA Bulletin")
            for position, program in enumerate(PROGRAMS, 1):
                target = program["destination"].split("#")[1]
                if HighlightRevision.objects.filter(target=target).exists():
                    continue
                HighlightRevision.objects.create(
                    highlight=Highlight.objects.create(), number=1, action="seed_public",
                    actor_name="Public catalog", state="published", live=True,
                    target=target, position=position, title=program["title"], description=program["description"])
        self.stdout.write("Public seed complete. Existing records preserved.")
