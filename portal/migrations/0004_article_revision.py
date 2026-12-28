from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("portal", "0003_preserve_external_cover_urls"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]
    operations = [
        migrations.CreateModel(
            name="ArticleRevision",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("number", models.PositiveIntegerField()),
                ("actor_name", models.CharField(max_length=150)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("action", models.CharField(max_length=40)),
                ("state", models.CharField(max_length=12)),
                ("snapshot", models.JSONField()),
                ("actor", models.ForeignKey(null=True, on_delete=models.SET_NULL, to=settings.AUTH_USER_MODEL)),
                ("article", models.ForeignKey(on_delete=models.CASCADE, related_name="revisions", to="portal.article")),
                ("cover", models.ForeignKey(null=True, on_delete=models.PROTECT, related_name="revisions", to="portal.mediaasset")),
            ],
            options={
                "ordering": ["-number"],
                "constraints": [models.UniqueConstraint(fields=["article", "number"], name="unique_story_revision")],
            },
        ),
    ]
