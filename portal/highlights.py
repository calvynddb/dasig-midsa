"""Officer-managed Home entries. Only approval moves the public copy forward."""
from copy import copy

from django import forms
from django.conf import settings
from django.core.exceptions import PermissionDenied
from django.core.paginator import Paginator
from django.db import IntegrityError, transaction
from django.db.models import Exists, OuterRef
from django.forms.models import model_to_dict
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import path
from django.views.decorators.http import require_http_methods, require_safe

from . import media
from .editorial import officer
from .models import Article, Highlight, HighlightRevision, MediaAsset
from .workflow import actions


class CoverChoice(forms.ModelChoiceField):
    def label_from_instance(self, asset):
        return f"{asset.original_name or asset.file.name} (#{asset.pk})"


class ArticleChoice(forms.ModelChoiceField):
    def label_from_instance(self, article):
        return f"{article.title} ({article.slug})"


class HighlightForm(forms.ModelForm):
    article = ArticleChoice(Article.objects.none(), required=False, label="Published article",
                            empty_label="No article")
    cover = CoverChoice(MediaAsset.objects.order_by("-pk"), required=False,
                        label="Existing image", empty_label="No image")
    image = forms.FileField(required=False, label="Upload a replacement",
                            help_text="JPG, PNG, GIF or WebP up to 5 MB. Overrides the selection above.")
    position = forms.IntegerField(required=False, min_value=0, max_value=999, label="Display order",
                                  help_text="Lower numbers first. Blank entries follow, oldest first.")

    class Meta:
        model = HighlightRevision
        fields = ("title", "description", "target", "article", "position", "cover", "image", "alt", "credit")
        help_texts = {"target": "Choose a program or a published article, or leave both blank for no link."}
        labels = {"target": "About program", "alt": "Image description", "credit": "Image credit"}
        widgets = {"description": forms.Textarea(attrs={"rows": 3})}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["article"].queryset = Article.objects.live().only("title", "slug").order_by("title", "pk")

    def clean(self):
        data = super().clean()
        if data.get("target") and data.get("article"):
            self.add_error("article", "Choose only one destination.")
        upload = data.get("image")
        cover = data.get("cover")
        if upload and upload.size > settings.DATA_UPLOAD_MAX_MEMORY_SIZE:
            self.add_error("image", "Choose a file up to 5 MB.")
        if cover and not upload and not cover.file.storage.exists(cover.file.name):
            self.add_error("cover", "Missing image. Select another or choose No image.")
        if upload or cover:
            for field in ("alt", "credit"):
                if not data.get(field):
                    self.add_error(field, "Required with an image.")
        else:
            data["alt"] = data["credit"] = ""
        return data


@officer
@require_safe
def queue(request, edit, publish):
    siblings = HighlightRevision.objects.filter(highlight_id=OuterRef("highlight_id"))
    rows = HighlightRevision.objects.filter(~Exists(siblings.filter(number__gt=OuterRef("number"))))
    rows = rows.annotate(article_slug=HighlightRevision.live_slug(), visible=Exists(siblings.filter(live=True))).order_by("-pk")
    return render(request, "news/highlights.html", {"page": Paginator(rows, 30).get_page(request.GET.get("page"))})


def write(user, latest, action, form):
    state = {"approve": "published", "submit": "review", "archive": "archived", "hide": "hidden"}.get(
        action, "draft")
    # Decisions copy the stored submission, never fields supplied by the reviewer.
    revision = form.save(commit=False) if form else copy(latest)
    revision.pk = None
    revision.number = latest.number + 1 if latest else 1
    revision.action = action
    revision.actor = user
    revision.actor_name = user.get_username()
    revision.state = state
    revision.live = action == "approve"
    asset = None
    try:
        with transaction.atomic():
            if latest:
                revision.highlight = latest.highlight
            else:
                revision.highlight = Highlight.objects.create()
            if form and (upload := form.cleaned_data["image"]):
                asset = media.store(upload.read(), upload.name)
                asset.uploaded_by = user
                asset.save(update_fields=["uploaded_by"])
                revision.cover = asset
            if action in ("approve", "archive", "hide"):
                revision.highlight.revisions.filter(live=True).update(live=False)
            revision.save(force_insert=True)
    except Exception:
        if asset:
            asset.file.delete(save=False)
        raise
    return revision.highlight_id


@officer
@require_http_methods(["GET", "HEAD", "POST"])
def editor(request, edit, publish, pk=None):
    item = get_object_or_404(Highlight, pk=pk) if pk is not None else None
    latest = (item.revisions.select_related("cover").annotate(article_slug=HighlightRevision.live_slug()).first()
              if item else None)
    live = item.revisions.filter(live=True).first() if item else None
    version = latest.number if latest else 0
    buttons = actions(latest.state if latest else "draft", bool(live), edit, publish)
    if not latest:
        buttons.pop("archive", None)
    elif latest.actor_id in (None, request.user.pk):
        buttons.pop("approve", None)
    if live and publish:
        buttons["hide"] = "Hide from Home"
    action = request.POST.get("action")
    editing = action in ("save", "submit")
    initial = model_to_dict(latest, fields=HighlightForm.Meta.fields) if latest else {}
    form = HighlightForm(request.POST if editing else None, request.FILES if editing else None, initial=initial)
    notice, status = "", 200
    if request.method == "POST":
        if action not in buttons:
            raise PermissionDenied
        if request.POST.get("version") != str(version):
            notice, status = "Entry changed. Reload before continuing.", 409
        elif editing and not form.is_valid():
            upload = request.FILES.get("image")
            status = 413 if upload and upload.size > settings.DATA_UPLOAD_MAX_MEMORY_SIZE else 400
        elif action == "approve" and latest.cover_id and not latest.image:
            notice, status = "Missing image. Return to draft and replace it.", 400
        else:
            try:
                saved = write(request.user, latest, action, form if editing else None)
                return redirect("highlight-editor", pk=saved)
            except IntegrityError:
                notice, status = "Entry changed. Reload and check the queue.", 409
            except ValueError as error:
                notice, status = str(error), 400
    return render(request, "news/highlight.html", dict(
        form=form, latest=latest, live=live, version=version, buttons=buttons, notice=notice,
        conflict=status == 409, history=item.revisions.all()[:10] if item else [],
    ), status=status)


patterns = [
    path("", queue, name="highlights"),
    path("new/", editor, name="highlight-new"),
    path("<int:pk>/", editor, name="highlight-editor"),
]
