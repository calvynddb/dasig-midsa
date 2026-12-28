from django.db import migrations


def defaults(apps, schema_editor):
    category = apps.get_model("portal", "Category")
    for name in ("Announcements", "Events", "Community"):
        category.objects.get_or_create(slug=name.lower(), defaults={"name": name})


class Migration(migrations.Migration):
    dependencies = [("portal", "0001_initial")]
    operations = [migrations.RunPython(defaults, migrations.RunPython.noop)]
