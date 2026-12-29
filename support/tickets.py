"""Private Help Desk. Requesters present a bearer code only in POST bodies."""
import hashlib
import secrets
from datetime import timedelta

from django import forms
from django.conf import settings
from django.core import signing
from django.db import transaction
from django.core.paginator import Paginator
from django.db.models import Exists, Q
from django.http import HttpResponse
from django.shortcuts import redirect, render
from django.urls import path
from django.utils import timezone

from django.views.decorators.http import require_http_methods

from .common import endpoint, error
from .ticket_models import Ticket, available, eligible_officers


class Intake(forms.Form):
    summary = forms.CharField(label="What do you need help with?", max_length=1500,
                              widget=forms.Textarea(attrs={"rows": 5}))
    contact = forms.EmailField(label="Reply email (optional)", required=False, max_length=254)
    consent = forms.BooleanField(label="I agree that MIDSA may store and use these details to handle my request.")
    receipt = forms.CharField(widget=forms.HiddenInput, max_length=150)

    def clean_receipt(self):
        try:
            return signing.TimestampSigner(salt="support.intake").unsign(
                self.cleaned_data["receipt"], max_age=3600
            )
        except signing.BadSignature:
            raise forms.ValidationError("This form expired. Review your request and send it again.")


class Reply(forms.Form):
    message = forms.CharField(label="Reply", max_length=1500, widget=forms.Textarea(attrs={"rows": 4}))


def purge_expired():
    _, counts = Ticket.objects.filter(expires_at__lte=timezone.now()).delete()
    return counts.get(Ticket._meta.label, 0)


def _active():
    return Ticket.objects.filter(expires_at__gt=timezone.now())


def _digest(code):
    return hashlib.sha256(code.encode()).hexdigest()


def _record(ticket, action, actor=None, message=""):
    ticket.events.create(action=action, actor=actor, message=message,
                         status=ticket.status, priority=ticket.priority)


def _missing(request):
    return error(request, 404, "Request unavailable. Return to your inbox and check again.")


def _conflict(request):
    return error(request, 409, "This request changed. Check its status before trying again.")


def _change(ticket, revision, action, actor=None, message="", **changes):
    # Compare and update in one statement, including on SQLite without row locks.
    if revision != str(ticket.revision):
        return False
    with transaction.atomic():
        target = _active().filter(pk=ticket.pk, assignee=ticket.assignee_id, revision=ticket.revision)
        if actor:
            target = target.filter(Exists(eligible_officers().filter(pk=actor.pk)))
        if changes.get("assignee"):
            target = target.filter(available())
        updated = target.update(
            revision=ticket.revision + 1, **changes
        )
        if not updated:
            return False
        ticket.refresh_from_db()
        _record(ticket, action, actor, message)
    return True


@endpoint(bucket="ticket-intake", limit=5)
@require_http_methods(["GET", "POST"])
def contact(request):
    days = getattr(settings, "SUPPORT_RETENTION_DAYS", 30)
    form = Intake(request.POST if request.method == "POST" else None)
    if form.is_bound and form.is_valid():
        data = form.cleaned_data
        code = data["receipt"]
        with transaction.atomic():
            ticket, created = Ticket.objects.get_or_create(
                reference_digest=_digest(code),
                defaults={"contact": data["contact"], "expires_at": timezone.now() + timedelta(days=days)},
            )
            if created:
                _record(ticket, "Submitted", message=data["summary"])
        return render(request, "support/ticket_contact.html", {"reference": code, "created": created,
                                                               "expires": ticket.expires_at})
    # A signed random nonce makes a double submit idempotent, even after a lost response.
    if not form.is_bound or "receipt" in form.errors:
        fresh = signing.TimestampSigner(salt="support.intake").sign(secrets.token_urlsafe(32))
        if form.is_bound:
            form.data = form.data.copy()
            form.data["receipt"] = fresh
        else:
            form.initial["receipt"] = fresh
    return render(request, "support/ticket_contact.html", {"form": form, "days": days},
                  status=400 if form.is_bound else 200)


@endpoint(bucket="ticket-status")
@require_http_methods(["GET", "POST"])
def status(request):
    if request.method == "GET":
        return render(request, "support/ticket_status.html")
    code = request.POST.get("reference", "").strip()
    ticket = _active().filter(reference_digest=_digest(code)).first() if len(code) == 43 else None
    if not ticket:
        return render(request, "support/ticket_status.html", {"missing": True}, status=404)
    form = Reply()
    action = request.POST.get("action", "view")
    if action == "reply" and ticket.status != "Resolved":
        form = Reply(request.POST)
        if form.is_valid():
            next_status = "Assigned" if ticket.assignee_id else "New"
            if not _change(ticket, request.POST.get("revision"), "Requester replied",
                           message=form.cleaned_data["message"], status=next_status):
                return _conflict(request)
            form = Reply()
    elif action != "view":
        return _conflict(request)
    assigned = ticket.assignee_id and eligible_officers().filter(pk=ticket.assignee_id).exists()
    events = list(ticket.events.order_by("pk"))
    latest_reply = None
    if assigned and ticket.status == "Waiting":
        # A later priority change can follow the last message.
        latest_reply = next((event for event in reversed(events)
                             if event.action == "Officer replied" and event.message.strip()), None)
    return render(request, "support/ticket_status.html", {
        "assigned": assigned, "latest_reply": latest_reply,
        "ticket": ticket, "events": events, "reference": code, "form": form,
    }, status=400 if form.is_bound else 200)


@endpoint(capability="helpdesk.manage")
@require_http_methods(["GET"])
def inbox(request):
    visible = _active().filter(Q(assignee=request.user) | available()).only(
        "id", "assignee", "status", "priority", "revision", "consented_at"
    )
    queue = request.GET.get("queue", "open")
    if queue == "mine":
        visible = visible.filter(assignee=request.user)
    elif queue == "unclaimed":
        visible = visible.filter(available())
    elif queue == "closed":
        visible = visible.filter(assignee=request.user, status="Resolved")
    else:
        queue = "open"
        visible = visible.exclude(status="Resolved")
    page = Paginator(visible.order_by("priority", "consented_at", "pk"), 20).get_page(request.GET.get("page"))
    return render(request, "support/ticket_inbox.html", {"tickets": page, "queue": queue})


@endpoint(capability="helpdesk.manage", bucket="ticket-update", limit=30)
@require_http_methods(["GET", "POST"])
def manage(request, pk):
    if pk > 2**63 - 1:
        return _missing(request)
    action = request.POST.get("action") if request.method == "POST" else None
    scope = available() if action == "claim" else Q(assignee=request.user)
    ticket = _active().filter(scope, pk=pk).first()
    if not ticket:
        return _missing(request)
    form = Reply()
    if request.method == "POST":
        if ticket.status == "Resolved":
            return _conflict(request)
        message = ""
        if action == "claim":
            changes = {"assignee": request.user, "status": "Assigned"}
            event = "Reassigned" if ticket.assignee_id else "Assigned"
        elif action == "reply":
            form = Reply(request.POST)
            if form.is_valid():
                message = form.cleaned_data["message"]
            changes = {"status": "Waiting"}
            event = "Officer replied"
        elif action == "release":
            changes = {"assignee": None, "status": "New"}
            event = "Returned to queue"
        elif action == "close":
            changes = {"status": "Resolved"}
            event = "Resolved"
        elif action == "priority" and request.POST.get("priority") in ("Normal", "High"):
            changes = {"priority": request.POST["priority"]}
            event = "Priority changed"
        else:
            return HttpResponse("Invalid action.", status=400)
        if not form.errors:
            if not _change(ticket, request.POST.get("revision"), event, request.user, message, **changes):
                return _conflict(request)
            return redirect("/officers/help/" if action == "release" else request.path)
    return render(request, "support/ticket_manage.html", {
        "ticket": ticket, "events": ticket.events.order_by("pk"), "form": form,
    }, status=400 if form.is_bound else 200)


urlpatterns = [
    path("help/contact/", contact, name="ticket-contact"),
    path("help/status/", status, name="ticket-status"),
    path("officers/help/", inbox, name="ticket-inbox"),
    path("officers/help/<int:pk>/", manage, name="ticket-manage"),
]
