from django.db import migrations

from apps.livestock.species_catalog import SPECIES


def seed(apps, schema_editor):
    Species = apps.get_model("livestock", "Species")
    for code, name, category, production, gestation, cycle in SPECIES:
        Species.objects.update_or_create(
            code=code,
            defaults={"name": name, "category": category, "production": production,
                      "gestation_days": gestation, "typical_cycle_days": cycle},
        )


class Migration(migrations.Migration):
    dependencies = [("livestock", "0001_initial")]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
