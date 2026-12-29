from django.urls import path
from django.views.generic import TemplateView

from . import knowledge, public, tickets

urlpatterns = [
    path("help/", public.help_desk, name="help_desk"),
    path("help/style.css", TemplateView.as_view(template_name="support/style.css", content_type="text/css")),
    path("help/ask.js", TemplateView.as_view(template_name="support/ask.js", content_type="text/javascript")),
    *knowledge.urlpatterns,
    *tickets.urlpatterns,
]
