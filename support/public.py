from django import forms
from django.conf import settings
from django.core.paginator import Paginator
from django.db.models import F, Q
from django.shortcuts import render
from django.utils import timezone
from django.views.decorators.http import require_http_methods

from .answers import screen, select, suggestions
from .common import allowed, endpoint
from .knowledge_models import Source
from .models import ProviderUsage


class Query(forms.Form):
    question = forms.CharField(max_length=300, label="Question or keywords",
                               widget=forms.TextInput(attrs={"autocomplete": "off",
                                                            "aria-describedby": "privacy"}))

    def clean_question(self):
        value = self.cleaned_data["question"]
        if self.data.get("action") == "search" and len(value.split()) > 16:
            raise forms.ValidationError("Search with up to 16 keywords or ask the assistant.")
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
    context = {"form": form}
    status = 200
    if form.is_bound and not form.is_valid():
        status = 400
    elif form.is_bound:
        query = form.cleaned_data["question"]
        context["action"] = form.cleaned_data["action"]
        if context["action"] == "ask":
            # Never silently truncate competing evidence. A larger library needs
            # an indexed candidate search before increasing this bound.
            candidates = list(sources[:501])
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
                    if (len(fresh) <= 500 and current == answer
                            and current.question == answer.question and current.passage == answer.passage):
                        context["answer"] = current
                if "answer" not in context:
                    reason = "I couldn’t confirm this guidance. Please check with an officer."
            context["reason"] = reason
            return render(request, "support/help.html", context)
        for term in dict.fromkeys(query.split()):
            sources = sources.filter(Q(question__icontains=term) | Q(passage__icontains=term)
                                     | Q(authority__icontains=term) | Q(title__icontains=term))
    page = request.POST.get("page") if form.is_bound else request.GET.get("page")
    context["page"] = Paginator(sources, 10).get_page(page)
    return render(request, "support/help.html", context, status=status)
