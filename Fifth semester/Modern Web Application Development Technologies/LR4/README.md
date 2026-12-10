
onRiskCalculate, onPolicyManage, onClaimProcess, handleDocumentAnalyze/prop onDocumentAnalyze, onPaymentTrack, onRenewal, onFraudDetect. Дополнительно можно показать DOM-события onClick, onChange, onSubmit, onMouseDown и XHR onprogress/onload/onerror

































# «Гарант» — лабораторная работа 4

Учебный сайт страховой компании на React, Express и MongoDB. Реализованы открытый каталог с поиском и сортировкой, страницы филиалов и контактов, аутентификация по паролю и через Google, личный кабинет с CRUD страховых продуктов и обращений, управление полисами, загрузка сканов с прогрессом, анализ документов и AI-консультация через Google Gemini.

Подробная карта всех требований лабораторной, демонстрационных шагов и соответствующих исходников — в [Отчет_по_ЛР4.md](./Отчет_по_ЛР4.md).

## Быстрый запуск в Windows

1. Запустите Docker Desktop.
2. При необходимости создайте файл `.env` рядом с `compose.yaml`; задайте уникальный `JWT_SECRET`, `GOOGLE_CLIENT_ID` для входа Google и `GEMINI_API_KEY` для AI.
3. Дважды щёлкните `start.bat`.

Скрипт собирает и запускает приложение, загружает демонстрационные данные и открывает сайт в браузере. Для остановки дважды щёлкните `stop.bat`; MongoDB сохраняет данные между запусками.

Сайт: `http://localhost:5173`; API: `http://localhost:5000/api/health`.

## Вход через Google

1. В [Google Cloud Console](https://console.cloud.google.com/) настройте экран согласия OAuth и создайте OAuth Client ID типа **Web application**.
2. В **Authorized JavaScript origins** добавьте `http://localhost:5173` (и origin сайта, если он развёрнут по другому адресу). Redirect URI для GIS popup-потока не требуется.
3. Впишите выданный Client ID в локальный `.env`: `GOOGLE_CLIENT_ID=...apps.googleusercontent.com`.
4. Перезапустите приложение командой `docker compose up -d --build` либо снова запустите `start.bat`.

Client ID не является секретом, но не храните настройки OAuth в исходниках. Кнопка Google получает ID token через Google Identity Services; сервер проверяет подпись, audience и подтверждённый Google email, а затем выдаёт обычный JWT приложения. Для существующего аккаунта сначала войдите по паролю и привяжите Google в личном кабинете; это не позволяет автоматически присоединить чужой аккаунт только по совпавшему email.

## Gemini API

Создайте новый ключ Gemini в Google AI Studio и укажите его только в локальном `.env`:

```env
GEMINI_API_KEY=ваш_новый_ключ
GEMINI_MODEL=gemini-4-hydrogen
GEMINI_FALLBACK_MODELS=gemini-4-hydrogen,gemini-3.5-flash-lite
```

`.env` исключён из Git. После изменения ключа перезапустите контейнеры: `docker compose up -d`. Не помещайте ключ в React-код, README, скриншоты или Git.

Сервер сначала обращается к `GEMINI_MODEL`, при высокой нагрузке, временной ошибке, лимите или недоступности модели пробует модели из `GEMINI_FALLBACK_MODELS`. По умолчанию это Gemini 4 Hydrogen и Gemini 3.5 Flash-Lite. При смене модели или ключа повторно выполните `docker compose up -d`. Квоты выдаются на проект Google, зависят от модели и тарифного уровня; актуальные значения смотрите в [AI Studio Rate limits](https://aistudio.google.com/rate-limit).

После входа доступны:

- AI-консультация по страховым продуктам.
- Анализ прикреплённого PDF/JPG/PNG. Для передачи документа Google Gemini пользователь отдельно нажимает кнопку анализа и подтверждает отправку. Сервис возвращает краткое резюме; результат сохраняется в обращении.

Gemini подходит под общее требование «добавить хотя бы одно AI API» и покрывает консультацию и анализ документа. Это не Google Cloud Document AI: если преподаватель требует именно продукт Document AI, дополнительно понадобятся Google Cloud project, включённый биллинг, созданный Document AI processor и сервисные учётные данные. Секреты кода от этого проекта также должны храниться только в `.env`/секрет-хранилище.

Документация: [Gemini generateContent](https://ai.google.dev/gemini-api/docs/generate-content), [Gemini 4 Hydrogen](https://aistudio.google.com/docs/models/gemini-4-hydrogen), [Gemini 3.5 Flash-Lite](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite), [лимиты API](https://ai.google.dev/gemini-api/docs/rate-limits).

## Запуск без Docker

Нужны Node.js 18+, npm и MongoDB.

1. Скопируйте `.env.example` в `.env`, задайте `JWT_SECRET`, `MONGODB_URI` и при необходимости `GEMINI_API_KEY`.
2. Выполните `npm install`.
3. Выполните `npm run seed`.
4. Выполните `npm run dev` и откройте `http://localhost:5173`.

Production-клиент собирается командой `npm run build`; API раздаёт `client/dist`, если каталог сборки существует.

## API

- `GET /api/health` — состояние API.
- `GET /api/products`, `GET /api/products/:id` — открытый каталог, поиск `search`, сортировка `sort`/`order`.
- `POST`, `PUT`, `DELETE /api/products` — защищённое управление каталогом.
- `GET /api/branches` — открытый список филиалов.
- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/google` — регистрация и вход.
- `GET /api/auth/config` — публичная конфигурация кнопки Google; `POST /api/auth/google/link` — защищённая привязка Google к текущему аккаунту.
- `/api/policies` — полисы текущего пользователя, создание, изменение черновика, удаление, демонстрационная оплата и продление.
- `PATCH /api/policies/:id/auto-renew` — согласие на автоматическое создание черновика продления по окончании срока.
- `/api/claims` — обращения текущего пользователя, создание, изменение, удаление и загрузка скана.
- `POST /api/claims/:id/analyze-document` и `POST /api/ai/consult` — Gemini API; оба маршрута требуют авторизации.

Защищённые маршруты используют `Authorization: Bearer <token>`. Даты хранятся в UTC; интерфейс показывает локальное время устройства и UTC.

Оплата в лабораторной версии имитируется: денежные средства не списываются. Автопродление создаёт черновик, который клиент должен оплатить вручную; для настоящего списания понадобится платёжный провайдер и его sandbox/live credentials.
