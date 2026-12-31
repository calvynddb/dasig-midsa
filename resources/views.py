import hashlib
from functools import wraps
from urllib.parse import urlencode

from django.db import DatabaseError
from django.urls import reverse

from django.core.exceptions import PermissionDenied
from django.core.paginator import Paginator
from django.db import IntegrityError, transaction
from django.db.models import F, OuterRef, Q
from django.http import Http404, HttpResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods, require_POST, require_safe

from portal.access import allowed

from .attachments import TYPES
from .forms import AddressForm, VersionForm
from .models import Resource, ResourceEvent, ResourceVersion


def require_manager(request):
    if not allowed(request, "documents.manage"):
        raise PermissionDenied


def public_availability(view):
    @wraps(view)
    def checked(request, *args, **kwargs):
        if kwargs.get("managed"):
            return view(request, *args, **kwargs)
        try:
            return view(request, *args, **kwargs)
        except DatabaseError:
            route = request.resolver_match.url_name
            retry = reverse(route, kwargs=kwargs)
            if route == "resource-library":
                filters = {k: request.GET[k] for k, limit in (("q", 150), ("category", 60))
                           if 0 < len(request.GET.get(k, "")) <= limit}
                page = request.GET.get("page", "")
                if page.isdecimal() and len(page) <= 9 and int(page):
                    filters["page"] = page
                if filters:
                    retry += "?" + urlencode(filters)
            try:
                return render(request, "resources/unavailable.html", {"retry": retry}, status=503)
            except DatabaseError:
                return HttpResponse("Resources are temporarily unavailable. Please retry later.",
                                    content_type="text/plain", status=503)
    return checked


@never_cache
@require_safe
@public_availability
def library(request):
    versions = ResourceVersion.objects.public().defer("content").select_related("resource")
    categories = versions.order_by("category").values_list("category", flat=True).distinct()
    query = request.GET.get("q", "").strip()[:150]
    category = request.GET.get("category", "")[:60]
    if query:
        versions = versions.filter(Q(title__icontains=query) | Q(summary__icontains=query)
                                   | Q(issuer__icontains=query) | Q(category__icontains=query))
    if category:
        versions = versions.filter(category=category)
    page = Paginator(versions.order_by("title", "pk"), 20).get_page(request.GET.get("page"))
    return render(request, "resources/library.html", dict(
        page=page, categories=categories, q=query, category=category,
    ))


@never_cache
@require_safe
@public_availability
def detail(request, slug):
    version = get_object_or_404(ResourceVersion.objects.public().defer("content"), resource__slug=slug)
    return render(request, "resources/detail.html", {"v": version})


@never_cache
@require_safe
@public_availability
def download(request, pk, managed=False):
    if managed:
        require_manager(request)
    versions = ResourceVersion.objects.all() if managed else ResourceVersion.objects.public()
    version = get_object_or_404(versions, pk=pk, size__gt=0)
    if version.file_format not in TYPES or not version.content or len(version.content) != version.size:
        raise Http404
    if hashlib.sha256(version.content).hexdigest() != version.checksum:
        raise Http404
    if managed:
        ResourceEvent.objects.create(actor=request.user, version=version, action="download")
    mime = TYPES[version.file_format] if version.file_format == "pdf" else "text/plain; charset=utf-8"
    response = HttpResponse(bytes(version.content), content_type=mime)
    response["Content-Disposition"] = f'attachment; filename="resource-{pk}.{version.file_format}"'
    response["Content-Security-Policy"] = "default-src 'none'; sandbox"
    response["X-Content-Type-Options"] = "nosniff"
    return response


@never_cache
@require_safe
def documents(request):
    require_manager(request)
    latest = ResourceVersion.objects.filter(
        number=ResourceVersion.objects.filter(resource_id=OuterRef("resource_id"))
        .order_by("-number").values("number")[:1]
    ).select_related("resource", "resource__current", "created_by").defer("content", "resource__current__content")
    q = request.GET.get("q", "").strip()[:150]
    if q:
        latest = latest.filter(Q(title__icontains=q) | Q(resource__slug__icontains=q) | Q(category__icontains=q))
    page = Paginator(latest.order_by("-created_at", "-id"), 20).get_page(request.GET.get("page"))
    return render(request, "resources/documents.html", dict(page=page, q=q, today=timezone.localdate()))


def claim(document, generation):
    return Resource.objects.filter(pk=document.pk, generation=generation).update(generation=F("generation") + 1)


@never_cache
@require_http_methods(["GET", "POST"])
def edit(request, slug=None):
    require_manager(request)
    doc = get_object_or_404(Resource, slug=slug) if slug else None
    versions = doc.versions.defer("content").select_related("created_by", "approved_by").order_by("-number") if doc else []
    latest = versions.first() if doc else None
    data = request.POST if request.method == "POST" else None
    address = None if doc else AddressForm(data)
    initial = {"generation": doc.generation if doc else 0, "effective": timezone.localdate()}
    if latest:
        initial.update({key: getattr(latest, key) for key in ("title", "category", "issuer", "source_url", "summary")})
    form = VersionForm(data, request.FILES if data is not None else None, initial=initial)
    status = 200
    if data is not None:
        status = 400
        if (not address or address.is_valid()) and form.is_valid():
            try:
                with transaction.atomic():
                    if doc and not claim(doc, form.cleaned_data["generation"]):
                        raise IntegrityError("Stale form")
                    version = form.save(commit=False)
                    version.resource = doc or address.save()
                    version.created_by = request.user
                    version.number = latest.number + 1 if latest else 1
                    attachment = form.cleaned_data["upload"]
                    if attachment:
                        version.file_format, content = attachment
                        version.content = content
                        version.size = len(content)
                        version.checksum = hashlib.sha256(content).hexdigest()
                    version.save()
                    ResourceEvent.objects.create(actor=request.user, version=version, action="submit")
                    return redirect("document-edit", slug=version.resource.slug)
            except IntegrityError:
                status = 409
                form.add_error(None, "This record changed. Open the latest version before saving again.")
    return render(request, "resources/edit.html", dict(
        doc=doc, versions=versions, form=form, address=address, latest=latest,
        events=ResourceEvent.objects.filter(version__resource=doc).select_related("version", "actor")
        .defer("version__content").order_by("-id")[:25] if doc else [],
    ), status=status)


@never_cache
@require_POST
@transaction.atomic
def decide(request, pk, action):
    require_manager(request)
    version = get_object_or_404(ResourceVersion.objects.defer("content").select_related("resource"), pk=pk)
    doc = version.resource
    if request.POST.get("generation") != str(doc.generation) or not claim(doc, doc.generation):
        return HttpResponse("The document changed. Reload before continuing.", status=409)
    if action == "approve":
        if version.created_by_id == request.user.pk:
            raise PermissionDenied
        today = timezone.localdate()
        if (version.approved_at or doc.versions.filter(number__gt=version.number).exists()
                or version.effective > today or version.review_due <= today
                or (version.expires and version.expires <= today)):
            raise Http404
        version.approved_at = timezone.now()
        version.approved_by = request.user
        version.save(update_fields=["approved_at", "approved_by"])
        doc.current = version
    elif action == "archive" and doc.current_id == version.pk:
        doc.current = None
    else:
        raise Http404
    doc.save(update_fields=["current"])
    ResourceEvent.objects.create(actor=request.user, version=version, action=action)
    return redirect("document-edit", slug=doc.slug)
