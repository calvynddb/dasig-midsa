import importlib
import tomllib

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.test import SimpleTestCase, TestCase, override_settings

from .deployment import production_config
from .media import store
from .models import Article, Category
from .storage import PrivateCoverStorage


class DeploymentTests(SimpleTestCase):
    def test_runtime_dependencies_match(self):
        project = tomllib.loads((settings.BASE_DIR / "pyproject.toml").read_text(encoding="utf-8"))
        requirements = (settings.BASE_DIR / "requirements.txt").read_text(encoding="utf-8").splitlines()
        self.assertCountEqual(project["project"]["dependencies"], requirements)

    def test_wsgi_target(self):
        with (settings.BASE_DIR / "pyproject.toml").open("rb") as source:
            target = tomllib.load(source)["tool"]["vercel"]["entrypoint"]
        module, name = target.split(":")
        self.assertEqual(settings.WSGI_APPLICATION, module + "." + name)
        self.assertTrue(callable(getattr(importlib.import_module(module), name)))

    def test_requires_durable_config(self):
        env = dict(MIDSA_SECRET_KEY="x" * 64, MIDSA_ALLOWED_HOSTS="test.example",
                   DATABASE_URL="postgresql://user:abc%40xyz@db.example:6543/app")
        _, hosts, db = production_config(env)
        self.assertEqual(hosts, ["test.example"])
        self.assertEqual(db["PASSWORD"], "abc@xyz")
        self.assertEqual(db["OPTIONS"]["sslmode"], "require")
        for key, value in [("MIDSA_SECRET_KEY", ""), ("MIDSA_ALLOWED_HOSTS", "*"),
                           ("DATABASE_URL", ""), ("DATABASE_URL", "sqlite:///tmp/data"),
                           ("DATABASE_URL", env["DATABASE_URL"] + "?sslmode=disable")]:
            with self.assertRaises(ImproperlyConfigured):
                production_config({**env, key: value})


@override_settings(STORAGES={"default": {"BACKEND": "portal.storage.PrivateCoverStorage"}})
class CoverTests(TestCase):
    def test_private_round_trip(self):
        raw = (settings.BASE_DIR / "assets/logo.png").read_bytes()
        asset = store(raw)
        name = asset.file.name
        storage = PrivateCoverStorage()
        self.assertEqual(storage.open(name).read(), raw)
        self.assertEqual(self.client.get("/uploads/" + name.split("/")[-1]).status_code, 404)
        Article.objects.create(slug="test", title="Test", category=Category.objects.get(slug="events"),
                               status="published", published_at="2020-01-01", cover=asset)
        response = self.client.get("/uploads/" + name.split("/")[-1])
        self.assertEqual(b"".join(response.streaming_content), raw)
        self.assertIn("private", response["Cache-Control"])
        asset.file.delete(save=False)
        self.assertFalse(storage.exists(name))
