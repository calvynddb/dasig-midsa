"""Individual login, offline enrollment and administrator-assisted recovery."""
import hashlib
import secrets
from datetime import timedelta
from functools import wraps

from django import forms
from django.contrib.auth.forms import AuthenticationForm, SetPasswordForm, UsernameField
from django.contrib.auth.models import Group, User
from django.contrib.auth.views import LoginView
from django.core.exceptions import PermissionDenied
from django.db import IntegrityError, transaction
from django.db.models import F
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.utils.crypto import salted_hmac
from django.views.decorators.cache import never_cache
from django.views.decorators.debug import sensitive_post_parameters
from django.views.decorators.http import require_http_methods

from .accounts import ROLES, current, officer_required
from .models import AccessAttempt, AccessEvent, OfficerTerm


def limited(view):
    @wraps(view)
    def check(request, *args, **kwargs):
        if request.method == "POST":
            now = timezone.now()
            AccessAttempt.objects.filter(expires__lte=now).delete()
            for kind, value, limit in [
                ("address", request.META.get("REMOTE_ADDR", ""), 40),
                ("account", User.normalize_username(request.POST.get("username", "").strip()[:150]).casefold(), 8),
            ]:
                key = salted_hmac("officer." + request.path + kind, value, algorithm="sha256").hexdigest()
                AccessAttempt.objects.get_or_create(key=key, defaults={"expires": now + timedelta(minutes=10)})
                if not AccessAttempt.objects.filter(pk=key, count__lt=limit).update(count=F("count") + 1):
                    response = render(request, "officers/access.html", {
                        "heading": "Please wait",
                        "detail": "Too many attempts. Try again in ten minutes.",
                    }, status=429)
                    response["Retry-After"] = "600"
                    return response
        return view(request, *args, **kwargs)
    return never_cache(check)


class SignIn(AuthenticationForm):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["username"].widget.attrs.pop("autofocus", None)
        self.fields["username"].widget.attrs["autocomplete"] = "username"


    def confirm_login_allowed(self, user):
        if not current(user):
            raise self.get_invalid_login_error()


login = limited(LoginView.as_view(template_name="officers/access.html", authentication_form=SignIn))


class Claim(SetPasswordForm):
    username = UsernameField(max_length=150, widget=forms.TextInput(attrs={"autocomplete": "username"}))
    code = forms.CharField(max_length=80, widget=forms.PasswordInput(attrs={"autocomplete": "one-time-code"}))
    field_order = ["username", "code", "new_password1", "new_password2"]


def digest(code):
    return hashlib.sha256(code.encode()).hexdigest()


def snapshot(user, term):
    return {"roles": sorted(user.groups.values_list("name", flat=True)),
            "active": user.is_active, "ends": str(term.ends_on)}


def record(actor, user, term, action, before):
    AccessEvent.objects.create(actor_id=actor.pk, target_id=user.pk, action=action,
                               before=before, after=snapshot(user, term))


@sensitive_post_parameters()
@limited
@require_http_methods(["GET", "POST"])
def claim(request):
    data = request.POST if request.method == "POST" else None
    user = User()
    term = None
    if data is not None:
        term = OfficerTerm.objects.select_related("user").filter(
            user__username=User.normalize_username(data.get("username", "").strip()[:150]),
            user__is_active=True, ends_on__gte=timezone.localdate(),
            code_digest=digest(data.get("code", "").strip()), code_until__gt=timezone.now(),
        ).first()
        if term:
            user = term.user
    form = Claim(user, data)
    if data is not None:
        if form.is_valid() and term:
            with transaction.atomic():
                if OfficerTerm.objects.filter(pk=term.pk, code_digest=term.code_digest,
                                              code_until__gt=timezone.now()).update(
                        code_digest="", code_until=None, generation=F("generation") + 1):
                    form.save(commit=False).save(update_fields=["password"])
                    record(user, user, term, "password_set", snapshot(user, term))
                    return redirect("/officers/login/?ready=1")
        if not term or not form.errors:
            form.add_error(None, "Invalid or expired code. Ask an administrator for a new one.")
    return render(request, "officers/access.html", {"form": form, "claim": True})


class Assignment(forms.Form):
    username = UsernameField(max_length=150, validators=User._meta.get_field("username").validators)
    ends_on = forms.DateField(label="Last day of access (Manila)", widget=forms.DateInput(
        format="%Y-%m-%d", attrs={"type": "date"}))
    roles = forms.MultipleChoiceField(choices=ROLES.items(), widget=forms.CheckboxSelectMultiple)

    def clean_ends_on(self):
        day = self.cleaned_data["ends_on"]
        if day < timezone.localdate():
            raise forms.ValidationError("Choose today or a later date.")
        return day


def apply_change(actor, user, action, data):
    with transaction.atomic():
        if action == "invite":
            user = User.objects.create_user(data["username"])
            term = OfficerTerm(user=user)
            before = {}
        else:
            user = get_object_or_404(User.objects.select_for_update().exclude(pk=actor.pk),
                                     pk=user.pk, is_staff=False, is_superuser=False)
            term = OfficerTerm.objects.select_for_update().get(user=user)
            before = snapshot(user, term)
        code = None
        if action in ("invite", "assign"):
            user.groups.set([Group.objects.get_or_create(name=name)[0] for name in data["roles"]])
            term.ends_on = data["ends_on"]
        term.generation += 1
        term.code_digest, term.code_until = "", None
        if action in ("invite", "reset"):
            code = secrets.token_urlsafe(24)
            term.code_digest = digest(code)
            term.code_until = timezone.now() + timedelta(minutes=30)
            user.set_unusable_password()
            user.is_active = True
        elif action == "deactivate":
            user.is_active = False
            user.set_unusable_password()
        user.save(update_fields=["password", "is_active"])
        term.save()
        record(actor, user, term, action, before)
        return user, code


@officer_required("accounts.manage")
@require_http_methods(["GET", "POST"])
def accounts(request, pk=None):
    roster = User.objects.filter(officerterm__isnull=False, is_superuser=False, is_staff=False).exclude(
        pk=request.user.pk).select_related("officerterm").prefetch_related("groups").order_by("username")
    target = get_object_or_404(roster, pk=pk) if pk else None
    initial = {}
    if target:
        initial = {"username": target.username, "ends_on": target.officerterm.ends_on,
                   "roles": [g.name for g in target.groups.all()]}
    form = Assignment(request.POST if request.method == "POST" else None, initial=initial)
    form.fields["username"].disabled = bool(target)
    if request.method == "POST":
        action = request.POST.get("action")
        if action not in (("assign", "reset", "deactivate", "revoke") if target else ("invite",)):
            raise PermissionDenied
        if action in ("reset", "deactivate", "revoke"):
            form = Assignment(initial=initial)
            valid = True
            if action == "reset" and target.officerterm.ends_on < timezone.localdate():
                form = Assignment(initial, initial=initial)
                form.is_valid()
                form.add_error(None, "Renew the term before issuing a code.")
                valid = False
        else:
            valid = form.is_valid()
        if valid:
            try:
                user, code = apply_change(request.user, target, action, getattr(form, "cleaned_data", {}))
            except IntegrityError:
                if target or not User.objects.filter(username=form.cleaned_data["username"]).exists():
                    raise
                form.add_error("username", "This username is already in use.")
            else:
                if code:
                    return render(request, "officers/code.html", {"target": user, "code": code})
                return redirect("/officers/accounts/?updated=1")
    return render(request, "officers/accounts.html", {
        "form": form, "target": target, "roster": roster, "today": timezone.localdate(),
        "events": AccessEvent.objects.order_by("-pk")[:20],
    })
