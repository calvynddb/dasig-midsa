"""Private support records. Never register as public search or answer sources."""
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import models
from django.utils import timezone


def eligible_officers():
    """Assignment eligibility mirrors active, in-term help desk access, including bootstrap users."""
    return get_user_model().objects.filter(is_active=True).filter(
        models.Q(officerterm=None) | models.Q(officerterm__ends_on__gte=timezone.localdate())
    ).filter(models.Q(is_superuser=True) | models.Q(groups__name="helpdesk.manage"))


def available():
    return ~models.Q(assignee__in=eligible_officers()) & ~models.Q(status="Resolved")


class Ticket(models.Model):
    reference_digest = models.CharField(max_length=64, unique=True)
    contact = models.EmailField(blank=True)
    assignee = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    status = models.CharField(max_length=12, default="New")
    priority = models.CharField(max_length=12, default="Normal")
    revision = models.PositiveIntegerField(default=1)
    consented_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(db_index=True)


class TicketEvent(models.Model):
    ticket = models.ForeignKey(Ticket, related_name="events", on_delete=models.CASCADE)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    action = models.CharField(max_length=24)
    status = models.CharField(max_length=12)
    priority = models.CharField(max_length=12)
    message = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
