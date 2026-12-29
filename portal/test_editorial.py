import tempfile
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth.models import Group, User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase, override_settings

from . import news
from .models import Article, MediaAsset


class EditorialTests(TestCase):
    def setUp(self):
        self.enterContext(override_settings(MEDIA_ROOT=self.enterContext(tempfile.TemporaryDirectory())))
        self.writer = User.objects.create_user("fixture-writer")
        self.publisher = User.objects.create_user("fixture-publisher")
        self.writer.groups.add(Group.objects.get_or_create(name="news.edit")[0])
        self.publisher.groups.add(Group.objects.get_or_create(name="news.publish")[0])
        self.reader = Client()
        self.client.force_login(self.writer)
        self.new = "/officers/news/new/"
        self.data = dict(action="submit", title="Fixture headline", body="## Test\r\n\r\n**bold** <script>alert()</script>",
                         category="events", publishedAt=news.today(), version=0)

    def create(self, **kwargs):
        result = self.client.post(self.new, dict(self.data, **kwargs))
        self.story = Article.objects.get()
        self.url = f"/officers/news/{self.story.pk}/"
        self.assertRedirects(result, self.url)
        self.assertEqual(self.story.owner, self.writer)
        self.assertNotIn("\r", self.story.body)

    def decide(self, action, version, expected=302, **kwargs):
        result = self.client.post(self.url, dict(action=action, version=version, **kwargs))
        self.assertEqual(result.status_code, expected)
        return result

    def test_boundaries(self):
        self.assertEqual(self.reader.get(self.new, HTTP_X_ADMIN_TOKEN="valid").status_code, 403)
        csrf = Client(enforce_csrf_checks=True)
        csrf.force_login(self.writer)
        self.assertEqual(csrf.post(self.new, self.data).status_code, 403)
        self.assertEqual(self.client.post(self.new, dict(self.data, action="approve")).status_code, 403)
        self.create()
        self.assertContains(self.client.get(self.url), "&lt;script&gt;")
        self.assertContains(self.client.get(self.url), "<strong>bold</strong>")
        self.assertEqual(self.reader.get(self.url + "v/1/").status_code, 403)
        self.assertIn("no-store", self.client.get(self.url)["Cache-Control"])
        self.decide("approve", 1, 403)
        self.decide("save", 1, 403)
        self.decide("restore", 1, 403, source=1)
        self.assertNotContains(self.client.get(self.url + "v/1/"), "Restore as draft")
        self.client.force_login(self.publisher)
        self.decide("return_draft", 1)
        self.decide("approve", 2, 403)
        # Publishing implies editing. An incomplete form must still be rejected.
        self.decide("submit", 2, 400)
        self.assertEqual(self.story.revisions.count(), 2)
        self.assertEqual(self.client.post(self.url, dict(self.data, version=2)).status_code, 302)
        self.assertEqual(self.story.revisions.first().state, "review")
        self.assertFalse(news.feed()["articles"])

    def test_correction_archive_and_restore(self):
        self.create()
        self.client.force_login(self.publisher)
        self.decide("approve", 1, title="Injected")
        self.decide("archive", 1, 409)
        self.assertEqual(self.story.revisions.first().actor, self.publisher)
        self.client.force_login(self.writer)
        update = dict(self.data, title="Private change", version=2, slug="other", status="published")
        self.assertEqual(self.client.post(self.url, update).status_code, 302)
        self.assertEqual(self.client.post(self.url, update).status_code, 409)
        self.assertContains(self.client.get("/officers/news/?q=private&category=events"), "Private change")
        self.assertEqual(news.feed()["articles"][0]["title"], self.story.title)
        self.client.force_login(self.publisher)
        self.decide("approve", 3)
        self.assertEqual(news.feed()["articles"][0]["title"], "Private change")
        self.decide("archive", 4)
        self.client.force_login(self.writer)
        self.assertContains(self.client.get(self.url + "v/1/"), "Restore as draft")
        self.decide("restore", 5, source=1)
        self.assertEqual(self.story.revisions.first().state, "draft")
        self.assertEqual(self.story.revisions.first().snapshot["title"], self.story.title)
        self.assertEqual(self.story.revisions.count(), 6)
        self.assertFalse(news.feed()["articles"])

    def test_scheduled_cover(self):
        raw = (settings.BASE_DIR / "assets/logo.png").read_bytes()
        self.create(image=SimpleUploadedFile("test.png", raw), alt="Test", credit="Fixture",
                    publishedAt="2099-12-31")
        asset = MediaAsset.objects.get()
        self.assertEqual(asset.uploaded_by, self.writer)
        cover = "/uploads/" + Path(asset.file.name).name
        response = self.client.get(cover)
        self.assertEqual(response.status_code, 200)
        response.close()
        self.client.force_login(self.publisher)
        self.decide("approve", 1)
        self.assertContains(self.client.get(self.url), "scheduled")
        self.assertFalse(news.feed()["articles"])
        self.assertEqual(self.reader.head(cover).status_code, 404)

    def test_existing_copy_and_validation(self):
        news.save(dict(self.data, status="published"))
        self.story = Article.objects.get()
        self.url = f"/officers/news/{self.story.pk}/"
        for bad in (dict(publishedAt="2026-02-31"), dict(category="unknown"),
                    dict(image=SimpleUploadedFile("broken.png", b"broken"), alt="test", credit="test")):
            self.assertEqual(self.client.post(self.url, dict(self.data, **bad)).status_code, 400)
        self.assertEqual(self.client.post(self.new, self.data).status_code, 400)
        self.assertEqual(self.client.post(self.url, dict(self.data, action="save", title="Draft")).status_code, 302)
        self.assertEqual(self.story.revisions.get(number=1).snapshot["title"], self.story.title)
        self.assertEqual(news.feed()["articles"][0]["title"], self.story.title)

    def test_manila_midnight_and_archival(self):
        from datetime import datetime, timezone

        self.create(publishedAt="2030-01-01")
        self.client.force_login(self.publisher)
        self.decide("approve", 1)
        detail = "/article.html?slug=fixture-headline"
        # Bind the session just before the transition so the eight-hour timeout
        # does not expire while advancing the test clock several years.
        with patch("django.utils.timezone.now", return_value=datetime(2029, 12, 31, 15, 58, tzinfo=timezone.utc)):
            self.client.force_login(self.publisher)
        for instant, expected in [("2029-12-31T15:59:59", 404), ("2029-12-31T16:00:00", 200)]:
            with patch("django.utils.timezone.now", return_value=datetime.fromisoformat(instant).replace(tzinfo=timezone.utc)):
                self.assertEqual(self.reader.get(detail).status_code, expected)
                self.assertEqual(bool(self.reader.get("/api/news").json()["articles"]), expected == 200)
                self.assertEqual(self.client.get("/officers/").context["news_counts"]["scheduled"], int(expected == 404))
        self.decide("archive", 2)
        self.assertEqual(self.client.get("/officers/").context["news_counts"],
                         {"drafts": 0, "review": 0, "scheduled": 0})

    def test_retired_mutations_even_with_csrf(self):
        raw = (settings.BASE_DIR / "assets/logo.png").read_bytes()
        self.create(image=SimpleUploadedFile("old.png", raw), alt="Fixture", credit="Test")
        self.client.force_login(self.publisher)
        self.decide("approve", 1)
        original = news.feed()
        document = User.objects.create_user("documents")
        document.groups.add(Group.objects.get_or_create(name="documents.manage")[0])
        for user in (None, document, self.writer, self.publisher):
            browser = Client(enforce_csrf_checks=True)
            if user:
                browser.force_login(user)
            browser.get("/officers/login/" if not user else "/officers/")
            csrf = browser.cookies["csrftoken"].value
            route = "/api/admin/articles"
            for method, path in (("post", route), ("put", route + "/fixture-headline"),
                                 ("delete", route + "/fixture-headline"), ("post", "/api/admin/categories"),
                                 ("post", "/api/admin/upload")):
                result = getattr(browser, method)(path, dict(self.data, title="Injected", status="published"),
                                                   content_type="application/json", HTTP_X_CSRFTOKEN=csrf)
                self.assertEqual(result.status_code, 404)
            self.assertEqual(browser.post(self.url, dict(action="archive", version=2)).status_code, 403)
            self.assertEqual(news.feed(), original)
            self.assertEqual(Article.objects.count(), 1)
            self.assertEqual(self.story.revisions.count(), 2)
            self.assertEqual(Path(MediaAsset.objects.get().file.path).read_bytes(), raw)

    def test_independent_publisher_and_stale_decision(self):
        self.writer.groups.add(self.publisher.groups.get())
        self.create()
        self.assertNotContains(self.client.get(self.url), 'value="approve"')
        self.decide("approve", 1, 403)
        self.decide("restore", 1, 403, source=1)
        self.decide("save", 1, 403)
        self.assertEqual(self.story.revisions.count(), 1)
        self.client.force_login(self.publisher)
        self.decide("approve", 0, 409)
        self.assertFalse(news.feed()["articles"])
        self.decide("approve", 1)
        self.decide("approve", 1, 409)
        self.assertEqual(self.story.revisions.count(), 2)

    def test_future_correction_keeps_live_article_and_cover(self):
        raw = (settings.BASE_DIR / "assets/logo.png").read_bytes()
        self.create(image=SimpleUploadedFile("old.png", raw), alt="Original", credit="Fixture")
        self.client.force_login(self.publisher)
        self.decide("approve", 1)
        old = news.feed()["articles"][0]
        self.client.force_login(self.writer)
        change = dict(self.data, version=2, title="Future correction", body="Later copy",
                      publishedAt="2099-01-01", alt="Replacement", credit="Fixture")
        response = self.client.post(self.url, change)
        self.assertContains(response, "Keep future corrections in draft", status_code=400)
        self.assertEqual(self.story.revisions.count(), 2)
        self.assertEqual(self.client.post(self.url, dict(change, action="save",
                         image=SimpleUploadedFile("new.png", raw))).status_code, 302)
        # Simulate a submission pending at upgrade or crossing its original publication date.
        self.story.revisions.filter(number=3).update(state="review", action="submit")
        replacement = self.story.revisions.first().snapshot["cover"]
        self.client.force_login(self.publisher)
        self.decide("approve", 3, 400)
        self.assertEqual(self.story.revisions.count(), 3)
        self.assertEqual(self.reader.get("/api/news").json()["articles"], [old])
        for url in ("/", "/news.html", "/article.html?slug=fixture-headline"):
            page = self.reader.get(url)
            self.assertContains(page, old["title"])
            self.assertContains(page, old["cover"])
            self.assertNotContains(page, "Later copy")
        self.assertContains(page, "<strong>bold</strong>")
        for method in (self.reader.get, self.reader.head):
            with closing(method(old["cover"])) as response:
                self.assertEqual(response.status_code, 200)
                if method == self.reader.get:
                    self.assertEqual(b"".join(response.streaming_content), raw)
            self.assertEqual(method(replacement).status_code, 404)

    def test_publication_panels(self):
        raw = (settings.BASE_DIR / "assets/logo.png").read_bytes()
        def upload():
            return SimpleUploadedFile("test.png", raw, "image/png")

        invalid = dict(self.data, second_upload=upload(), second_alt="Continuation")
        self.assertEqual(self.client.post(self.new, invalid).status_code, 400)
        self.create(image=upload(), alt="First", credit="Editor", second_upload=upload(),
                    second_alt="Continuation")
        second = news.serialize(self.story)["second"]
        self.assertEqual(self.reader.get(second).status_code, 404)
        self.assertContains(self.client.get(self.url), second)
        self.client.force_login(self.publisher)
        self.decide("approve", 1)
        with closing(self.reader.get(second)) as response:
            self.assertEqual(response.status_code, 200)
        detail = "/article.html?slug=" + self.story.slug
        self.assertContains(self.reader.get(detail), "second-panel")
        self.client.force_login(self.writer)
        correction = dict(self.data, version=2, remove_second=True, alt="First", credit="Editor")
        self.assertEqual(self.client.post(self.url, correction).status_code, 302)
        with closing(self.reader.get(second)) as response:
            self.assertEqual(response.status_code, 200)
        self.client.force_login(self.publisher)
        self.decide("approve", 3)
        self.assertEqual(self.reader.get(second).status_code, 404)
        self.assertNotContains(self.reader.get(detail), "second-panel")
        self.assertContains(self.reader.get(detail), 'class="cover"', count=1)
