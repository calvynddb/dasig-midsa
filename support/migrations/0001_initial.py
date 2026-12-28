from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True
    dependencies = []
    operations = [
        migrations.CreateModel(
            name="ProviderUsage",
            fields=[
                ("month", models.DateField(primary_key=True, serialize=False)),
                ("reserved", models.PositiveIntegerField(default=0)),
            ],
        ),
    ]
