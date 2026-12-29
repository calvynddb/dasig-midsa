"""Role-specific officer navigation and work queue."""
from django.db import DatabaseError
from django.db.models import Count, OuterRef, Q, Subquery
from django.shortcuts import redirect, render
from django.utils import timezone
from django.views.decorators.http import require_safe

from .accounts import ROLES, has_capability, officer_required
from resources.models import Resource, ResourceVersion
from support.knowledge_models import Source
from support.ticket_models import Ticket, available
from .models import Article, ArticleRevision, OfficerTerm


def navigation(request):
    if not request.user.is_authenticated or not request.path.startswith("/officers/"):
        return {}

    roles = [label for key, label in ROLES.items() if has_capability(request, key)]
    if request.user.is_superuser:
        roles = ["System administrator"]
    elif has_capability(request, "news.publish"):
        roles.remove(ROLES["news.edit"])
    links = []

    def add(section, label, action):
        links.append({"section": section, "label": label, "url": f"/officers/{section}/", "action": action})

    publish = has_capability(request, "news.publish")
    if has_capability(request, "news.edit"):
        add("news", "News", "Review drafts and schedule stories" if publish else "Write and edit drafts")
    if has_capability(request, "documents.manage"):
        add("documents", "Documents", "Check versions and review dates")
    support = has_capability(request, "helpdesk.manage")
    knowledge = has_capability(request, "knowledge.manage")
    if support:
        add("help", "Help requests", "Check assigned requests")
    if knowledge:
        add("help/knowledge", "Knowledge base", "Review answers and sources")
    if has_capability(request, "accounts.manage"):
        add("accounts", "Administration", "Manage officer access")
    # Knowledge URLs are nested under Help. Mark only the most specific desk.
    current = next((link for link in reversed(links) if request.path.startswith(link["url"])), None)
    if current:
        current["current"] = True
    return {"officer_links": links, "officer_roles": roles, "officer_section": current}


def _news_summary():
    latest = ArticleRevision.objects.filter(article=OuterRef("pk")).values("state")[:1]
    return Article.objects.annotate(stage=Subquery(latest)).aggregate(
        drafts=Count("pk", filter=Q(stage="draft") | Q(stage=None, status="draft")),
        review=Count("pk", filter=Q(stage="review")),
        scheduled=Count("pk", filter=Q(status="published", published_at__gt=timezone.localdate())),
    )


def summary(section, user):
    if section == "documents":
        newest = ResourceVersion.objects.filter(resource=OuterRef("pk")).order_by("-number")
        pending = Resource.objects.annotate(latest=Subquery(newest.values("pk")[:1])).filter(
            latest__in=ResourceVersion.objects.filter(approved_at=None).values("pk"))
        due = Resource.objects.filter(current__review_due__lte=timezone.localdate())
        waiting, overdue = pending.count(), due.count()
        return f"{waiting} awaiting approval · {overdue} overdue", bool(waiting or overdue)
    if section == "help":
        active = Ticket.objects.filter(expires_at__gt=timezone.now()).exclude(status="Resolved")
        assigned, unclaimed = active.filter(assignee=user).count(), active.filter(available()).count()
        return f"{assigned} assigned to you · {unclaimed} unclaimed", bool(assigned or unclaimed)
    if section == "help/knowledge":
        drafts = Source.objects.filter(status="draft").count()
        return f"{drafts} awaiting review · {Source.objects.current().count()} current", bool(drafts)
    if section == "accounts":
        active = OfficerTerm.objects.filter(user__is_active=True, ends_on__gte=timezone.localdate())
        return f"{active.count()} active terms", False


@officer_required()
@require_safe
def workspace(request):
    context = navigation(request)
    for link in context["officer_links"]:
        try:
            if link["section"] == "news":
                counts = context["news_counts"] = _news_summary()
                link["pending"] = bool(counts["drafts"] or counts["review"])
                if counts["drafts"] and not counts["scheduled"] and has_capability(request, "news.publish"):
                    link["action"] = "Review drafts"
            else:
                link["summary"], link["pending"] = summary(link["section"], request.user)
        except DatabaseError:
            link["unavailable"] = True
    # Keep navigation order stable even as work changes.
    context["queue"] = sorted(context["officer_links"], key=lambda link: not link.get("pending"))
    return render(request, "officers/workspace.html", context)


@officer_required()
@require_safe
def legacy_entry(request):
    return redirect("/officers/news/" if has_capability(request, "news.edit") else "/officers/")
