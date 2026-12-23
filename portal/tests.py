import tempfile
from pathlib import Path
from unittest.mock import patch

from django.test import SimpleTestCase


class Routes(SimpleTestCase):
    def test_pages(self):
        for route in ("/", "/midsa.html", "/news.html", "/article.html?slug=test", "/admin.html"):
            with self.subTest(route=route):
                self.assertContains(self.client.get(route), "MIDSA")
        for route, target in (("resources", "midsa.html#resources"), ("help", "midsa.html#help"),
                              ("about", "midsa.html#about"), ("officers", "admin.html")):
            self.assertRedirects(self.client.get(f"/{route}/"), "/" + target, fetch_redirect_response=False)

    def test_data_boundary(self):
        with tempfile.TemporaryDirectory() as tmp, patch("portal.news.DB", str(Path(tmp) / "news.json")):
            self.assertEqual(self.client.get("/api/news").json()["articles"], [])
        self.assertEqual(self.client.get("/api/admin/news").status_code, 401)
        for route in ("/news.json", "/portal/settings.py", "/var/portal.sqlite3", "/.env"):
            self.assertEqual(self.client.get(route).status_code, 404)
            self.assertEqual(self.client.head(route).status_code, 404)
