from django.conf import settings
from django.contrib.auth.views import LogoutView
from django.views.decorators.cache import never_cache
from django.urls import include, path, re_path

from . import editorial, editor_api, highlights, news, officer_auth, officers, public, reading

ASSETS = ("officers.css", "site.css", "editor.css", "workspace.css", "workspace.js", "site.js",
          "assets/gsap-3.15.1.min.js", "assets/ScrollTrigger-3.15.1.min.js")
urlpatterns = [
    path("", reading.page, {"section": reading.home}, name="home"),
    path("midsa.html", reading.page, {"section": reading.home}),
    path("news.html", reading.page, {"section": reading.archive}),
    path("article.html", reading.page, {"section": reading.article}),
    *[path(name, public.static_file, {"name": name}) for name in ASSETS],
    re_path(r"^(?P<name>assets/[\w-]+\.(?:png|jpg|jpeg|gif|webp|woff2|txt))$", public.static_file),
    path("about/", reading.page, {"section": reading.about}, name="about"),
]

if settings.DEMO:
    from .demo import demo_pages
    urlpatterns += demo_pages
else:
    urlpatterns += [
        re_path(r"^uploads/(?P<name>[\w-]+\.(?:png|jpg|jpeg|gif|webp))$", public.cover),
        path("", include("resources.urls")),
        path("", include("support.urls")),
        path("officers/news/highlights/", include(highlights.patterns)),
        path("officers/news/", include(editorial.patterns)),
        path("api/news", news.public_feed),
        path("admin.html", officers.legacy_entry),
        path("officers/login/", officer_auth.login, name="login"),
        path("officers/logout/", never_cache(LogoutView.as_view()), name="logout"),
        path("officers/activate/", officer_auth.claim),
        path("officers/accounts/", officer_auth.accounts),
        path("officers/accounts/<int:pk>/", officer_auth.accounts),
        path("officers/", officers.workspace, name="workspace"),
        path("api/admin/news", editor_api.feed),
    ]
