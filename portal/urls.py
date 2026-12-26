from django.urls import path, re_path
from django.views.generic import RedirectView

from . import helpdesk, officers, public, resources

ASSETS = ("midsa.html", "news.html", "article.html", "admin.html", "site.css", "editor.css",
          "site.js", "home.js", "archive.js", "story.js", "midsa-news.js", "news-data.js")
urlpatterns = [
    path("", public.static_file, {"name": "midsa.html"}, name="home"),
    *[path(name, public.static_file, {"name": name}) for name in ASSETS],
    re_path(r"^(?P<name>assets/[\w-]+\.(?:png|jpg|jpeg|gif|webp|woff2|txt))$", public.static_file),
    re_path(r"^uploads/(?P<name>[\w-]+\.(?:png|jpg|jpeg|gif|webp))$", public.cover),
    path("about/", public.about),
    path("resources/", resources.library),
    path("help/", helpdesk.help_desk),
    path("officers/", RedirectView.as_view(url="/admin.html")),
    path("api/<path:endpoint>", officers.api),
]
