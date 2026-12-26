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
from django.core.management import call_command, CommandError
from django.db import OperationalError
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone

from . import accounts, media, news
from .models import Article, MediaAsset


class Routes(TestCase):
    def test_pages(self):
        for route in ("/", "/midsa.html", "/news.html", "/article.html?slug=test", "/admin.html"):
            with self.subTest(route=route):
                self.assertContains(self.client.get(route), "MIDSA")
        for route, target in (("resources", "midsa.html#resources"), ("help", "midsa.html#help"),
                              ("about", "midsa.html#about"), ("officers", "admin.html")):
            self.assertRedirects(self.client.get(f"/{route}/"), "/" + target, fetch_redirect_response=False)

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
        check(404)
        with patch.dict(accounts.sessions, {"valid": 10**12}):
            response = self.client.get(self.url, HTTP_X_ADMIN_TOKEN="valid")
            self.assertEqual(b"".join(response.streaming_content), self.raw)
            response.close()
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
        with patch.dict(accounts.sessions, {"valid": 10**12}):
            for raw, code in ((b"GIF8broken", 400), (b"x" * 5000001, 413)):
                result = self.client.post("/api/admin/upload", raw, content_type="image/gif",
                                          HTTP_X_ADMIN_TOKEN="valid")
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


class Recovery(SimpleTestCase):
    def test_round_trip(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)
            root = source / "var"
            env = dict(os.environ, MIDSA_DATA_DIR=str(root))

            def run(*args, success=True):
                result = subprocess.run([sys.executable, "-B", "manage.py", *args],
                                        env=env, cwd=settings.BASE_DIR, capture_output=True, text=True)
                self.assertEqual(result.returncode == 0, success, result.stderr)
                return result.stdout.strip()

            (source / "uploads").mkdir()
            raw = (settings.BASE_DIR / "assets/logo.png").read_bytes()
            (source / "uploads/test.png").write_bytes(raw)
            story = dict(title="Story", slug="story", category="events", cover="/uploads/test.png",
                         publishedAt="2020-01-01", status="published")
            data = dict(categories=[dict(slug="events", name="Events")],
                        articles=[story, dict(story, slug="private", status="draft")])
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
                     "assert len(feed(True)['articles']) == 2")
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
