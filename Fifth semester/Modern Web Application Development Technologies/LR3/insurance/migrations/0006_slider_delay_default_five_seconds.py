import django.core.validators
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("insurance", "0005_employee_service_slidersetting"),
    ]

    operations = [
        migrations.AlterField(
            model_name="slidersetting",
            name="delay",
            field=models.PositiveSmallIntegerField(
                default=5,
                validators=[
                    django.core.validators.MinValueValidator(1),
                    django.core.validators.MaxValueValidator(60),
                ],
                verbose_name="Интервал автопрокрутки, сек",
            ),
        ),
    ]
