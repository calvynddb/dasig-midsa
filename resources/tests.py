from datetime import timedelta
from unittest.mock import patch

from django.db import DatabaseError

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase
from django.utils import timezone

from portal.models import OfficerTerm

from .models import ResourceEvent, ResourceVersion
from .public import public_versions


class LibraryTests(TestCase):
    def setUp(self):
        user = get_user_model()
        self.author = user.objects.create_user("fixture-author")
        self.reviewer = user.objects.create_user("fixture-reviewer")
        self.other = user.objects.create_user("fixture-unassigned")
        role, _ = Group.objects.get_or_create(name="documents.manage")
        self.author.groups.add(role)
        self.reviewer.groups.add(role)
        self.other.groups.add(Group.objects.get_or_create(name="knowledge.manage")[0])
        self.today = timezone.localdate()
        self.reader = Client()
        self.client.force_login(self.author)
        self.new = "/officers/documents/new/"
        self.edit = "/officers/documents/edit/fixture/"

    def payload(self, **extra):
        return {
            "slug": "fixture", "generation": 0, "title": "Synthetic reference", "category": "Guides",
            "issuer": "Synthetic issuer", "source_url": "https://example.invalid/source",
            "summary": "Test summary", "audience": "public", "effective": self.today,
            "review_due": self.today + timedelta(days=10),
            "upload": SimpleUploadedFile("private-name.txt", b"test content"), **extra,
        }

    def submit(self, path=None, **extra):
        self.client.force_login(self.author)
        response = self.client.post(path or self.new, self.payload(**extra))
        self.assertRedirects(response, self.edit)
        return ResourceVersion.objects.latest("id")

    def action(self, v, generation, action="approve", status=302):
        self.client.force_login(self.reviewer)
        response = self.client.post(f"/officers/documents/{v.pk}/{action}/", {"generation": generation})
        self.assertEqual(response.status_code, status)

    def test_public_outage_and_recovery(self):
        self.assertContains(self.reader.get("/resources/"), "No current forms")
        v = self.submit()
        self.action(v, 0)
        for url in ("/resources/?q=test&category=Guides", "/resources/fixture/", f"/resources/download/{v.pk}/"):
            with patch.object(ResourceVersion.objects, "public", side_effect=DatabaseError("sensitive")):
                response = self.reader.get(url)
                self.assertContains(response, url.replace("&", "&amp;"), status_code=503)
                self.assertIn("no-store", response["Cache-Control"])
                self.assertNotIn("Content-Disposition", response)
                self.assertNotIn(b"sensitive", response.content)
                self.assertNotIn(b"test content", response.content)
            self.assertEqual(self.reader.get(url).status_code, 200)
        with patch("django.db.models.query.FlatValuesListIterable.__iter__", side_effect=DatabaseError):
            self.assertEqual(self.reader.get("/resources/").status_code, 503)
        with patch("resources.views.render", side_effect=DatabaseError):
            self.assertContains(self.reader.get("/resources/"), "temporarily unavailable", status_code=503)

    def test_replacement_and_public_withdrawal(self):
        v = self.submit()
        public_url = f"/resources/download/{v.pk}/"
        self.assertEqual(self.reader.get(public_url).status_code, 404)
        self.assertFalse(public_versions().exists())
        self.assertEqual(self.client.post(f"/officers/documents/{v.pk}/approve/", {"generation": 0}).status_code, 403)
        self.action(v, 0)
        source = public_versions().get(id=v.id)
        self.assertEqual(source["url"], "/resources/fixture/")
        self.assertNotIn("content", source)
        self.assertNotIn("created_by", source)
        self.assertContains(self.reader.get(source["url"]), "Synthetic issuer")
        self.assertContains(self.reader.get("/resources/?category=Guides&q=SUMMARY"), v.title)
        self.assertNotContains(self.reader.get("/resources/?category=Other"), v.title)
        response = self.reader.get(public_url)
        self.assertEqual(response.content, b"test content")
        self.assertIn("attachment", response["Content-Disposition"])
        self.assertNotIn("private-name", response["Content-Disposition"])
        self.assertIn("no-store", response["Cache-Control"])
        replacement = self.submit(self.edit, generation=1, title="Replacement")
        self.assertEqual(public_versions().get()["id"], v.pk)
        self.action(replacement, 1, status=409)
        self.action(replacement, 2)
        self.assertEqual(public_versions().get()["id"], replacement.pk)
        self.assertEqual(self.reader.get(public_url).status_code, 404)
        self.assertEqual(self.client.get(f"/officers/documents/download/{v.pk}/").content, b"test content")
        self.action(replacement, 3, "archive")
        self.assertEqual(self.reader.get(source["url"]).status_code, 404)
        self.assertFalse(public_versions().exists())
        self.assertEqual(ResourceVersion.objects.count(), 2)
        self.assertTrue(ResourceEvent.objects.filter(action="archive", actor=self.reviewer).exists())

    def test_restricted_and_unassigned(self):
        v = self.submit(audience="restricted")
        self.action(v, 0)
        self.assertFalse(public_versions().exists())
        self.assertNotContains(self.reader.get("/resources/"), v.title)
        self.assertEqual(self.reader.get(f"/resources/download/{v.pk}/").status_code, 404)
        self.assertContains(self.client.get("/officers/documents/"), v.title)
        private_url = f"/officers/documents/download/{v.pk}/"
        self.assertEqual(self.client.get(private_url).content, b"test content")
        OfficerTerm.objects.create(user=self.reviewer, ends_on=self.today - timedelta(days=1))
        self.assertEqual(self.client.get(private_url).status_code, 403)
        self.assertEqual(self.client.post(f"/officers/documents/{v.pk}/archive/", {"generation": 1}).status_code, 403)
        self.client.force_login(self.other)
        for path in (self.edit, self.new, "/officers/documents/", f"/officers/documents/download/{v.pk}/"):
            self.assertEqual(self.client.get(path).status_code, 403)
            self.assertEqual(self.reader.get(path).status_code, 403)
        self.assertEqual(self.client.post(self.new, self.payload()).status_code, 403)
        self.assertEqual(self.client.post(f"/officers/documents/{v.pk}/archive/", {"generation": 1}).status_code, 403)

    def test_expiry_and_review(self):
        v = self.submit(expires=self.today + timedelta(days=1))
        self.action(v, 0)
        ResourceVersion.objects.filter(pk=v.pk).update(expires=self.today)
        self.assertFalse(public_versions().exists())
        self.assertEqual(self.reader.get(f"/resources/download/{v.pk}/").status_code, 404)
        ResourceVersion.objects.filter(pk=v.pk).update(expires=None, review_due=self.today)
        self.assertFalse(public_versions().exists())

    def test_validation_and_csrf(self):
        strict = Client(enforce_csrf_checks=True)
        strict.force_login(self.author)
        self.assertEqual(strict.post(self.new, self.payload()).status_code, 403)
        for upload in (
            SimpleUploadedFile("fixture.html", b"<script>"),
            SimpleUploadedFile("fixture.txt", b"a\x00b"),
            SimpleUploadedFile("fixture.txt", b"z" * 1_000_001),
            SimpleUploadedFile("fixture.txt", b"a", "application/octet-stream"),
        ):
            self.assertEqual(self.client.post(self.new, self.payload(upload=upload)).status_code, 400)
        for url in ("javascript:alert(1)", "http://example.invalid", "https://user@example.invalid"):
            self.assertEqual(self.client.post(self.new, self.payload(source_url=url)).status_code, 400)
        self.assertFalse(ResourceVersion.objects.exists())

    def test_link_only_and_stale_edits(self):
        data = self.payload()
        del data["upload"]
        self.assertRedirects(self.client.post(self.new, data), self.edit)
        v = ResourceVersion.objects.get()
        self.action(v, 0)
        self.assertContains(self.reader.get("/resources/fixture/"), v.source_url)
        self.assertNotContains(self.reader.get("/resources/fixture/"), "Download TXT")
        self.assertEqual(self.reader.get(f"/resources/download/{v.pk}/").status_code, 404)
        self.assertEqual(self.client.post(self.edit, data).status_code, 409)
        self.assertEqual(ResourceVersion.objects.count(), 1)
        self.assertEqual(public_versions().get()["id"], v.pk)

    def test_pdf_review_replacement_and_history(self):
        raw = fixture_pdf()
        v = self.submit(upload=SimpleUploadedFile("internal.PDF", raw, "application/pdf"))
        public = f"/resources/download/{v.pk}/"
        private = f"/officers/documents/download/{v.pk}/"
        self.assertEqual(v.file_format, "pdf")
        self.assertEqual(self.reader.get(public).status_code, 404)
        self.assertEqual(self.reader.get(private).status_code, 403)
        self.assertEqual(self.client.get(private).content, raw)
        self.assertContains(self.client.get(self.edit), "Download PDF for review")
        self.action(v, 0)
        self.assertContains(self.reader.get("/resources/fixture/"), "Download PDF")
        result = self.reader.get(public)
        self.assertEqual(result.content, raw)
        self.assertEqual(result["Content-Type"], "application/pdf")
        self.assertEqual(result["Content-Disposition"], f'attachment; filename="resource-{v.pk}.pdf"')
        self.assertEqual(result["X-Content-Type-Options"], "nosniff")
        self.assertIn("sandbox", result["Content-Security-Policy"])
        self.assertIn("no-store", result["Cache-Control"])
        replacement = self.submit(self.edit, generation=1)
        self.assertEqual(self.reader.get(public).content, raw)
        self.action(replacement, 2)
        self.assertEqual(self.reader.get(public).status_code, 404)
        self.assertEqual(self.reader.head(public).status_code, 404)
        self.assertEqual(self.client.get(private).content, raw)
        txt = self.reader.get(f"/resources/download/{replacement.pk}/")
        self.assertEqual(txt.content, b"test content")
        self.assertIn(".txt", txt["Content-Disposition"])
        self.assertEqual(txt["Content-Type"], "text/plain; charset=utf-8")

    def test_restricted_pdf_and_integrity(self):
        v = self.submit(audience="restricted", upload=SimpleUploadedFile("a.pdf", fixture_pdf(), "application/pdf"))
        self.action(v, 0)
        private = f"/officers/documents/download/{v.pk}/"
        self.assertEqual(self.reader.get(f"/resources/download/{v.pk}/").status_code, 404)
        self.assertEqual(self.client.get(private).content, fixture_pdf())
        self.client.force_login(self.other)
        self.assertEqual(self.client.get(private).status_code, 403)
        self.client.force_login(self.reviewer)
        ResourceVersion.objects.filter(pk=v.pk).update(checksum="0" * 64)
        self.assertEqual(self.client.get(private).status_code, 404)
        self.assertFalse(public_versions().exists())

    def test_invalid_pdf_uploads(self):
        pdf = fixture_pdf()
        for name, raw, mime in [
            ("wrong.txt", pdf, "text/plain"),
            ("wrong.txt", pdf, "application/pdf"),
            ("wrong.pdf", pdf, "text/plain"),
            ("fake.pdf", b"<html>no document</html>", "application/pdf"),
            ("fake.pdf", b"%PDF-1.7\nstartxref\n0\n%%EOF", "application/pdf"),
            ("bad.pdf", pdf.replace(b"xref\n0", b"bad!\n0"), "application/pdf"),
            ("cut.pdf", pdf[:-10], "application/pdf"),
            ("trailing.pdf", pdf + b"payload", "application/pdf"),
            ("large.pdf", pdf.ljust(4_000_001), "application/pdf"),
        ]:
            with self.subTest(name=name, mime=mime, length=len(raw)):
                upload = SimpleUploadedFile(name, raw, mime)
                result = self.client.post(self.new, self.payload(upload=upload))
                self.assertEqual(result.status_code, 400)
                self.assertIn("upload", result.context["form"].errors)
        self.assertFalse(ResourceVersion.objects.exists())


def fixture_pdf():
    """Generate a synthetic blank page with real byte offsets."""
    data = b"%PDF-1.4\n"
    entries = [b"0000000000 65535 f \n"]
    for number, body in enumerate((
        b"/Type /Catalog /Pages 2 0 R",
        b"/Type /Pages /Count 1 /Kids [3 0 R]",
        b"/Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources <<>>",
    ), 1):
        entries.append(b"%010d 00000 n \n" % len(data))
        data += b"%d 0 obj\n<< " % number + body + b" >>\nendobj\n"
    offset = len(data)
    data += b"xref\n0 4\n" + b"".join(entries)
    return data + b"trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % offset
