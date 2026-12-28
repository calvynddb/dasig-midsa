from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("support", "0001_initial"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="Source",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("question", models.CharField(max_length=300)),
                ("passage", models.TextField(max_length=4000)),
                ("title", models.CharField(max_length=240)),
                ("authority", models.CharField(max_length=240)),
                ("version", models.CharField(max_length=100)),
                ("section", models.CharField(max_length=240)),
                ("url", models.URLField(max_length=1000)),
                ("reviewed_on", models.DateField(blank=True, null=True)),
                ("effective_on", models.DateField()),
                ("expires_on", models.DateField()),
                ("status", models.CharField(choices=[
                    ("draft", "Draft"), ("approved", "Approved"), ("withdrawn", "Withdrawn"),
                    ("superseded", "Superseded"),
                ], default="draft", max_length=12)),
                ("public", models.BooleanField(default=False)),
                ("approved_at", models.DateTimeField(blank=True, null=True)),
                ("withdrawn_at", models.DateTimeField(blank=True, null=True)),
                ("replaces", models.ForeignKey(blank=True, null=True, on_delete=models.PROTECT,
                                              related_name="revisions", to="support.source")),
                ("reviewer", models.ForeignKey(blank=True, null=True, on_delete=models.PROTECT,
                                              related_name="+", to=settings.AUTH_USER_MODEL)),
                ("steward", models.ForeignKey(on_delete=models.PROTECT, related_name="+",
                                             to=settings.AUTH_USER_MODEL)),
                ("withdrawn_by", models.ForeignKey(blank=True, null=True, on_delete=models.PROTECT,
                                                  related_name="+", to=settings.AUTH_USER_MODEL)),
            ],
        ),
    ]
