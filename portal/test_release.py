from io import StringIO
from unittest.mock import MagicMock, patch

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.exceptions import ImproperlyConfigured
from django.core.management import call_command, CommandError
from django.test import Client, SimpleTestCase, TestCase, override_settings
from django.utils import timezone

from portal.catalog import catalog
from portal.deployment import production_config
from portal.management.commands.prepare_private_schema import Command as SchemaCommand
from portal.models import Article, HighlightRevision, PrivateCover
from portal.private_schema import select_schema
from resources.models import ResourceVersion
from support.knowledge_models import Source


class ConfigTests(SimpleTestCase):
    def test_pool(self):
        env = dict(MIDSA_SECRET_KEY="x"*64, VERCEL="1", VERCEL_URL="preview.example",
                   MIDSA_ALLOWED_HOSTS="site.example",
                   POSTGRES_URL="postgres://postgres.ref:p%40ss@pool.example:6543/postgres?pgbouncer=true")
        _, hosts, db = production_config(env)
        self.assertEqual(hosts, ["site.example", "preview.example"])
        self.assertEqual(db["OPTIONS"], {"sslmode": "require", "prepare_threshold": None})
        self.assertEqual(db["PASSWORD"], "p@ss")
        direct = "postgres://user:pass@db.example:5432/postgres"
        self.assertEqual(production_config(dict(env, DATABASE_URL=direct))[2]["HOST"], "db.example")
        for changes in (dict(VERCEL=""), dict(VERCEL_URL="*.example"), dict(DATABASE_URL="bad"),
                        dict(DATABASE_URL=direct+"?options=public"), dict(DATABASE_URL=direct+"?sslmode=disable"),
                        dict(DATABASE_URL=direct+"?sslmode=disable&sslmode=require")):
            with self.assertRaises(ImproperlyConfigured):
                production_config(dict(env, **changes))

    @override_settings(PRODUCTION=True, TRANSACTION_POOL=False)
    def test_schema_audit_rejects_grants_public_tables_and_missing_tables(self):
        driver = MagicMock()
        cursor = driver.connect.return_value.__enter__.return_value.cursor.return_value.__enter__.return_value
        command = SchemaCommand(stdout=StringIO())
        with patch.dict("os.environ", DATABASE_URL="postgresql://synthetic.invalid/test"), patch.dict(
            "sys.modules", psycopg=driver
        ):
            for acl, tables in [((True, False), []), ((True, True), [("public", "auth_user")]),
                                ((True, True), [])]:
                cursor.fetchone.side_effect = [None, acl]
                cursor.fetchall.return_value = tables
                with self.assertRaises(CommandError):
                    command.handle(check_only=True)
            cursor.fetchone.side_effect = [None, (1,), (1,), (True, True)]
            command.handle(check_only=False)
        sql = [call.args[0] for call in cursor.execute.call_args_list]
        for role in ("PUBLIC", "anon", "authenticated"):
            self.assertIn("REVOKE ALL ON SCHEMA midsa_private FROM " + role, sql)
            self.assertIn("REVOKE ALL ON ALL TABLES IN SCHEMA midsa_private FROM " + role, sql)

    def test_schema_fails_closed(self):
        cursor = MagicMock()
        for result in [(None, False), ("public", False), ("midsa_private", True)]:
            cursor.fetchone.return_value = result
            with self.assertRaises(ImproperlyConfigured):
                select_schema(cursor, local=True)
        cursor.fetchone.return_value = ("midsa_private", False)
        select_schema(cursor, local=False)
        calls = [call.args[0] for call in cursor.execute.call_args_list]
        self.assertIn("SET LOCAL search_path TO midsa_private", calls)
        self.assertIn("SET search_path TO midsa_private", calls)


@override_settings(STORAGES={"default": {"BACKEND": "portal.storage.PrivateCoverStorage"}})
class SeedTests(TestCase):
    def seed(self, **kwargs):
        call_command("seed_public", stdout=StringIO(), **kwargs)

    def test_persistent_routes_and_access(self):
        client = Client(enforce_csrf_checks=True)
        self.assertEqual(client.get("/api/news").json()["articles"], [])
        self.seed()
        self.assertEqual(len(client.get("/api/news").json()["articles"]), 4)
        for path in ("/", "/news.html", "/resources/", "/help/", "/help/contact/", "/officers/login/"):
            self.assertEqual(client.get(path).status_code, 200, path)
        self.assertEqual(client.get("/officers/").status_code, 302)
        self.assertEqual(client.get("/api/admin/news").status_code, 401)
        self.assertEqual(client.post("/help/").status_code, 403)
        user = get_user_model().objects.create_user("fixture-editor")
        client.force_login(user)
        self.assertEqual(client.get("/api/admin/news").status_code, 403)
        user.groups.add(Group.objects.get_or_create(name="news.edit")[0])
        for path in ("/officers/", "/officers/news/", "/api/admin/news"):
            self.assertEqual(client.get(path).status_code, 200, path)
        self.assertEqual(client.get("/officers/help/").status_code, 403)
        self.assertEqual(client.post("/officers/logout/").status_code, 403)
        for path in ("/api/news", "/api/admin/news"):
            self.assertEqual(client.post(path, HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value).status_code, 405)

    def test_public_only(self):
        self.seed()
        self.seed()
        self.assertFalse(get_user_model().objects.exists())
        self.assertFalse(Source.objects.exists())
        self.assertEqual(Article.objects.count(), 4)
        self.assertEqual(PrivateCover.objects.count(), 4)
        self.assertEqual(HighlightRevision.objects.count(), 5)
        home = self.client.get("/")
        self.assertContains(home, "/assets/program-penguin.webp", count=5)
        for story in catalog():
            self.assertContains(home, story.image)
            self.assertContains(home, f"{story.preview_path}-480.webp 480w")
            page = self.client.get("/article.html", {"slug": story.slug})
            self.assertContains(page, story.hashtags)
            self.assertContains(page, "edition-article")
            self.assertNotContains(page, f"{story.preview_path}-480.webp")
        self.assertNotContains(home, "Lorem ipsum")
        self.assertNotContains(home, "gsap-3.15.1")
        Article.objects.update(status="draft")
        HighlightRevision.objects.update(live=False)
        self.seed()
        self.assertFalse(Article.objects.live().exists())
        self.assertFalse(HighlightRevision.published().exists())

    def test_review(self):
        user = get_user_model()
        first = user.objects.create_user("fixture-a", is_superuser=True)
        second = user.objects.create_user("fixture-b", is_superuser=True)
        review = dict(steward_id=first.pk, reviewer_id=second.pk, reviewed_on=timezone.localdate())
        with self.assertRaises(CommandError):
            self.seed(**dict(review, reviewer_id=first.pk))
        self.seed(**review)
        self.seed(**review)
        self.assertEqual(Source.objects.current().count(), 2)
        self.assertEqual(ResourceVersion.objects.public().count(), 2)
        self.assertContains(self.client.get("/help/"), "scholarship benefits")
        self.assertContains(self.client.get("/resources/"), "MSU-IIT Admissions")
