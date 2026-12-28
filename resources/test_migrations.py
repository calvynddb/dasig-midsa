from hashlib import sha256

from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase


class AttachmentMigrationTests(TransactionTestCase):
    def test_existing_attachments_and_links(self):
        old = [("resources", "0001_initial")]
        new = [("resources", "0002_attachment_format")]
        executor = MigrationExecutor(connection)
        leaves = executor.loader.graph.leaf_nodes()
        self.addCleanup(lambda: MigrationExecutor(connection).migrate(leaves))
        executor.migrate(old)
        apps = executor.loader.project_state(old).apps
        user = apps.get_model("auth", "User").objects.create(username="fixture-migration")
        doc = apps.get_model("resources", "Resource").objects.create(slug="fixture")
        versions = apps.get_model("resources", "ResourceVersion").objects
        raw = b"synthetic text"
        fields = dict(resource=doc, created_by=user, effective="2026-01-01", review_due="2099-01-01")
        versions.create(**fields, number=1, size=len(raw), content=raw, checksum=sha256(raw).hexdigest())
        versions.create(**fields, number=2, source_url="https://example.invalid/")
        executor = MigrationExecutor(connection)
        executor.migrate(new)
        model = executor.loader.project_state(new).apps.get_model("resources", "ResourceVersion")
        text, link = model.objects.order_by("number")
        self.assertEqual((text.file_format, text.content, text.checksum), ("txt", raw, sha256(raw).hexdigest()))
        self.assertEqual((link.file_format, link.content), ("", None))
