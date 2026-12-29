import os
import tempfile
from contextlib import closing
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.contrib.auth.models import Group, User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import Client, TestCase
from django.utils import timezone

from .models import Article, Category, Highlight, HighlightRevision, MediaAsset, OfficerTerm


class HighlightTests(TestCase):
    desk = "/officers/news/highlights/"
    data = dict(version=0, action="submit", title="Test highlight", description="Short text",
                target="bisig", position=5)

    def setUp(self):
        self.enterContext(self.settings(MEDIA_ROOT=self.enterContext(tempfile.TemporaryDirectory())))
        self.reader = Client()
        self.writer = User.objects.create_user("writer")
        self.publisher = User.objects.create_user("publisher")
        self.writer.groups.add(Group.objects.get_or_create(name="news.edit")[0])
        self.publisher.groups.add(Group.objects.get_or_create(name="news.publish")[0])
        self.client.force_login(self.writer)
        self.review = Client()
        self.review.force_login(self.publisher)

    def create(self, **fields):
        response = self.client.post(self.desk + "new/", dict(self.data, **fields))
        self.assertEqual(response.status_code, 302)
        return response.url

    def decide(self, url, version, action="approve", status=302):
        response = self.review.post(url, dict(version=version, action=action, title="Ignored"))
        self.assertEqual(response.status_code, status)

    def test_order_and_corrections(self):
        self.assertContains(self.reader.get("/"), "No program highlights")
        for i, target in enumerate(("bisig", "leadership", "midsagakay", "dungawisko", "midsakuna")):
            url = self.create(target=target, title=target, position="" if not i else 6-i)
            self.assertNotContains(self.reader.get("/"), f'href="/about/#{target}"')
            self.decide(url, 1)
            self.assertEqual(len(self.reader.get("/").context["highlights"]), i+1)
        self.assertEqual([r.title for r in self.reader.get("/").context["highlights"]],
                         ["midsakuna", "dungawisko", "midsagakay", "leadership", "bisig"])
        changes = dict(self.data, version=2, target="midsakuna", title="Private correction", position=10)
        self.assertEqual(self.client.post(url, dict(changes, action="save")).status_code, 302)
        self.assertEqual(self.client.post(url, changes).status_code, 409)
        self.assertContains(self.client.get(self.desk), "Earlier version on Home")
        self.assertEqual(self.client.post(url, dict(changes, version=3)).status_code, 302)
        self.assertNotContains(self.reader.get("/"), "Private correction")
        self.decide(url, 4)
        self.assertEqual(self.reader.get("/").context["highlights"][3].title, "Private correction")
        self.decide(url, 5, "archive")
        self.assertNotContains(self.reader.get("/"), "Private correction")
        self.assertEqual(Highlight.objects.latest("pk").revisions.count(), 6)

    def test_permissions_review_and_csrf(self):
        outsider = Client()
        outsider.force_login(User.objects.create_user("unassigned"))
        strict = Client(enforce_csrf_checks=True)
        strict.force_login(self.writer)
        self.assertEqual(strict.post(self.desk+"new/", self.data).status_code, 403)
        url = self.create()
        for client in (self.reader, outsider):
            self.assertEqual(client.get(self.desk).status_code, 403)
            self.assertEqual(client.post(url, {"action": "approve", "version": 1}).status_code, 403)
        self.assertEqual(self.client.post(url, {"action": "approve", "version": 1}).status_code, 403)
        self.decide(url, 1, "return_draft")
        self.review.post(url, dict(self.data, version=2))
        self.decide(url, 3, status=403)
        OfficerTerm.objects.create(user=self.publisher, ends_on=timezone.localdate()-timedelta(days=1))
        self.assertEqual(self.review.get(url).status_code, 403)
        self.decide(url, 3, "archive", 403)
        self.assertFalse(HighlightRevision.published().exists())

    def test_reject_bad_input(self):
        for fields in (dict(target="//host"), dict(target="javascript:alert(1)"), dict(cover=777),
                       dict(image=SimpleUploadedFile("bad.svg", b"<svg/>"), alt="x", credit="y"),
                       dict(image=SimpleUploadedFile("bad.jpg", b"junk")), dict(position=-1)):
            self.assertEqual(self.client.post(self.desk+"new/", dict(self.data, **fields)).status_code, 400)
        self.assertFalse(Highlight.objects.exists())
        self.assertFalse(MediaAsset.objects.exists())

    def test_cover_lifecycle(self):
        raw = (settings.BASE_DIR / "assets/logo.png").read_bytes()
        url = self.create(image=SimpleUploadedFile("test.png", raw), alt="Logo", credit="Test")
        asset = MediaAsset.objects.get()
        self.assertEqual(asset.uploaded_by, self.writer)
        cover = "/uploads/" + Path(asset.file.name).name
        self.assertEqual(self.reader.get(cover).status_code, 404)
        with closing(self.client.get(cover)) as response:
            self.assertEqual(response.status_code, 200)
        self.decide(url, 1)
        self.assertContains(self.reader.get("/"), cover)
        with closing(self.reader.get(cover)) as response:
            self.assertEqual(response.status_code, 200)
            self.assertIn("no-store", response["Cache-Control"])
        self.decide(url, 2, "hide")
        self.assertEqual(self.reader.get(cover).status_code, 404)
        old = timezone.now()-timedelta(days=3)
        MediaAsset.objects.update(created_at=old)
        os.utime(asset.file.path, (old.timestamp(), old.timestamp()))
        call_command("cleanup_media", apply=True)
        selected = self.create(cover=asset.pk, alt="Reused", credit="Test")
        self.decide(selected, 1)
        self.assertContains(self.reader.get("/"), 'alt="Reused"')
        Path(asset.file.path).unlink()
        self.assertNotContains(self.reader.get("/"), cover)
        self.assertEqual(self.reader.get(cover).status_code, 404)

    def test_replacement_preserves_shared_story_cover(self):
        raw = (settings.BASE_DIR / "assets/logo.png").read_bytes()
        url = self.create(image=SimpleUploadedFile("first.png", raw), alt="First", credit="Test")
        self.decide(url, 1)
        original = HighlightRevision.published().get()
        story = Article.objects.create(slug="shared", title="Shared", category=Category.objects.first(),
                                       published_at=timezone.localdate(), status="published", cover=original.cover)
        replacement = dict(self.data, version=2, image=SimpleUploadedFile("second.png", raw),
                           alt="Second", credit="Test")
        self.assertEqual(self.client.post(url, replacement).status_code, 302)
        pending = HighlightRevision.objects.get(number=3)
        self.assertEqual(self.reader.get(pending.image).status_code, 404)
        self.assertContains(self.reader.get("/"), 'alt="First"')
        self.decide(url, 3)
        self.assertContains(self.reader.get("/"), 'alt="Second"')
        with closing(self.reader.get(original.image)) as response:
            self.assertEqual(response.status_code, 200)
        story.status = "draft"
        story.save()
        self.assertEqual(self.reader.get(original.image).status_code, 404)
        self.decide(url, 4, "archive")
        self.assertEqual(self.reader.get(pending.image).status_code, 404)

    def test_image_size_and_attribution(self):
        raw = (settings.BASE_DIR / "assets/logo.png").read_bytes()
        for fields in (dict(alt="Logo"), dict(credit="Test")):
            data = dict(self.data, image=SimpleUploadedFile("logo.png", raw), **fields)
            self.assertEqual(self.client.post(self.desk+"new/", data).status_code, 400)
        data = dict(self.data, image=SimpleUploadedFile("large.png", b"x" * (settings.DATA_UPLOAD_MAX_MEMORY_SIZE+1)),
                    alt="Logo", credit="Test")
        self.assertEqual(self.client.post(self.desk+"new/", data).status_code, 413)
        self.assertFalse(MediaAsset.objects.exists())

    def test_custom_entries_in_complete_carousel(self):
        for title in ("Tutorial", "Workshop"):
            self.decide(self.create(title=title, target="dungawisko"), 1)
        for i in range(11):
            self.decide(self.create(title=f"Custom {i}", description=f"Details {i}", target=""), 1)
        with self.assertNumQueries(2):
            page = self.reader.get("/")
        self.assertContains(page, 'href="/about/#dungawisko"', count=2)
        self.assertContains(page, "<h3>Custom 0</h3>")
        self.assertContains(page, "Details 0")
        self.assertEqual(len(page.context["highlights"]), 13)
        self.assertContains(page, "<h3>Custom 10</h3>")
        self.assertContains(page, 'aria-label="Next program"')
        self.assertContains(page, 'aria-label="Previous program"')

    def test_internal_article_visibility(self):
        story = Article.objects.create(slug="internal-only", title="Article fixture", category=Category.objects.first(),
                                       published_at=timezone.localdate(), status="draft")
        new = self.desk + "new/"
        fields = dict(self.data, article=story.pk, target="")
        for article in (story.pk, "https://invalid.example", 99999):
            self.assertEqual(self.client.post(new, dict(fields, article=article)).status_code, 400)
        story.status = "published"
        story.published_at += timedelta(days=1)
        story.save()
        self.assertEqual(self.client.post(new, fields).status_code, 400)
        story.published_at = timezone.localdate()
        story.save()
        self.assertEqual(self.client.post(new, dict(fields, target="bisig")).status_code, 400)
        url = self.create(target="", article=story.pk)
        self.decide(url, 1)
        self.assertContains(self.reader.get("/"), '<a href="/article.html?slug=internal-only">Test highlight</a>')
        story.status = "draft"
        story.save()
        page = self.reader.get("/")
        self.assertContains(page, "<h3>Test highlight</h3>")
        self.assertNotContains(page, "internal-only")
        self.assertNotContains(page, "Article fixture")
        self.assertContains(self.client.get(url), "Article unavailable")
