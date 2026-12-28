from pathlib import Path
import tempfile
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.models import Group, User
from django.test import Client, TestCase
from django.utils import timezone

from . import media, news
from .models import AccessEvent, OfficerTerm

LOGIN = "/officers/login/"
CLAIM = "/officers/activate/"
ADMIN = "/officers/accounts/"
PASSWORD = "synthetic-story-test-8403"


class OfficerAccess(TestCase):
    def setUp(self):
        self.actor = User.objects.create_superuser("custodian")
        self.client.force_login(self.actor)
        self.today = timezone.localdate()
        self.details = {"username": "reporter", "ends_on": self.today, "roles": ["news.edit"]}

    def invite(self):
        response = self.client.post(ADMIN, dict(self.details, action="invite"))
        self.assertContains(response, "One-time code")
        self.assertIn("no-store", response["Cache-Control"])
        self.user = User.objects.get(username="reporter")
        self.url = f"{ADMIN}{self.user.pk}/"
        self.code = response.context["code"]
        self.assertNotEqual(self.user.officerterm.code_digest, self.code)
        self.assertFalse(self.user.has_usable_password())
        self.claim = dict(username="reporter", code=self.code, new_password1=PASSWORD, new_password2=PASSWORD)
        self.other = Client()

    def test_invite_reset_and_revocation(self):
        self.invite()
        self.assertContains(self.other.get(CLAIM), "Set your password")
        self.assertContains(self.other.post(CLAIM, dict(self.claim, new_password1="bad", new_password2="bad")),
                            "too short")
        self.assertEqual(self.other.post(CLAIM, self.claim).status_code, 302)
        self.assertContains(self.other.post(CLAIM, self.claim), "Invalid or expired")
        self.assertRedirects(self.other.post(LOGIN, {"username": "reporter", "password": PASSWORD,
                                                    "next": "https://example.invalid"}), "/officers/")
        self.assertEqual(self.other.get(ADMIN).status_code, 403)
        self.assertEqual(self.other.get("/api/admin/news").status_code, 200)
        response = self.client.post(self.url, {"action": "reset"})
        self.assertEqual(self.other.get("/api/admin/news").status_code, 401)
        self.assertFalse(self.other.login(username="reporter", password=PASSWORD))
        self.claim.update(code=response.context["code"])
        self.assertEqual(self.other.post(CLAIM, self.claim).status_code, 302)
        self.assertTrue(self.other.login(username="reporter", password=PASSWORD))
        self.client.post(self.url, {"action": "revoke"})
        self.assertEqual(self.other.get("/api/admin/news").status_code, 401)
        self.assertTrue(self.other.login(username="reporter", password=PASSWORD))
        self.client.post(self.url, {"action": "deactivate"})
        self.assertFalse(self.other.login(username="reporter", password=PASSWORD))
        self.assertEqual(self.other.get("/api/admin/news").status_code, 401)
        self.assertFalse(AccessEvent.objects.exclude(target_id=self.user.pk).exists())
        self.assertNotIn(self.code, str(list(AccessEvent.objects.values())))

    def test_expiry_and_transfer(self):
        self.invite()
        OfficerTerm.objects.update(code_until=timezone.now() - timedelta(seconds=1))
        self.assertContains(self.other.post(CLAIM, self.claim), "Invalid or expired")
        self.other.force_login(self.user)
        self.assertContains(self.client.get(self.url), "Manage reporter")
        self.assertRedirects(self.client.post(self.url, dict(self.details, action="assign",
                                                            roles=["documents.manage"])), ADMIN + "?updated=1")
        event = AccessEvent.objects.latest("pk")
        self.assertEqual(event.before["roles"], ["news.edit"])
        self.assertEqual(event.after["roles"], ["documents.manage"])
        self.assertEqual(event.actor_id, self.actor.pk)
        self.assertEqual(self.other.get("/officers/").status_code, 302)
        self.user.refresh_from_db()
        self.other.force_login(self.user)
        self.assertEqual(self.other.get("/api/admin/news").status_code, 403)
        OfficerTerm.objects.update(ends_on=self.today - timedelta(days=1))
        self.assertEqual(self.other.get("/officers/").status_code, 302)
        self.assertContains(self.client.post(self.url, {"action": "reset"}), "Renew the term")

    def test_csrf_cookie_and_logout(self):
        browser = Client(enforce_csrf_checks=True)
        self.assertEqual(browser.post(LOGIN).status_code, 403)
        self.assertEqual(browser.post(CLAIM).status_code, 403)
        self.actor.set_password(PASSWORD)
        self.actor.save()
        browser.get(LOGIN)
        logged_in = browser.post(LOGIN, {"username": self.actor.username, "password": PASSWORD},
                                 HTTP_X_CSRFTOKEN=browser.cookies["csrftoken"].value)
        self.assertEqual(logged_in.status_code, 302)
        page = browser.get("/officers/news/")
        self.assertEqual(page.status_code, 200)
        page.close()
        self.assertTrue(logged_in.cookies["sessionid"]["httponly"])
        self.assertEqual(logged_in.cookies["sessionid"]["samesite"], "Strict")
        for url in ("/officers/news/categories/", "/officers/news/new/", "/officers/documents/new/",
                    "/officers/help/1/", "/officers/help/knowledge/", ADMIN, "/officers/logout/"):
            self.assertEqual(browser.post(url).status_code, 403)
        self.assertEqual(browser.get("/officers/logout/").status_code, 405)
        csrf = browser.cookies["csrftoken"].value
        self.assertEqual(browser.post("/officers/logout/", HTTP_X_CSRFTOKEN=csrf).status_code, 302)
        self.assertEqual(browser.get("/api/admin/news", HTTP_X_ADMIN_TOKEN="ignored").status_code, 401)
        self.assertEqual(browser.get("/api/login").status_code, 404)

    def test_throttle(self):
        for url in (LOGIN, CLAIM):
            for _ in range(8):
                self.assertEqual(self.client.post(url, {"username": "unknown"}).status_code, 200)
            self.assertEqual(self.client.post(url, {"username": "unknown"}).status_code, 429)

    def test_draft_media_and_publishing_boundary(self):
        self.invite()
        self.other.force_login(self.user)
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(self.settings(MEDIA_ROOT=directory))
        asset = media.store((settings.BASE_DIR / "assets/logo.png").read_bytes())
        url = "/uploads/" + asset.file.name.split("/")[-1]
        outsider = User.objects.create_user("support")
        outsider.groups.add(Group.objects.create(name="helpdesk.manage"))
        support = Client()
        support.force_login(outsider)
        for method in ("get", "head"):
            self.assertEqual(getattr(support, method)(url).status_code, 404)
            self.assertEqual(getattr(Client(), method)(url, HTTP_X_ADMIN_TOKEN="ignored").status_code, 404)
            response = getattr(self.other, method)(url)
            self.assertEqual(response.status_code, 200)
            response.close()
        self.assertEqual(support.get("/officers/news/").status_code, 403)
        self.assertEqual(support.post("/officers/news/new/").status_code, 403)
        story = dict(title="Fixture", category="events", body="Copy", publishedAt=news.today(),
                     version=0, action="save", status="published")
        from django.core.files.uploadedfile import SimpleUploadedFile
        saved = self.other.post("/officers/news/new/", dict(
            story, image=SimpleUploadedFile("fixture.png", Path(asset.file.path).read_bytes()),
            alt="Fixture", credit="Test"))
        self.assertEqual(saved.status_code, 302)
        self.assertFalse(news.feed()["articles"])
        for action in ("approve", "archive"):
            self.assertEqual(self.other.post(saved.url, dict(action=action, version=1)).status_code, 403)
        self.assertEqual(self.other.post(saved.url, dict(story, action="submit", version=1,
                                                         alt="Fixture", credit="Test")).status_code, 302)
        self.assertEqual(self.other.post(saved.url, dict(action="approve", version=2)).status_code, 403)
        self.assertEqual(self.client.post(saved.url, dict(action="approve", version=2)).status_code, 302)
        self.assertEqual(len(news.feed()["articles"]), 1)

    def test_manager_and_legacy_entry(self):
        manager = User.objects.create_user("manager")
        self.client.force_login(manager)
        self.assertEqual(self.client.get("/officers/").status_code, 403)
        manager.groups.add(Group.objects.create(name="accounts.manage"))
        self.assertRedirects(self.client.get("/admin.html"), "/officers/")
        self.assertEqual(self.client.get("/officers/news/").status_code, 403)
        self.assertEqual(self.client.post(f"{ADMIN}{self.actor.pk}/", {"action": "reset"}).status_code, 404)
        self.invite()
        self.assertContains(self.client.post(ADMIN, dict(self.details, action="invite")), "already in use")
        self.assertEqual(AccessEvent.objects.get().actor_id, manager.pk)
        self.assertEqual(self.client.post(self.url, {"action": "promote"}).status_code, 403)
        self.assertFalse(self.user.is_superuser)

    def test_session_binding_on_real_logout(self):
        self.invite()
        self.other.post(CLAIM, self.claim)
        self.other.post(LOGIN, {"username": self.user.username, "password": PASSWORD})
        previous = self.other.cookies["sessionid"].value
        self.assertEqual(self.other.get("/api/admin/news").status_code, 200)
        self.other.post("/officers/logout/")
        self.other.cookies["sessionid"] = previous
        self.assertEqual(self.other.get("/api/admin/news").status_code, 401)

    def test_enrollment_through_publication_and_expiry(self):
        self.invite()
        self.assertEqual(self.other.post(CLAIM, self.claim).status_code, 302)
        self.assertRedirects(self.other.post(LOGIN, {"username": "reporter", "password": PASSWORD}),
                             "/officers/")
        publisher = User.objects.create_user("reviewer")
        publisher.groups.add(Group.objects.get_or_create(name="news.publish")[0])
        desk = Client()
        desk.force_login(publisher)
        reader = Client()
        post = dict(title="Integration bulletin", category="events", body="Synthetic details",
                    publishedAt=news.today(), action="save", version=0)
        saved = self.other.post("/officers/news/new/", post)
        self.assertEqual(saved.status_code, 302)
        detail = "/article.html?slug=integration-bulletin"
        self.assertEqual(reader.get(detail).status_code, 404)
        self.assertEqual(self.other.post(saved.url, dict(post, action="submit", version=1)).status_code, 302)
        self.assertEqual(desk.get("/officers/").context["news_counts"],
                         {"drafts": 0, "review": 1, "scheduled": 0})
        api = "/api/admin/articles/integration-bulletin"
        self.assertEqual(desk.put(api, dict(post, status="published"), content_type="application/json").status_code, 404)
        self.assertEqual(desk.delete(api).status_code, 404)
        self.assertEqual(self.other.post(saved.url, {"action": "approve", "version": 2}).status_code, 403)
        self.assertEqual(reader.get(detail).status_code, 404)
        self.assertEqual(desk.post(saved.url, {"action": "approve", "version": 2}).status_code, 302)
        self.assertContains(reader.get(detail), "Synthetic details")
        OfficerTerm.objects.filter(user=self.user).update(ends_on=self.today - timedelta(days=1))
        self.assertEqual(self.other.post(saved.url, dict(post, version=3)).status_code, 403)
        self.assertEqual(self.other.get("/api/admin/news").status_code, 401)
        self.assertEqual(self.other.get("/officers/").status_code, 302)
        self.assertContains(reader.get(detail), "Synthetic details")
