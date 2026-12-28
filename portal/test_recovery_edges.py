"""Offline recovery checks with a separate synthetic SQLite installation."""
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
from contextlib import closing
from io import StringIO
from pathlib import Path

from django.conf import settings
from django.core.management import call_command, CommandError
from django.test import SimpleTestCase

from . import recovery


class RecoveryEdges(SimpleTestCase):
    def setUp(self):
        work = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.data = work / "data"
        self.output = work / "backups"
        subprocess.run(
            [sys.executable, "-B", "manage.py", "shell", "--verbosity=0", "-c",
             "from django.core.management import call_command; "
             "from django.contrib.auth.models import User; from portal.models import OfficerTerm; "
             "call_command('migrate', interactive=False, verbosity=0); "
             "OfficerTerm.objects.create(user=User.objects.create_user('synthetic'), ends_on='2099-01-01')"],
            cwd=settings.BASE_DIR, env=dict(os.environ, MIDSA_DATA_DIR=str(self.data)), check=True,
        )
        self.enterContext(self.settings(BASE_DIR=work / "project", DATA_DIR=self.data))

    def add_access(self, root):
        with closing(sqlite3.connect(root / recovery.DATABASE)) as conn, conn:
            conn.execute("UPDATE portal_officerterm SET code_digest='synthetic', code_until='2099-01-01'")
            conn.execute("INSERT INTO django_session (session_key, session_data, expire_date) "
                         "VALUES ('synthetic', '', '2099-01-01')")

    def access_state(self, root):
        with recovery.database(root / recovery.DATABASE) as conn:
            return conn.execute("SELECT (SELECT count(*) FROM django_session), code_digest, code_until "
                                "FROM portal_officerterm").fetchall()

    def test_sessions_and_codes_are_removed_only_from_staged_copies(self):
        self.add_access(self.data)
        active = [(1, "synthetic", "2099-01-01")]
        cleared = [(0, "", None)]
        out = StringIO()
        call_command("backup_portal", output=self.output, stdout=out)
        backup = Path(out.getvalue().strip())
        self.assertEqual(self.access_state(self.data), active)
        self.assertEqual(self.access_state(backup), cleared)

        # Simulate a trusted snapshot that still contains an active session.
        self.add_access(backup)
        (backup / "manifest.json").write_text(json.dumps(recovery.inventory(backup)), encoding="utf8")
        call_command("restore_portal", str(backup), replace=True, stdout=StringIO())
        self.assertEqual(self.access_state(self.data), cleared)
        self.assertEqual(self.access_state(backup), active)
        recovery.verify(backup)

    def test_migration_history_must_match_exactly(self):
        path = self.data / recovery.DATABASE
        original = path.read_bytes()
        for sql in (
            "INSERT INTO django_migrations (app, name, applied) "
            "SELECT app, name, applied FROM django_migrations LIMIT 1",
            "INSERT INTO django_migrations (app, name, applied) VALUES ('portal', 'future', CURRENT_TIMESTAMP)",
            "DELETE FROM django_migrations WHERE app = 'portal'",
        ):
            with self.subTest(sql=sql):
                path.write_bytes(original)
                with closing(sqlite3.connect(path)) as conn, conn:
                    conn.execute(sql)
                with self.assertRaisesMessage(CommandError, "Migration state"):
                    recovery.inventory(self.data)

    def test_all_apps_and_media_survive_restore(self):
        def shell(function):
            subprocess.run(
                [sys.executable, "-B", "manage.py", "shell", "--verbosity=0", "-c",
                 f"from portal.test_recovery_edges import {function}; {function}()"],
                cwd=Path(__file__).resolve().parent.parent,
                env=dict(os.environ, MIDSA_DATA_DIR=str(self.data)), check=True,
            )

        shell("seed_installation")
        self.add_access(self.data)
        out = StringIO()
        call_command("backup_portal", output=self.output, stdout=out)
        backup = Path(out.getvalue().strip())
        recovery.verify(backup)
        counts = recovery.inventory(backup)["counts"]
        for key in ("officerterm", "articlerevision", "mediaasset", "resources_resourceversion",
                    "support_ticketevent", "support_providerusage", "resources_resourceevent",
                    "auth_user_groups", "article", "resources_resource"):
            self.assertEqual(counts[key], 1, key)
        for key in ("auth_user", "support_ticket", "support_source"):
            self.assertEqual(counts[key], 2, key)

        with closing(sqlite3.connect(self.data / recovery.DATABASE)) as conn, conn:
            conn.execute("INSERT INTO resources_resource(slug, generation, current_id) "
                         "SELECT 'other', 1, current_id FROM resources_resource")
            conn.commit()
            with self.assertRaisesMessage(CommandError, "Invalid current resource"):
                recovery.inventory(self.data)
            conn.execute("DELETE FROM resources_resource WHERE slug='other'")
            conn.execute("UPDATE portal_articlerevision SET cover_id=NULL")
            conn.commit()
            with self.assertRaisesMessage(CommandError, "Invalid article revision cover"):
                recovery.inventory(self.data)
            conn.execute("UPDATE portal_articlerevision SET cover_id=(SELECT id FROM portal_mediaasset)")
            conn.execute("UPDATE resources_resourceversion SET content = X'00'")
            conn.execute("DELETE FROM support_ticketevent")
        with self.assertRaisesMessage(CommandError, "Damaged resource attachment"):
            call_command("backup_portal", output=self.output, stdout=StringIO())
        (self.data / "media/covers/fixture.png").unlink()
        call_command("restore_portal", str(backup), replace=True, stdout=StringIO())
        self.assertEqual(self.access_state(self.data), [(0, "", None)])
        shell("check_hold")
        (self.data / recovery.HOLD).unlink()
        shell("check_installation")


def seed_installation():
    import hashlib
    from datetime import timedelta
    from django.contrib.auth.models import Group, User
    from django.utils import timezone
    from resources.models import Resource, ResourceEvent, ResourceVersion
    from support.knowledge_models import Source
    from support.models import ProviderUsage
    from support.ticket_models import Ticket
    from . import media, news
    from .models import Article, ArticleRevision, Category

    author = User.objects.get(username="synthetic")
    author.groups.add(Group.objects.get_or_create(name="documents.manage")[0])
    reviewer = User.objects.create_user("synthetic-reviewer")
    today = timezone.localdate()
    later = today + timedelta(days=3)
    asset = media.store((settings.BASE_DIR / "assets/logo.png").read_bytes(), filename="fixture.png")
    story = Article.objects.create(title="Fixture", slug="fixture", category=Category.objects.get(slug="events"),
                                   status="draft", owner=author, published_at=today, cover=asset)
    ArticleRevision.objects.create(article=story, number=1, actor=author, actor_name=author.username,
                                   action="save", state="draft", snapshot=news.serialize(story), cover=asset)
    doc = Resource.objects.create(slug="fixture")
    from resources.tests import fixture_pdf
    content = fixture_pdf()
    version = ResourceVersion.objects.create(
        resource=doc, number=1, title="Fixture", category="Test", issuer="Example", summary="Test",
        source_url="https://example.invalid/guide", effective=today, review_due=later, created_by=author,
        approved_by=reviewer, approved_at=timezone.now(), file_format="pdf", content=content, size=len(content),
        checksum=hashlib.sha256(content).hexdigest(),
    )
    doc.current = version
    doc.save()
    ResourceEvent.objects.create(actor=reviewer, version=version, action="approve")
    source = Source.objects.create(
        question="Where is the guide?", passage="In the library.", title="Guide", authority="Fixture office",
        version="v1", section="Page one", url="https://example.invalid/guide", effective_on=today,
        expires_on=later, status="approved", public=True, steward=author, reviewer=reviewer,
        approved_at=timezone.now(), reviewed_on=today,
    )
    previous = Source.objects.get(pk=source.pk)
    previous.pk = None
    previous.version = "v0"
    previous.status = "superseded"
    previous.save()
    source.replaces = previous
    source.save()
    Ticket.objects.create(reference_digest=hashlib.sha256(b"b" * 43).hexdigest(),
                          expires_at=timezone.now() - timedelta(days=1))
    ticket = Ticket.objects.create(reference_digest=hashlib.sha256(b"a" * 43).hexdigest(),
                                   assignee=reviewer, expires_at=timezone.now() + timedelta(days=3))
    ticket.events.create(action="Submitted", status="New", priority="Normal", message="Private fixture")
    ProviderUsage.objects.create(month=today.replace(day=1), reserved=7)


def check_hold():
    from django.test import Client

    client = Client(HTTP_HOST="localhost")
    for path in ("/", "/officers/login/", "/uploads/fixture.png", "/api/news"):
        assert client.get(path).status_code == 503
    response = client.post("/help/status/", {"reference": "a" * 43})
    assert response.status_code == 503 and b"Private fixture" not in response.content
    assert response["Cache-Control"] == "no-store"


def check_installation():
    from django.contrib.auth.models import User
    from django.test import Client
    from resources.models import ResourceEvent
    from support.knowledge_models import Source
    from support.models import ProviderUsage
    from .models import ArticleRevision

    client = Client(HTTP_HOST="localhost")
    revision = ArticleRevision.objects.get()
    assert revision.actor.username == "synthetic" and revision.snapshot["title"] == "Fixture"
    assert Path(revision.cover.file.path).read_bytes() == (settings.BASE_DIR / "assets/logo.png").read_bytes()
    assert client.get("/uploads/fixture.png").status_code == 404
    assert Source.objects.current().get().reviewer.username == "synthetic-reviewer"
    assert Source.objects.current().get().replaces.status == "superseded"
    assert ProviderUsage.objects.get().reserved == 7
    assert client.post("/help/status/", {"reference": "b" * 43}).status_code == 404
    assert b"Private fixture" in client.post("/help/status/", {"reference": "a" * 43}).content
    version = ResourceEvent.objects.get().version
    assert version.resource.current_id == version.pk
    assert client.get(f"/resources/download/{version.pk}/").status_code == 404
    client.force_login(User.objects.get(username="synthetic"))
    from resources.tests import fixture_pdf
    download = client.get(f"/officers/documents/download/{version.pk}/")
    assert download.content == fixture_pdf() and download["Content-Type"] == "application/pdf"
    assert client.get("/officers/help/").status_code == 403
