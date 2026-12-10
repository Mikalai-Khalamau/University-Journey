"""JSON endpoints and HTML pages backed by external APIs."""
import json
import logging
import re

from django.contrib.auth.decorators import login_required
from django.contrib.auth.mixins import LoginRequiredMixin
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, render
from django.templatetags.static import static
from django.views import View

from . import models
from .services.branch_weather import weather_for_branch
from .services.nager_holidays import public_holidays

log = logging.getLogger("insurance.api")


class BranchWeatherJsonView(LoginRequiredMixin, View):
    """Nominatim + Open-Meteo for branch city (two external services)."""

    def get(self, request, pk, *args, **kwargs):
        branch = get_object_or_404(models.Branch, pk=pk)
        try:
            payload = weather_for_branch(branch)
        except Exception as exc:
            log.exception("branch_weather failed: %s", exc)
            return JsonResponse(
                {"ok": False, "error": "upstream_error"},
                status=502,
            )
        status = 200 if payload.get("ok") else 404
        log.info("branch_weather api branch_id=%s ok=%s", pk, payload.get("ok"))
        return JsonResponse(payload, status=status)


class PublicHolidaysJsonView(LoginRequiredMixin, View):
    """Nager.Date public holidays (second external API)."""

    def get(self, request, year, *args, **kwargs):
        country = (request.GET.get("country") or "BY").upper()[:2]
        try:
            items = public_holidays(int(year), country)
        except ValueError:
            return JsonResponse({"error": "invalid_year"}, status=400)
        except Exception as exc:
            log.exception("holidays failed: %s", exc)
            return JsonResponse({"error": "upstream_error"}, status=502)
        slim = [
            {"date": h.get("date"), "name": h.get("name"), "localName": h.get("localName")}
            for h in items[:64]
        ]
        return JsonResponse(
            {"year": int(year), "country": country, "count": len(slim), "holidays": slim}
        )


@login_required
def holidays_page(request, year: int):
    """Human-readable holidays list (Nager.Date API) — for lab demo."""
    country = (request.GET.get("country") or "BY").upper()[:2]
    error = None
    try:
        items = public_holidays(int(year), country)
    except ValueError:
        items = []
        error = "Неверный год."
    except Exception as exc:
        log.exception("holidays page failed: %s", exc)
        items = []
        error = "Сервис праздников недоступен. Проверьте интернет."
    rows = [
        {
            "date": h.get("date", ""),
            "name": h.get("localName") or h.get("name") or "—",
        }
        for h in items
    ]
    return render(
        request,
        "insurance/holidays.html",
        {
            "year": year,
            "country": country,
            "holidays": rows,
            "error": error,
            "json_url_name": "insurance:api-holidays",
        },
    )


# --- Laboratory work 3: JSON API для таблицы сотрудников ---------------------

# URL фото: строго http(s)://… и окончание .php / .html (требование ЛР3).
PHOTO_URL_RE = re.compile(r"^https?://.+\.(?:php|html)$", re.IGNORECASE)
# Телефон: допускаем 80XXXXXXXXX, +375XXXXXXXXX, 375XXXXXXXXX,
# пробелы, скобки и дефисы (например, +375 (29) 111-22-33).
PHONE_SPACES_RE = re.compile(r"[\s()\-]")
PHONE_RE = re.compile(r"^(?:\+375|80|375)\d{9}$")


def normalize_phone(raw: str) -> str:
    return PHONE_SPACES_RE.sub("", (raw or "").strip())


def is_valid_employee_phone(raw: str) -> bool:
    return bool(PHONE_RE.match(normalize_phone(raw)))


def is_valid_photo_url(raw: str) -> bool:
    return bool(PHOTO_URL_RE.match((raw or "").strip()))


class EmployeesApiView(View):
    """GET — список сотрудников, POST — добавление новой записи (AJAX)."""

    @staticmethod
    def serialize(employee):
        return {
            "id": employee.pk,
            "full_name": employee.full_name,
            "photo": employee.photo_src,
            "description": employee.description,
            "phone": employee.phone,
            "email": employee.email,
            "photo_url": employee.photo_url,
        }

    def get(self, request, *args, **kwargs):
        employees = [self.serialize(e) for e in models.Employee.objects.all()]
        return JsonResponse(
            {"ok": True, "count": len(employees), "employees": employees}
        )

    def post(self, request, *args, **kwargs):
        # Поддерживаем и JSON (fetch), и обычную HTML-форму.
        if request.content_type and "application/json" in request.content_type:
            try:
                payload = json.loads(request.body.decode("utf-8") or "{}")
            except (ValueError, UnicodeDecodeError):
                return JsonResponse(
                    {"ok": False, "errors": {"__all__": "Некорректный JSON."}},
                    status=400,
                )
        else:
            payload = request.POST.dict()

        data = {
            "full_name": (payload.get("full_name") or "").strip(),
            "photo_url": (payload.get("photo_url") or "").strip(),
            "description": (payload.get("description") or "").strip(),
            "phone": (payload.get("phone") or "").strip(),
            "email": (payload.get("email") or "").strip(),
        }
        errors = {}

        if len(data["full_name"]) < 3:
            errors["full_name"] = "Укажите ФИО (не менее 3 символов)."
        if not is_valid_photo_url(data["photo_url"]):
            errors["photo_url"] = (
                "URL должен начинаться с http:// или https:// и заканчиваться .php или .html."
            )
        if len(data["description"]) < 5:
            errors["description"] = "Добавьте описание (не менее 5 символов)."
        if not is_valid_employee_phone(data["phone"]):
            errors["phone"] = (
                "Телефон в формате 80291112233, 8 (029) 1112233 "
                "или +375 (29) 111-22-33."
            )
        try:
            validate_email(data["email"])
        except ValidationError:
            errors["email"] = "Некорректный email."

        if errors:
            return JsonResponse({"ok": False, "errors": errors}, status=400)

        employee = models.Employee.objects.create(**data)
        log.info("employee created via api id=%s", employee.pk)
        return JsonResponse(
            {"ok": True, "employee": self.serialize(employee)},
            status=201,
        )


class SliderSettingsApiView(View):
    """Чтение/сохранение интервала автопрокрутки слайдера (задание 1)."""

    def get(self, request, *args, **kwargs):
        setting = models.SliderSetting.load()
        return JsonResponse({"ok": True, "delay": setting.delay})

    def post(self, request, *args, **kwargs):
        if not request.user.is_authenticated or not request.user.is_staff:
            return JsonResponse(
                {"ok": False, "error": "Изменять настройку может только администратор."},
                status=403,
            )

        if request.content_type and "application/json" in request.content_type:
            try:
                payload = json.loads(request.body.decode("utf-8") or "{}")
            except (ValueError, UnicodeDecodeError):
                payload = {}
        else:
            payload = request.POST.dict()

        try:
            delay = int(payload.get("delay"))
        except (TypeError, ValueError):
            return JsonResponse(
                {"ok": False, "error": "delay должен быть целым числом."},
                status=400,
            )
        if not 1 <= delay <= 60:
            return JsonResponse(
                {"ok": False, "error": "delay должен быть от 1 до 60 секунд."},
                status=400,
            )

        setting = models.SliderSetting.load()
        setting.delay = delay
        setting.save(update_fields=["delay", "updated_at"])
        log.info("slider delay updated to %s", delay)
        return JsonResponse({"ok": True, "delay": setting.delay})
