"""Officer review queue for explicitly public, externally issued guidance."""
from django import forms
from django.core.exceptions import ValidationError
from django.core.paginator import Paginator
from django.db import transaction
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import path
from django.utils import timezone
from django.views.decorators.http import require_http_methods, require_POST

from .common import endpoint, error
from .knowledge_models import Source

ROOT = "officers/help/knowledge/"
manage = endpoint("knowledge.manage", bucket="knowledge", limit=30)


class SourceForm(forms.ModelForm):
    class Meta:
        model = Source
        fields = ("question", "passage", "title", "authority", "version", "section",
                  "url", "effective_on", "expires_on", "public")
        labels = {
            "passage": "Answer passage", "title": "Source title", "authority": "Issuing office",
            "section": "Section or page", "url": "Canonical HTTPS link",
            "public": "I verified that the source and passage are public.",
        }
        help_texts = {"expires_on": "First day the answer must be hidden for review (Manila time)."}
        widgets = {
            "effective_on": forms.DateInput(format="%Y-%m-%d", attrs={"type": "date"}),
            "expires_on": forms.DateInput(format="%Y-%m-%d", attrs={"type": "date"}),
        }


@manage
@require_http_methods(["GET", "HEAD", "POST"])
def queue(request, previous=None):
    old = None
    if previous is not None:
        old = get_object_or_404(Source, pk=previous, status="approved")
    initial = {k: getattr(old, k) for k in SourceForm.Meta.fields if k != "public"} if old else {}
    form = SourceForm(request.POST if request.method == "POST" else None, initial=initial, label_suffix="")
    if request.method == "POST" and form.is_valid():
        draft = form.save(commit=False)
        draft.steward = request.user
        draft.replaces = old
        draft.save()
        return redirect("/" + ROOT)
    entries = Source.objects.select_related("steward", "reviewer", "withdrawn_by").order_by("-pk")
    return render(request, "support/knowledge.html", {
        "form": form, "previous": old, "today": timezone.localdate(),
        "entries": Paginator(entries, 15).get_page(request.GET.get("page")),
    }, status=400 if form.errors else 200)


@manage
@require_POST
@transaction.atomic
def approve(request, pk):
    item = get_object_or_404(Source.objects.select_for_update(), pk=pk)
    today = timezone.localdate()
    if item.status != "draft" or not item.public or item.expires_on <= today:
        return error(request, 409, "Only unexpired drafts marked public can be approved.")
    if request.user.pk == item.steward_id:
        return error(request, 403, "Another officer must review this entry.")
    if item.replaces_id and item.effective_on > today:
        return error(request, 409, "Approve this replacement when it takes effect.")
    item.status = "approved"
    item.reviewer = request.user
    item.reviewed_on = today
    item.approved_at = timezone.now()
    try:
        item.full_clean()
    except ValidationError:
        return error(request, 400, "Check the source and submit a corrected draft.")
    if item.replaces_id:
        changed = Source.objects.filter(pk=item.replaces_id, status="approved").update(status="superseded")
        if not changed:
            return error(request, 409, "The original entry changed. Review the latest version.")
    item.save(update_fields=["status", "reviewer", "reviewed_on", "approved_at"])
    return redirect("/" + ROOT)


@manage
@require_POST
def withdraw(request, pk):
    changed = Source.objects.filter(pk=pk, status__in=["draft", "approved"]).update(
        status="withdrawn", withdrawn_by=request.user, withdrawn_at=timezone.now(),
    )
    if not changed:
        return error(request, 409, "The entry is no longer active.")
    return redirect("/" + ROOT)


urlpatterns = [
    path(ROOT, queue),
    path(ROOT + "<int:previous>/replace/", queue),
    path(ROOT + "<int:pk>/approve/", approve),
    path(ROOT + "<int:pk>/withdraw/", withdraw),
]
