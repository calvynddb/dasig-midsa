from django import forms
from django.conf import settings
from django.core.paginator import Paginator
from django.db.models import F, Q
from django.shortcuts import render
from django.utils import timezone
from django.views.decorators.http import require_http_methods

from .answers import citation_identity, screen, select, suggestions, terms
from .common import allowed, endpoint
from .knowledge_models import Source
from .models import ProviderUsage


class Query(forms.Form):
    question = forms.CharField(max_length=300, label="Question or keywords",
                               help_text="Search up to 16 keywords.",
                               widget=forms.TextInput(attrs={"autocomplete": "off",
                                                            "placeholder": "Ask a question…",
                                                            "aria-describedby": "privacy id_question_helptext"}))

    def clean_question(self):
        value = self.cleaned_data["question"]
        if self.data.get("action") == "search" and len(value.split()) > 16:
            raise forms.ValidationError("Use up to 16 keywords or choose Send.")
        return value

    action = forms.ChoiceField(choices=[("search", "Search"), ("ask", "Ask")])


def reserve(request):
    # A call is charged before invocation, including on timeout or failure.
    cap = getattr(settings, "HELP_PROVIDER_MONTHLY_CALLS", 0)
    if type(cap) is not int or cap <= 0 or not allowed(request, "faq-provider", 5):
        return False
    month = timezone.localdate().replace(day=1)
    ProviderUsage.objects.get_or_create(month=month)
    return bool(ProviderUsage.objects.filter(month=month, reserved__lt=cap)
                .update(reserved=F("reserved") + 1))


@endpoint(bucket="faq", limit=20)
@require_http_methods(["GET", "HEAD", "POST"])
def help_desk(request):
    sources = Source.objects.current().order_by("question", "pk")
    form = Query(request.POST if request.method == "POST" else None)
    context = {
        "form": form,
        "screen_configured": settings.HELP_PROVIDER is not None and settings.HELP_PROVIDER_MONTHLY_CALLS > 0,
    }
    status = 200
    if form.is_bound and not form.is_valid():
        status = 400
        if "question" in form.errors:
            attrs = form.fields["question"].widget.attrs
            attrs["aria-describedby"] += " id_question_error"
            attrs["autofocus"] = True
    elif form.is_bound:
        query = form.cleaned_data["question"]
        context["action"] = form.cleaned_data["action"]
        if context["action"] == "ask":
            # Never silently truncate competing evidence. A larger library needs
            # an indexed candidate search before increasing this bound.
            candidates = list(sources[:501])
            context["empty_desk"] = not candidates
            if len(candidates) > 500:
                answer, reason = None, "Please narrow your search using the FAQ or ask an officer."
            else:
                answer, reason = select(query, candidates)
                if not answer:
                    context["suggestions"] = suggestions(query, candidates)
            if answer:
                accepted, assisted = screen(answer, settings.HELP_PROVIDER, lambda: reserve(request))
                context["assisted"] = assisted
                if accepted:
                    # The optional check may take time. Recheck the whole set for
                    # withdrawals, expiry and newly conflicting guidance.
                    fresh = list(Source.objects.current().order_by("question", "pk")[:501])
                    current, _ = select(query, fresh)
                    if current and len(fresh) <= 500 and citation_identity(current) == citation_identity(answer):
                        context["answer"] = current
                if "answer" not in context:
                    reason = "I couldn’t confirm this guidance. Please check with an officer."
            if "answer" not in context:
                topics = terms(query)
                if topics & {"scholarship", "scholarships", "dost", "sei", "stipend", "allowance"}:
                    context["destination"] = ("https://helpdesk.sei.dost.gov.ph/", "DOST-SEI Helpdesk")
                elif topics & {"program", "programs", "tutorials", "tutoring", "dungawisko", "printing"}:
                    context["destination"] = ("/about/#programs", "MIDSA programs")
                elif topics & {"ticket", "request", "status", "replies"}:
                    context["destination"] = ("/help/status/", "Check a request")
                elif topics & {"form", "resources", "documents", "resource"}:
                    context["destination"] = ("/resources/", "MIDSA resources")
            context["reason"] = reason
            context["asked"] = query
            context["form"] = Query()
            if request.headers.get("X-Ask-MIDSA") == "turn":
                return render(request, "support/turn.html", context)
            return render(request, "support/help.html", context)
        for term in dict.fromkeys(query.split()):
            sources = sources.filter(Q(question__icontains=term) | Q(passage__icontains=term)
                                     | Q(authority__icontains=term) | Q(title__icontains=term))
    page = request.POST.get("page") if form.is_bound else request.GET.get("page")
    if not form.is_bound:
        # Reuse only a complete request-local library. At the sentinel, paginate
        # the original queryset and withhold prompts rather than hiding conflicts.
        candidates = list(sources[:501])
        if len(candidates) <= 500:
            sources = candidates
    context["page"] = Paginator(sources, 10).get_page(page)
    if status == 200 and not context["page"]:
        context["empty_desk"] = not form.is_bound or not Source.objects.current().exists()
    if not form.is_bound and len(candidates) <= 500:
        prompts = []
        for source in candidates[:8]:
            title = source.question
            if len(title) <= 96 and title not in prompts and select(title, candidates)[0]:
                prompts.append(title)
                if len(prompts) == 3:
                    break
        context["prompts"] = prompts
    return render(request, "support/help.html", context, status=status)
