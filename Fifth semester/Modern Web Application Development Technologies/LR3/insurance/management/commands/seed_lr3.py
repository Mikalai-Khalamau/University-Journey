"""Наполнение БД данными для ЛР3 (сотрудники, услуги, настройки слайдера).

Команда идемпотентна: повторный запуск не создаёт дублей.
    python manage.py seed_lr3
"""
from decimal import Decimal

from django.core.management.base import BaseCommand
from django.db import transaction

from insurance import models

EMPLOYEES = [
    {
        "full_name": "Иванов Иван Иванович",
        "description": "Начальник отдела урегулирования убытков. В страховании 14 лет.",
        "phone": "+375 (29) 111-22-33",
        "email": "ivanov@insurance.by",
        "photo_url": "https://i.pravatar.cc/160?img=12",
    },
    {
        "full_name": "Петрова Анна Сергеевна",
        "description": "Главный специалист по автострахованию (ОСАГО, КАСКО).",
        "phone": "80291112244",
        "email": "petrova@insurance.by",
        "photo_url": "https://i.pravatar.cc/160?img=45",
    },
    {
        "full_name": "Сидоров Пётр Николаевич",
        "description": "Менеджер по корпоративным клиентам, страхование имущества.",
        "phone": "8 (029) 1112255",
        "email": "sidorov@insurance.by",
        "photo_url": "https://i.pravatar.cc/160?img=33",
    },
    {
        "full_name": "Ковалёва Мария Викторовна",
        "description": "Специалист отдела ДМС, координация лечения застрахованных.",
        "phone": "+375 (29) 111 22 66",
        "email": "kovaleva@insurance.by",
        "photo_url": "https://i.pravatar.cc/160?img=47",
    },
    {
        "full_name": "Морозов Дмитрий Олегович",
        "description": "Ведущий андеррайтер, оценка крупных имущественных рисков.",
        "phone": "+375 (29) 111-22-77",
        "email": "morozov@insurance.by",
        "photo_url": "https://i.pravatar.cc/160?img=15",
    },
    {
        "full_name": "Волкова Екатерина Игоревна",
        "description": "Менеджер по работе с агентами и обучению персонала.",
        "phone": "80291112288",
        "email": "volkova@insurance.by",
        "photo_url": "https://i.pravatar.cc/160?img=32",
    },
    {
        "full_name": "Новиков Алексей Петрович",
        "description": "Специалист контакт-центра, консультирование по всем продуктам.",
        "phone": "8 (029) 1112299",
        "email": "novikov@insurance.by",
        "photo_url": "https://i.pravatar.cc/160?img=59",
    },
    {
        "full_name": "Соколова Ольга Андреевна",
        "description": "Эксперт по страхованию жизни и накопительным программам.",
        "phone": "+375 (29) 111 22 11",
        "email": "sokolova@insurance.by",
        "photo_url": "https://i.pravatar.cc/160?img=44",
    },
    {
        "full_name": "Лебедев Сергей Михайлович",
        "description": "Специалист отдела выплат, проверка документов и расчёты.",
        "phone": "80291112212",
        "email": "lebedev@insurance.by",
        "photo_url": "https://i.pravatar.cc/160?img=68",
    },
    {
        "full_name": "Козлова Наталья Дмитриевна",
        "description": "Руководитель минского филиала, развитие региональной сети.",
        "phone": "+375 (29) 111-22-13",
        "email": "kozlova@insurance.by",
        "photo_url": "https://i.pravatar.cc/160?img=25",
    },
    {
        "full_name": "Григорьев Артём Валерьевич",
        "description": "Специалист по страхованию путешественников и ВЗР.",
        "phone": "8 (029) 1112214",
        "email": "grigoriev@insurance.by",
        "photo_url": "https://i.pravatar.cc/160?img=53",
    },
    {
        "full_name": "Романова Ирина Павловна",
        "description": "Юрист страховой компании, сопровождение договоров и споров.",
        "phone": "+375 (29) 111 22 15",
        "email": "romanova@insurance.by",
        "photo_url": "https://i.pravatar.cc/160?img=49",
    },
]

SERVICES = [
    {
        "name": "ОСАГО",
        "category": "Автострахование",
        "description": "Обязательное страхование гражданской ответственности владельцев транспортных средств.",
        "price": Decimal("120.00"),
        "image_url": "insurance/images/news_1.jpg",
    },
    {
        "name": "КАСКО «Защита плюс»",
        "category": "Автострахование",
        "description": "Комплексное страхование автомобиля от угона и ущерба с эвакуацией 24/7.",
        "price": Decimal("890.00"),
        "image_url": "insurance/images/news_2.jpg",
    },
    {
        "name": "Страхование жизни",
        "category": "Личное страхование",
        "description": "Накопительная программа защиты жизни и здоровья для всей семьи.",
        "price": Decimal("450.00"),
        "image_url": "insurance/images/news_3.jpg",
    },
    {
        "name": "Страхование имущества",
        "category": "Имущество",
        "description": "Защита квартиры, дома и внутренней отделки от пожара, затопления и кражи.",
        "price": Decimal("210.00"),
        "image_url": "insurance/images/news_4.jpg",
    },
    {
        "name": "Страхование путешествий",
        "category": "Путешествия",
        "description": "Медицинская страховка для выезжающих за рубеж с круглосуточной поддержкой.",
        "price": Decimal("35.00"),
        "image_url": "insurance/images/news_5.jpg",
    },
    {
        "name": "ДМС для сотрудников",
        "category": "Медицина",
        "description": "Добровольное медицинское страхование персонала с программой чек-апов.",
        "price": Decimal("760.00"),
        "image_url": "insurance/images/news_6.jpg",
    },
    {
        "name": "Несчастный случай",
        "category": "Личное страхование",
        "description": "Финансовая защита при травмах и временной нетрудоспособности.",
        "price": Decimal("95.00"),
        "image_url": "insurance/images/news_7.jpg",
    },
    {
        "name": "Ипотечное страхование",
        "category": "Имущество",
        "description": "Комплексный полис для заёмщика: имущество, жизнь и титул.",
        "price": Decimal("340.00"),
        "image_url": "insurance/images/news_8.jpg",
    },
    {
        "name": "Киберстрахование",
        "category": "Бизнес",
        "description": "Защита бизнеса от утечек данных, мошенничества и атак вымогателей.",
        "price": Decimal("1250.00"),
        "image_url": "insurance/images/news_9.jpg",
    },
    {
        "name": "Грузоперевозки",
        "category": "Бизнес",
        "description": "Страхование карго и ответственности перевозчика на всех маршрутах.",
        "price": Decimal("560.00"),
        "image_url": "insurance/images/news_10.jpg",
    },
    {
        "name": "Сельскохозяйственные риски",
        "category": "Бизнес",
        "description": "Защита урожая и техники от погодных и биологических рисков.",
        "price": Decimal("680.00"),
        "image_url": "insurance/images/news_1.jpg",
    },
    {
        "name": "Ответственность перед третьими лицами",
        "category": "Бизнес",
        "description": "Полис для организаций: компенсация ущерба клиентам и партнёрам.",
        "price": Decimal("410.00"),
        "image_url": "insurance/images/news_2.jpg",
    },
]


def seed_employees() -> int:
    created = 0
    for item in EMPLOYEES:
        _, was_created = models.Employee.objects.get_or_create(
            email=item["email"],
            defaults=item,
        )
        created += int(was_created)
    return created


def seed_services() -> int:
    created = 0
    for item in SERVICES:
        _, was_created = models.Service.objects.get_or_create(
            name=item["name"],
            defaults=item,
        )
        created += int(was_created)
    return created


def seed_slider() -> None:
    models.SliderSetting.load()


class Command(BaseCommand):
    help = "Seed employees/services/slider settings required by lab 3."

    @transaction.atomic
    def handle(self, *args, **options):
        employees = seed_employees()
        services = seed_services()
        seed_slider()
        self.stdout.write(
            self.style.SUCCESS(
                f"LR3 data ready: employees +{employees} "
                f"(total {models.Employee.objects.count()}), "
                f"services +{services} (total {models.Service.objects.count()})."
            )
        )
