from django.db import models

from . import knowledge_models, ticket_models  # Register both workflows.


class ProviderUsage(models.Model):
    month = models.DateField(primary_key=True)
    reserved = models.PositiveIntegerField(default=0)
