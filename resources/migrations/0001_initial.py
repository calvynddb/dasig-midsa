import django.db.models.deletion as deletion
from django.conf import settings
from django.db import migrations, models


def key():
    return models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")


def actor(null=False):
    return models.ForeignKey(to=settings.AUTH_USER_MODEL, on_delete=deletion.PROTECT,
                             related_name="+", null=null)


class Migration(migrations.Migration):
    initial = True
    dependencies = [migrations.swappable_dependency(settings.AUTH_USER_MODEL)]
    operations = [
        migrations.CreateModel(name="Resource", fields=[
            ("id", key()),
            ("slug", models.SlugField(max_length=100, unique=True)),
            ("generation", models.PositiveIntegerField(default=0)),
        ]),
        migrations.CreateModel(name="ResourceVersion", fields=[
            ("id", key()),
            ("number", models.PositiveIntegerField()),
            ("title", models.CharField(max_length=180)),
            ("category", models.CharField(max_length=60)),
            ("summary", models.TextField(max_length=4000)),
            ("issuer", models.CharField(max_length=160)),
            ("source_url", models.URLField(max_length=500)),
            ("audience", models.CharField(choices=[("restricted", "Document managers"),
                                                  ("public", "Public")], default="restricted", max_length=10)),
            ("effective", models.DateField()),
            ("expires", models.DateField(blank=True, null=True)),
            ("review_due", models.DateField()),
            ("content", models.BinaryField(null=True)),
            ("size", models.PositiveIntegerField(default=0)),
            ("checksum", models.CharField(max_length=64, blank=True)),
            ("created_by", actor()),
            ("created_at", models.DateTimeField(auto_now_add=True)),
            ("approved_by", actor(null=True)),
            ("approved_at", models.DateTimeField(null=True)),
            ("resource", models.ForeignKey(to="resources.resource", on_delete=deletion.PROTECT,
                                           related_name="versions")),
        ], options={"constraints": [
            models.UniqueConstraint(fields=("resource", "number"), name="unique_resource_version"),
            models.CheckConstraint(condition=~models.Q(approved_by=models.F("created_by")),
                                   name="resource_second_reviewer"),
        ]}),
        migrations.AddField(model_name="resource", name="current",
                            field=models.ForeignKey(to="resources.resourceversion", null=True,
                                                    on_delete=deletion.PROTECT, related_name="+")),
        migrations.CreateModel(name="ResourceEvent", fields=[
            ("id", key()),
            ("actor", actor()),
            ("action", models.CharField(max_length=24)),
            ("created_at", models.DateTimeField(auto_now_add=True)),
            ("version", models.ForeignKey(to="resources.resourceversion", on_delete=deletion.PROTECT)),
        ]),
    ]
