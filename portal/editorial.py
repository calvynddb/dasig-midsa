"""Officer-only news queue, review and version history."""
from functools import wraps

from django import forms
from django.conf import settings
from django.core.exceptions import PermissionDenied, RequestDataTooBig
from django.core.paginator import Paginator
from django.db import DatabaseError, IntegrityError, transaction
from django.db.models import OuterRef, Q, Subquery
from django.db.models.fields.json import KT
from django.http import HttpResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import path
from django.utils import timezone
from django.utils.text import slugify
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods, require_safe

from . import media, news
from .access import allowed
from .models import Article, ArticleRevision, Category
from .workflow import actions, blocks, display_state


def officer(view):
    @never_cache
    @wraps(view)
    def checked(request, *args, **kwargs):
        try:
            edit = allowed(request, "news.edit")
            publish = allowed(request, "news.publish")
            if not (edit or publish):
                raise PermissionDenied
            return view(request, edit, publish, *args, **kwargs)
        except RequestDataTooBig:
            return HttpResponse("Upload too large.", status=413)
        except (DatabaseError, OSError):
            return HttpResponse("Storage unavailable. Please retry.", status=503)
    return checked


class StoryForm(forms.Form):
    title = forms.CharField(max_length=200)
    slug = forms.RegexField("^" + news.SLUG.pattern + "$", max_length=255, required=False,
                            help_text="Leave blank to use the title. The address is permanent.",
                            error_messages={"invalid": "Use lowercase letters, digits and single hyphens."})
    category = forms.ChoiceField()
    author = forms.CharField(max_length=100, label="Public byline", required=False)
    excerpt = forms.CharField(max_length=300, required=False, widget=forms.Textarea(attrs={"rows": 3}))
    body = forms.CharField(max_length=100000, widget=forms.Textarea(attrs={"rows": 14}),
                           help_text="Separate paragraphs with a blank line. Use ## for headings and **bold** for emphasis.")
    publishedAt = forms.DateField(label="Publication date in Manila", input_formats=["%Y-%m-%d"],
                                  widget=forms.DateInput(format="%Y-%m-%d", attrs={"type": "date"}),
                                  help_text="After approval, future stories go live at midnight on this date.")
    featured = forms.BooleanField(required=False, label="Feature on the home page")
    image = forms.FileField(required=False, label="New cover", help_text="JPG, PNG, GIF or WebP up to 5 MB.")
    remove = forms.BooleanField(required=False, label="Remove current cover")
    alt = forms.CharField(max_length=240, required=False, label="Cover description")
    second_upload = forms.FileField(required=False, label="Second panel (optional, up to 5 MB)")
    second_alt = forms.CharField(max_length=240, required=False, label="Second panel description")
    remove_second = forms.BooleanField(required=False, label="Remove second panel")
    caption = forms.CharField(max_length=240, required=False)
    credit = forms.CharField(max_length=200, required=False, label="Image credit")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["category"].choices = Category.objects.order_by("name").values_list("slug", "name")
        if self.initial.get("slug"):
            self.fields["slug"].disabled = True
            self.fields["slug"].help_text = "Permanent article address."

    def clean_body(self):
        # HTML form posts use CRLF. The public renderer splits on pairs of LF.
        return self.cleaned_data["body"].replace("\r\n", "\n").replace("\r", "\n")

    def clean(self):
        data = super().clean()
        if "slug" in data and not self.initial.get("slug"):
            slug = data["slug"] or slugify(data.get("title", ""))[:80].rstrip("-")
            if not news.SLUG.fullmatch(slug):
                self.add_error("slug", "Enter an address using lowercase letters, digits and hyphens.")
            elif Article.objects.filter(slug=slug).exists():
                self.add_error("slug", "That address is taken.")
            else:
                data["slug"] = slug
        upload = data.get("image")
        data["cover"] = "" if data.get("remove") else self.initial.get("cover", "")
        if upload and data.get("remove"):
            self.add_error("image", "Choose replacement or removal.")
        if upload and upload.size > settings.DATA_UPLOAD_MAX_MEMORY_SIZE:
            self.add_error("image", "Choose a file up to 5 MB.")
        if upload or data["cover"]:
            for key in ("alt", "credit"):
                if not data.get(key):
                    self.add_error(key, "Required with a cover.")
        second = data.get("second_upload")
        data["second"] = "" if data.get("remove_second") else self.initial.get("second", "")
        if second and data.get("remove_second"):
            self.add_error("second_upload", "Choose replacement or removal.")
        if second and second.size > settings.DATA_UPLOAD_MAX_MEMORY_SIZE:
            self.add_error("second_upload", "Choose a file up to 5 MB.")
        if second or data["second"]:
            if not (upload or data["cover"]):
                self.add_error("image", "Keep a cover or remove both panels.")
            if not data.get("second_alt"):
                self.add_error("second_alt", "Describe the second panel.")
        return data


@officer
@require_safe
def queue(request, edit, publish):
    latest = ArticleRevision.objects.filter(article=OuterRef("pk")).annotate(
        headline=KT("snapshot__title"), section=KT("snapshot__category"))
    stories = Article.objects.annotate(
        last_id=Subquery(latest.values("id")[:1]),
        changed=Subquery(latest.values("created_at")[:1]),
        working_title=Subquery(latest.values("headline")[:1]),
        working_category=Subquery(latest.values("section")[:1]),
    ).order_by("-changed", "-updated_at", "-id")
    q = request.GET.get("q", "").strip()[:200]
    category = request.GET.get("category", "")
    if q:
        stories = stories.filter(Q(working_title__icontains=q) | Q(title__icontains=q) | Q(slug__icontains=q))
    if category:
        stories = stories.filter(Q(working_category=category) | Q(last_id=None, category__slug=category))
    page = Paginator(stories, 20).get_page(request.GET.get("page"))
    rows = list(page.object_list)
    revisions = ArticleRevision.objects.in_bulk([a.last_id for a in rows if a.last_id])
    for story in rows:
        rev = revisions.get(story.last_id)
        story.label = rev.snapshot["title"] if rev else story.title
        story.stage = display_state(rev.state if rev else story.status, story.published_at.isoformat(), news.today())
        story.by = rev.actor_name if rev else ""
    return render(request, "news/queue.html", dict(rows=rows, page=page, edit=edit, q=q, category=category,
                                                  categories=Category.objects.order_by("name")))


@officer
@require_http_methods(["POST"])
def category_create(request, edit, publish):
    if not edit:
        raise PermissionDenied
    name = request.POST.get("name", "").strip()
    slug = slugify(name)
    if not news.SLUG.fullmatch(slug) or len(name) > 40:
        return HttpResponse("Enter a category with letters or digits, up to 40 characters.", status=400)
    Category.objects.get_or_create(slug=slug, defaults={"name": name})
    return redirect("news-queue")


def record(story, number, user, action, state, data, cover, second):
    ArticleRevision.objects.create(article=story, number=number, actor=user,
                                   actor_name=user.get_username() if user else "",
                                   action=action, state=state, snapshot=data, cover=cover, second=second)


def write(request, story, latest, current, action, form):
    # The unique next number rejects concurrent submissions, including on SQLite.
    number = latest.number if latest else 0
    data = current.copy()
    uploads = []
    try:
        with transaction.atomic():
            if story and not latest:
                record(story, 1, None, "Original", story.status, current, story.cover, story.second)
                number = 1
            if action in ("submit", "save"):
                data = form.cleaned_data.copy()
                for key, field in (("image", "cover"), ("second_upload", "second")):
                    if not (upload := data.pop(key, None)):
                        continue
                    asset = media.store(upload.read(), upload.name)
                    uploads.append(asset)
                    asset.uploaded_by = request.user
                    asset.save(update_fields=["uploaded_by"])
                    data[field] = "/uploads/" + asset.file.name.split("/")[-1]
            elif action == "restore":
                source = get_object_or_404(story.revisions, number=int(request.POST.get("source", "")))
                data = source.snapshot.copy()
                action = f"restore v{source.number}"

            state = {"approve": "published", "submit": "review", "archive": "archived"}.get(action, "draft")
            # Keep the approved projection untouched while preparing corrections.
            data["status"] = "published" if state == "published" else "draft"
            if action == "archive":
                story.status = "draft"
                story.save(update_fields=["status", "updated_at"])
                cover = latest.cover if latest else story.cover
                second = latest.second if latest else story.second
            else:
                fields = news.clean(data, story.slug if story else None)
                if (action in ("submit", "approve") and story and story.status == "published"
                        and story.published_at <= timezone.localdate() < fields["published_at"]):
                    raise ValueError("This story is live. Keep future corrections in draft or choose today "
                                     "or an earlier date. Return a pending correction to draft to change its date.")
                candidate = Article(**fields)
                data = news.serialize(candidate)
                cover, second = candidate.cover, candidate.second
                if not story:
                    story = candidate
                    story.owner = request.user
                    story.save(force_insert=True)
                elif state == "published" or story.status != "published":
                    for key, value in fields.items():
                        setattr(story, key, value)
                    story.save()
            record(story, number + 1, request.user, action, state, data, cover, second)
            return story
    except Exception:
        for asset in uploads:
            asset.file.delete(save=False)
        raise


@officer
@require_http_methods(["GET", "HEAD", "POST"])
def editor(request, edit, publish, pk=None):
    if not pk and not edit:
        raise PermissionDenied
    story = get_object_or_404(Article, pk=pk) if pk else None
    latest = story.revisions.select_related("cover").first() if story else None
    current = latest.snapshot if latest else news.serialize(story) if story else {"publishedAt": news.today()}
    state = latest.state if latest else current.get("status", "draft")
    version = latest.number if latest else 0
    buttons = actions(state, story and story.status == "published", edit, publish)
    if state == "review" and latest.actor_id in (None, request.user.pk):
        buttons.pop("approve", None)
    if not story:
        buttons.pop("archive", None)
    action = request.POST.get("action")
    editing = action in ("save", "submit")
    form = StoryForm(request.POST if editing else None, request.FILES if editing else None, initial=current)
    notice = ""
    status = 200
    if request.method == "POST":
        if request.POST.get("version") != str(version):
            notice = "This story changed. Compare your text with the latest preview before reloading."
            status = 409
        elif action not in buttons and not (action == "restore" and edit and story and state != "review"):
            raise PermissionDenied
        elif editing and not form.is_valid():
            upload = request.FILES.get("image")
            status = 413 if upload and upload.size > settings.DATA_UPLOAD_MAX_MEMORY_SIZE else 400
        else:
            try:
                saved = write(request, story, latest, current, action, form)
                return redirect("news-editor", pk=saved.pk)
            except IntegrityError:
                notice = "Another save used this address or version. Reload and compare."
                status = 409
            except ValueError as error:
                notice = str(error)
                status = 400
    history = story.revisions.defer("snapshot") if story else []
    return render(request, "news/editor.html", dict(
        form=form, notice=notice, story=story, current=current, version=version, stage=display_state(
            state, current["publishedAt"], news.today()), edit=edit, buttons=buttons,
        local=current.get("cover", "").startswith("/uploads/"), blocks=blocks(current.get("body", "")),
        history=history, latest=latest, conflict=status == 409, editing=editing,
    ), status=status)


@officer
@require_safe
def revision(request, edit, publish, pk, number):
    rev = get_object_or_404(ArticleRevision, article_id=pk, number=number)
    latest = rev.article.revisions.first()
    return render(request, "news/revision.html", dict(
        revision=rev, current=rev.snapshot, blocks=blocks(rev.snapshot["body"]),
        local=bool(rev.cover_id), version=latest.number, edit=edit and latest.state != "review",
    ))


patterns = [
    path("", queue, name="news-queue"),
    path("categories/", category_create, name="news-category"),
    path("new/", editor, name="news-new"),
    path("<int:pk>/", editor, name="news-editor"),
    path("<int:pk>/v/<int:number>/", revision, name="news-revision"),
]
