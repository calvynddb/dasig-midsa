import json
import os
import subprocess
import sys
import tempfile
from datetime import timedelta
from io import StringIO
from pathlib import Path
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command, CommandError
from django.db import OperationalError
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone

from . import media, news
from .models import Article, Category, MediaAsset


class Routes(TestCase):
    def test_pages(self):
        for route in ("/", "/midsa.html", "/news.html", "/resources/", "/help/"):
            with self.subTest(route=route):
                self.assertContains(self.client.get(route), "MIDSA")
        self.assertContains(self.client.get("/article.html?slug=test"), "Story not found", status_code=404)
        for route, target in (("/admin.html", "/officers/login/?next=/admin.html"),
                              ("/officers/", "/officers/login/?next=/officers/")):
            self.assertRedirects(self.client.get(route), target, fetch_redirect_response=False)

    def test_about_page(self):
        response = self.client.get("/about/?ref=home")
        self.assertContains(response, "<title>About MIDSA | MIDSA</title>")
        self.assertContains(response, '<link rel="canonical" href="http://testserver/about/">')
        self.assertContains(response, '<meta property="og:url" content="http://testserver/about/">')
        self.assertContains(response, '<a href="/about/" aria-current="page">About MIDSA</a>')
        self.assertContains(response, 'aria-current="page"', count=1)
        for anchor in ("programs", "join"):
            self.assertContains(response, f'id="{anchor}"', count=1)
            self.assertContains(response, f'href="/about/#{anchor}"')
        for email in ("midsa@g.msuiit.edu.ph", "midsapartnerships@gmail.com"):
            self.assertContains(response, f'href="mailto:{email}"')

    def test_home_about_links(self):
        for route in ("/", "/midsa.html"):
            response = self.client.get(route)
            self.assertContains(response, 'href="/about/"')
            for anchor in ("about", "programs", "join"):
                self.assertContains(response, f'id="{anchor}"', count=1)

    def test_shared_security_headers(self):
        for route in ("/", "/about/", "/resources/", "/help/", "/officers/login/"):
            response = self.client.get(route)
            self.assertContains(response, 'id="contact"')
            self.assertIn("frame-ancestors 'none'", response["Content-Security-Policy"])
            self.assertNotIn("unsafe-inline", response["Content-Security-Policy"])
            self.assertEqual(response["Referrer-Policy"], "same-origin")

    def test_data_boundary(self):
        self.assertEqual(self.client.get("/api/news").json()["articles"], [])
        self.assertEqual(self.client.get("/api/admin/news").status_code, 401)
        for route in ("/news.json", "/portal/settings.py", "/var/portal.sqlite3", "/.env"):
            self.assertEqual(self.client.get(route).status_code, 404)
            self.assertEqual(self.client.head(route).status_code, 404)


class Storage(TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.enterContext(override_settings(MEDIA_ROOT=temp.name))
        self.raw = (settings.BASE_DIR / "assets/logo.png").read_bytes()
        self.asset = media.store(self.raw)
        self.url = "/uploads/" + Path(self.asset.file.name).name
        self.item = dict(title="Bulletin", category="events", cover=self.url, status="draft")

    def test_visibility(self):
        def check(code):
            for method in (self.client.get, self.client.head):
                response = method(self.url)
                self.assertEqual(response.status_code, code)
                if code == 200:
                    self.assertIn("no-store", response["Cache-Control"])
                response.close()

        check(404)
        article = news.save(self.item)
        self.assertEqual(self.client.get(self.url, HTTP_X_ADMIN_TOKEN="ignored").status_code, 404)
        check(404)
        self.client.force_login(User.objects.create_superuser('synthetic'))
        with self.subTest(identity="publisher"):
            response = self.client.get(self.url)
            self.assertEqual(b"".join(response.streaming_content), self.raw)
            response.close()
        self.client.logout()
        article.update(status="published", publishedAt="2099-12-31")
        news.save(article, article["slug"])
        check(404)
        self.assertFalse(news.feed()["articles"])
        article["publishedAt"] = news.today()
        news.save(article, article["slug"])
        check(200)
        self.assertNotIn("status", news.feed()["articles"][0])
        news.save(dict(self.item, title="Second"))
        Article.objects.filter(slug="bulletin").delete()
        check(404)

    def test_invalid_edits(self):
        original = news.save(self.item)
        with self.assertRaises(ValueError):
            news.save(self.item)
        for change in (dict(category="missing"), dict(publishedAt="2026-02-31"),
                       dict(cover="/uploads/missing.png"), dict(slug="changed")):
            with self.assertRaises(ValueError):
                news.save(dict(original, **change), original["slug"])
        self.assertEqual(news.feed(True)["articles"], [original])
        link = "https://example.org/image.jpg"
        self.assertEqual(news.save(dict(original, cover=link), "bulletin")["cover"], link)

    def test_failures(self):
        self.client.force_login(User.objects.create_superuser('synthetic'))
        with self.subTest(identity="publisher"):
            for raw, code in ((b"GIF8broken", 400), (b"x" * 5000001, 413)):
                result = self.client.post("/officers/news/new/", dict(
                    action="save", version=0, image=SimpleUploadedFile("bad.gif", raw),
                    title="Invalid", body="Fixture", category="events", publishedAt=news.today(),
                    alt="Fixture", credit="Fixture"))
                self.assertEqual(result.status_code, code)
        with patch.object(MediaAsset, "save", side_effect=OperationalError):
            with self.assertRaises(OperationalError):
                media.store(self.raw)
        self.assertEqual(list(Path(self.asset.file.path).parent.iterdir()), [Path(self.asset.file.path)])
        with patch("portal.news.feed", side_effect=OperationalError):
            self.assertEqual(self.client.get("/api/news").status_code, 503)

    def test_cleanup(self):
        news.save(self.item)
        orphan = media.store(self.raw)
        old = timezone.now() - timedelta(days=2)
        MediaAsset.objects.update(created_at=old)
        for asset in (self.asset, orphan):
            os.utime(asset.file.path, (old.timestamp(), old.timestamp()))
        call_command("cleanup_media", "--dry-run", stdout=StringIO())
        self.assertTrue(Path(orphan.file.path).exists())
        with patch.object(Path, "unlink", side_effect=PermissionError), self.assertRaises(CommandError):
            call_command("cleanup_media", "--apply", stdout=StringIO())
        self.assertTrue(Path(orphan.file.path).exists())
        self.assertEqual(news.feed(True)["articles"][0]["cover"], self.url)
        call_command("cleanup_media", "--apply", stdout=StringIO())
        self.assertFalse(Path(orphan.file.path).exists())
        self.assertTrue(Path(self.asset.file.path).exists())


class LegacyImport(TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.media = self.root / "private"
        self.enterContext(override_settings(MEDIA_ROOT=self.media))
        self.uploads = self.root / "uploads"
        self.uploads.mkdir()
        self.image = (settings.BASE_DIR / "assets/logo.png").read_bytes()
        (self.uploads / "test.png").write_bytes(self.image)
        self.story = dict(title="Test", slug="test", category="campus", status="draft",
                          publishedAt="2025-01-01", cover="/uploads/test.png")
        self.data = dict(categories=[dict(slug="campus", name="Campus")], articles=[self.story])

    def load_news(self, dry=False):
        (self.root / "news.json").write_text(json.dumps(self.data))
        output = StringIO()
        call_command("import_news", source=self.root, dry_run=dry, stdout=output)
        return output.getvalue()

    def test_metadata_and_unattached_upload(self):
        for name in ("Desktop.INI", "THUMBS.db", ".DS_Store"):
            (self.uploads / name).touch()
        (self.uploads / "unused.png").write_bytes(self.image)
        report = self.load_news(dry=True)
        self.assertIn("3 system files skipped", report)
        self.assertIn("1 unattached", report)
        self.assertFalse(self.media.exists())
        self.assertFalse(Category.objects.filter(slug="campus").exists())
        self.assertFalse(MediaAsset.objects.exists())
        self.assertFalse(Article.objects.exists())
        self.load_news()
        self.assertEqual(MediaAsset.objects.count(), 2)
        self.assertEqual(self.client.get("/uploads/unused.png").status_code, 404)
        self.assertIn("0 new", self.load_news())

    def test_collect_errors_without_disclosing_content(self):
        (self.uploads / "desktop.ini").touch()
        (self.uploads / "Thumbs.db").mkdir()
        (self.uploads / "extra.txt").touch()
        (self.uploads / "bad.jpg").write_bytes(b"broken")
        self.data["articles"].extend([
            dict(self.story, slug="metadata", cover="/uploads/desktop.ini"),
            dict(self.story, slug="missing", cover="/uploads/gone.png"),
            dict(self.story, slug="private", body="private text", cover="http://example.org/?secret=42"),
        ])
        with self.assertRaises(CommandError) as caught:
            self.load_news()
        message = str(caught.exception)
        for label in ("desktop.ini", "Thumbs.db", "extra.txt", "bad.jpg", "metadata", "missing", "gone.png", "private"):
            self.assertIn(label, message)
        self.assertNotIn("secret=42", message)
        self.assertNotIn("private text", message)
        self.assertFalse(self.media.exists())
        self.assertFalse(Category.objects.filter(slug="campus").exists())

    def test_rollback_removes_only_new_files(self):
        existing = media.store(self.image, "existing.png", "existing.png")
        (self.uploads / "existing.png").write_bytes(self.image)
        with patch.object(Article, "save", side_effect=OperationalError), self.assertRaises(CommandError):
            self.load_news()
        self.assertEqual(Path(existing.file.path).read_bytes(), self.image)
        self.assertFalse((self.media / "covers/test.png").exists())
        self.assertFalse(Category.objects.filter(slug="campus").exists())
        self.assertEqual(MediaAsset.objects.count(), 1)

    def test_report_cleanup_failure(self):
        with patch.object(Article, "save", side_effect=OperationalError), \
                patch.object(Path, "unlink", side_effect=PermissionError), \
                self.assertRaisesRegex(CommandError, "Could not remove: test.png"):
            self.load_news()
        self.assertFalse(MediaAsset.objects.exists())

    def test_external_cover_round_trip(self):
        link = "https://example.org/art%20work.jpg?signature=" + "x" * 4096 + "&a=%2F%2B#image"
        self.story["cover"] = link
        self.load_news()
        article = news.feed(True)["articles"][0]
        self.assertEqual(article["cover"], link)
        self.client.force_login(User.objects.create_superuser('synthetic'))
        url = f"/officers/news/{Article.objects.get().pk}/"
        change = dict(title="Edited", body="Fixture", category="campus", alt="Fixture",
                      credit="Fixture", publishedAt=news.today(), action="submit", version=0)
        self.assertEqual(self.client.post(url, change).status_code, 302)
        self.assertEqual(Article.objects.get().revisions.first().snapshot["cover"], link)
        self.client.force_login(User.objects.create_superuser("reviewer"))
        self.assertEqual(self.client.post(url, dict(action="approve", version=2)).status_code, 302)
        self.assertEqual(news.feed()["articles"][0]["title"], "Edited")
        self.assertEqual(news.save(dict(article, slug="second", status="draft"))["cover"], link)
        self.assertEqual(news.feed()["articles"][0]["cover"], link)
        for url in ("http://example.com/a", "data:image/png;base64,abc", "javascript:void(0)",
                    "https://invalid..org/x", "https://example.org/a b", "https://example.org/a\x00b"):
            with self.subTest(url=url), self.assertRaises(ValueError):
                news.save(dict(article, cover=url), "test")


class Recovery(SimpleTestCase):
    def test_round_trip(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)
            root = source / "var"
            env = dict(os.environ, MIDSA_DATA_DIR=str(root))

            # The sandbox may place TEMP inside this checkout. Exercise the real
            # backup location guard against an isolated application copy.
            project = settings.BASE_DIR
            if source.resolve().is_relative_to(project.resolve()):
                import shutil
                project = source / "project"
                project.mkdir()
                shutil.copyfile(settings.BASE_DIR / "manage.py", project / "manage.py")
                for app in ("portal", "resources", "support"):
                    shutil.copytree(settings.BASE_DIR / app, project / app,
                                    ignore=shutil.ignore_patterns("__pycache__"))

            def run(*args, success=True):
                result = subprocess.run([sys.executable, "-B", "manage.py", *args],
                                        env=env, cwd=project, capture_output=True, text=True)
                self.assertEqual(result.returncode == 0, success, result.stderr)
                return result.stdout.strip()

            (source / "uploads").mkdir()
            raw = (settings.BASE_DIR / "assets/logo.png").read_bytes()
            (source / "uploads/test.png").write_bytes(raw)
            story = dict(title="Story", slug="story", category="events", cover="/uploads/test.png",
                         publishedAt="2020-01-01", status="published")
            data = dict(categories=[dict(slug="events", name="Events")],
                        articles=[story, dict(story, slug="private", status="draft",
                                               cover="https://example.org/?sig=" + "a" * 4096)])
            (source / "news.json").write_text(json.dumps(data))
            run("migrate", "--noinput")
            run("import_news", "--source", tmp, "--dry-run")
            self.assertFalse((root / "media/covers/test.png").exists())
            run("import_news", "--source", tmp)
            self.assertIn("0 new", run("import_news", "--source", tmp))
            story["title"] = "Conflict"
            (source / "news.json").write_text(json.dumps(data))
            run("import_news", "--source", tmp, success=False)
            check = ("from portal.news import feed; "
                     "assert [a['slug'] for a in feed()['articles']] == ['story']; "
                     "assert feed()['articles'][0]['title'] == 'Story'; "
                     "assert len(feed(True)['articles']) == 2; "
                     "assert feed(True)['articles'][1]['cover'] == 'https://example.org/?sig=' + 'a'*4096")
            run("shell", "-c", check)
            backup = Path(run("backup_portal", "--output", tmp))
            run("restore_portal", backup, "--verify-only")
            run("restore_portal", backup, success=False)
            run("shell", "-c", "from portal.models import Article; Article.objects.all().delete()")
            (root / "media/covers/test.png").unlink()
            run("restore_portal", backup, "--replace")
            run("shell", "-c", check)
            self.assertEqual((root / "media/covers/test.png").read_bytes(), raw)
            (backup / "media/covers/test.png").write_bytes(b"broken")
            run("restore_portal", backup, "--replace", success=False)
            run("shell", "-c", check)
