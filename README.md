# ПетРадар — серверная часть (REST API)

Серверная часть веб-системы поиска пропавших домашних животных на основе геопространственного анализа.
Реализована как REST API на **NestJS (TypeScript)**; данные — **PostgreSQL + PostGIS** (схема в `db/petradar_schema.sql`).

Проект выполнен в рамках лабораторных работ № 9–10 («Реализация программного решения», «Тестирование, внедрение и оценка качества») по дисциплине «Проектирование информационных систем».

## Возможности (варианты использования)

| UC | Описание | Эндпоинт |
|---|---|---|
| — | Регистрация, вход (BR-3) | `POST /api/v1/auth/register`, `POST /api/v1/auth/login` |
| UC-1 | Подать объявление о пропаже | `POST /api/v1/listings/lost` |
| UC-2 | Активировать Турбо-поиск | `POST /api/v1/listings/{id}/turbo`, `POST /api/v1/payments/callback` |
| UC-3 | Карта объявлений с фильтрами | `GET /api/v1/listings`, `GET /api/v1/listings/{id}` |
| UC-4 | Зарегистрировать находку | `POST /api/v1/listings/found` |
| UC-5 | Геоанализ и поиск совпадений | автоматически (события); `GET /api/v1/listings/{id}/matches` |
| UC-6 | Экспресс-проверка для приютов и клиник | `GET /api/v1/b2b/lookup`, `POST /api/v1/b2b/listings/{id}/confirm` |
| UC-7 | Модерация | `GET /api/v1/moderation/queue`, `POST /api/v1/moderation/listings/{id}/decision` |

Полная документация (запросы, ответы, параметры, ошибки) приведена в отчёте; реальные примеры ответов — в `docs/api-examples.json`.

## Архитектура

```
Controller (HTTP) → Service (бизнес-логика) → Repository / Adapter (интерфейсы-порты) → PostgreSQL | память | внешние сервисы
```

* `src/domain` — модели и **порты** (интерфейсы репозиториев и внешних сервисов);
* `src/<модуль>` — контроллеры, DTO и сервисы по вариантам использования (`auth`, `listings`, `matching`, `moderation`, `payments`, `b2b`, `notifications`);
* `src/infrastructure` — реализации портов: PostgreSQL, память, JWT, BCrypt, шина событий, хранилище файлов, адаптер платёжного шлюза;
* `src/core/core.module.ts` — единственное место, где абстракции связываются с реализациями (DI).

Применённые принципы и шаблоны: **SOLID**, **DRY**, **KISS**, **внедрение зависимостей (DI)**, Repository, Strategy, Observer, Adapter.

## Быстрый старт

```bash
npm install
cp .env.example .env
npm run start:dev          # режим STORAGE=memory: БД не нужна, справочники и демо-пользователи создаются автоматически
```

Демо-аккаунты (режим `memory`): `owner@petradar.by / user12345` (владелец), `lapa@shelter.by / b2b12345` (приют), `admin@petradar.by / admin12345` (модератор).

### Режим PostgreSQL

```bash
createdb petradar
psql -d petradar -f db/petradar_schema.sql
# в .env: STORAGE=postgres, DATABASE_URL=postgres://user:password@localhost:5432/petradar
npm run start:dev
```

## Тесты

```bash
npm test                   # 44 автоматических теста (node:test + tsx), не требуют БД
npm run typecheck
npm run test:coverage      # покрытие всех файлов src инструментом c8
npm run test:coverage:core # покрытие бизнес-логики без DTO, типов и PostgreSQL-адаптера
npm run test:acceptance    # приёмочные HTTP-проверки (нужен запущенный API)
npx tsx scripts/api-examples.ts   # обновляет docs/api-examples.json реальными ответами API
```

## Публикация в GitHub

```bash
git init && git add . && git commit -m "ПетРадар: серверная часть REST API"
git branch -M main
git remote add origin https://github.com/Alina-pixel-dev/petradar-api.git
git push -u origin main
```

## Сторонние компоненты

NestJS: https://nestjs.com · class-validator: https://github.com/typestack/class-validator · class-transformer: https://github.com/typestack/class-transformer ·
node-postgres (pg): https://node-postgres.com · bcryptjs: https://github.com/dcodeIO/bcrypt.js · tsx: https://tsx.is · TypeScript: https://www.typescriptlang.org
