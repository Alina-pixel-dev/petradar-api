-- =====================================================================
-- ПетРадар: физическая модель БД (PostgreSQL 15+, PostGIS 3)
-- NFR-D-1: координаты хранятся в WGS-84 (EPSG:4326) типом geometry(Point, 4326)
-- NFR-D-2: целостность обеспечивается внешними ключами
-- =====================================================================
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE SCHEMA IF NOT EXISTS petradar;
SET search_path TO petradar, public;

-- ---------- 1. Перечисляемые типы ----------
CREATE TYPE user_role           AS ENUM ('user', 'b2b_staff', 'admin');
CREATE TYPE account_status      AS ENUM ('pending', 'active', 'blocked');
CREATE TYPE org_type            AS ENUM ('shelter', 'clinic');
CREATE TYPE verification_status AS ENUM ('pending', 'verified', 'rejected');
CREATE TYPE listing_type        AS ENUM ('lost', 'found');
CREATE TYPE pet_sex             AS ENUM ('male', 'female', 'unknown');
CREATE TYPE listing_status      AS ENUM ('pending_moderation', 'active', 'rejected', 'pet_found', 'closed');
CREATE TYPE moderation_verdict  AS ENUM ('approved', 'rejected');
CREATE TYPE match_status        AS ENUM ('new', 'notified', 'confirmed', 'dismissed');
CREATE TYPE payment_status      AS ENUM ('created', 'paid', 'failed', 'cancelled');
CREATE TYPE notif_channel       AS ENUM ('push', 'email');
CREATE TYPE notif_kind          AS ENUM ('zone_alert', 'match', 'moderation', 'receipt');
CREATE TYPE notif_status        AS ENUM ('queued', 'sent', 'failed');

-- ---------- 2. Организации и пользователи ----------
CREATE TABLE organization (
    organization_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name            VARCHAR(150) NOT NULL,
    unp             CHAR(9) NOT NULL UNIQUE CHECK (unp ~ '^[0-9]{9}$'),
    org_kind        org_type NOT NULL,
    address         VARCHAR(255) NOT NULL,
    location        geometry(Point, 4326) NOT NULL,
    contact_phone   VARCHAR(13) NOT NULL CHECK (contact_phone ~ '^\+375[0-9]{9}$'),
    verification    verification_status NOT NULL DEFAULT 'pending',
    verified_by     INT,
    verified_at     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE app_user (
    user_id         INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email           VARCHAR(254) NOT NULL,
    password_hash   CHAR(60) NOT NULL,                  -- BCrypt, cost >= 12 (NFR-Q-3)
    last_name       VARCHAR(50) NOT NULL,
    first_name      VARCHAR(50) NOT NULL,
    phone           VARCHAR(13) NOT NULL CHECK (phone ~ '^\+375[0-9]{9}$'),
    role            user_role NOT NULL DEFAULT 'user',
    status          account_status NOT NULL DEFAULT 'active',
    organization_id INT REFERENCES organization (organization_id) ON DELETE RESTRICT,
    consent_at      TIMESTAMPTZ NOT NULL,               -- согласие по Закону № 99-З
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_staff_has_org CHECK ((role = 'b2b_staff') = (organization_id IS NOT NULL))
);
CREATE UNIQUE INDEX ux_app_user_email ON app_user (lower(email));

ALTER TABLE organization
    ADD CONSTRAINT fk_org_verified_by FOREIGN KEY (verified_by)
    REFERENCES app_user (user_id) ON DELETE SET NULL;

-- ---------- 3. Справочники ----------
CREATE TABLE species (
    species_id SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name       VARCHAR(40) NOT NULL UNIQUE
);
CREATE TABLE breed (
    breed_id   SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    species_id SMALLINT NOT NULL REFERENCES species (species_id) ON DELETE RESTRICT,
    name       VARCHAR(80) NOT NULL,
    UNIQUE (species_id, name)
);
CREATE TABLE coat_color (
    color_id SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name     VARCHAR(40) NOT NULL UNIQUE
);

-- ---------- 4. Объявления и фотографии ----------
CREATE TABLE listing (
    listing_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind            listing_type NOT NULL,
    author_id       INT NOT NULL REFERENCES app_user (user_id) ON DELETE RESTRICT,
    breed_id        SMALLINT NOT NULL REFERENCES breed (breed_id),
    color_id        SMALLINT NOT NULL REFERENCES coat_color (color_id),
    sex             pet_sex NOT NULL DEFAULT 'unknown',
    pet_name        VARCHAR(50),
    special_marks   TEXT,
    chip_number     CHAR(15) CHECK (chip_number ~ '^[0-9]{15}$'),
    event_at        TIMESTAMPTZ NOT NULL,
    location        geometry(Point, 4326) NOT NULL,
    address_text    VARCHAR(255),
    radius_km       SMALLINT NOT NULL DEFAULT 5 CHECK (radius_km IN (5, 20)),   -- BR-1, BR-2
    status          listing_status NOT NULL DEFAULT 'pending_moderation',
    location_public BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    closed_at       TIMESTAMPTZ,
    CONSTRAINT ck_event_not_future CHECK (event_at <= created_at + INTERVAL '5 minutes'),
    CONSTRAINT ck_closed_at CHECK ((status IN ('pet_found', 'closed')) = (closed_at IS NOT NULL))
);

CREATE TABLE listing_photo (
    photo_id    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    listing_id  BIGINT NOT NULL REFERENCES listing (listing_id) ON DELETE CASCADE,
    storage_key VARCHAR(255) NOT NULL UNIQUE,
    mime_type   VARCHAR(10) NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png')),
    size_bytes  INT NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),         -- FR1-4: до 10 Мб
    is_main     BOOLEAN NOT NULL DEFAULT FALSE,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ux_photo_one_main ON listing_photo (listing_id) WHERE is_main;

-- ---------- 5. Модерация, совпадения ----------
CREATE TABLE moderation_decision (
    decision_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    listing_id    BIGINT NOT NULL REFERENCES listing (listing_id) ON DELETE CASCADE,
    moderator_id  INT NOT NULL REFERENCES app_user (user_id) ON DELETE RESTRICT,
    verdict       moderation_verdict NOT NULL,
    reject_reason TEXT,
    decided_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_reason_on_reject CHECK
        ((verdict = 'rejected') = (reject_reason IS NOT NULL AND length(btrim(reject_reason)) > 0))   -- FR7-3
);

CREATE TABLE match_result (
    match_id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    lost_listing_id  BIGINT NOT NULL REFERENCES listing (listing_id) ON DELETE CASCADE,
    found_listing_id BIGINT NOT NULL REFERENCES listing (listing_id) ON DELETE CASCADE,
    distance_km      NUMERIC(6,3) NOT NULL CHECK (distance_km >= 0),             -- BR-5
    k_match          NUMERIC(4,3) NOT NULL CHECK (k_match BETWEEN 0 AND 1),      -- BR-6
    status           match_status NOT NULL DEFAULT 'new',
    confirmed_by     INT REFERENCES app_user (user_id) ON DELETE SET NULL,
    confirmed_at     TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (lost_listing_id, found_listing_id),
    CONSTRAINT ck_match_distinct CHECK (lost_listing_id <> found_listing_id)
);

-- ---------- 6. Тарифы и платежи ----------
CREATE TABLE tariff (
    tariff_id SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code      VARCHAR(20) NOT NULL UNIQUE,
    title     VARCHAR(80) NOT NULL,
    radius_km SMALLINT NOT NULL CHECK (radius_km IN (5, 20)),
    price     NUMERIC(8,2) NOT NULL CHECK (price >= 0),
    currency  CHAR(3) NOT NULL DEFAULT 'BYN',
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE payment (
    payment_id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    listing_id     BIGINT NOT NULL REFERENCES listing (listing_id) ON DELETE RESTRICT,
    tariff_id      SMALLINT NOT NULL REFERENCES tariff (tariff_id),
    transaction_id VARCHAR(64) NOT NULL UNIQUE,                                  -- FR2-2
    amount         NUMERIC(8,2) NOT NULL CHECK (amount > 0),
    currency       CHAR(3) NOT NULL DEFAULT 'BYN',
    status         payment_status NOT NULL DEFAULT 'created',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    paid_at        TIMESTAMPTZ,
    CONSTRAINT ck_paid_at CHECK ((status = 'paid') = (paid_at IS NOT NULL))
);

-- ---------- 7. Уведомления и устройства ----------
CREATE TABLE notification (
    notification_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         INT NOT NULL REFERENCES app_user (user_id) ON DELETE CASCADE,
    listing_id      BIGINT REFERENCES listing (listing_id) ON DELETE CASCADE,
    match_id        BIGINT REFERENCES match_result (match_id) ON DELETE CASCADE,
    channel         notif_channel NOT NULL,
    kind            notif_kind NOT NULL,
    status          notif_status NOT NULL DEFAULT 'queued',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at         TIMESTAMPTZ,
    CONSTRAINT ck_notif_target CHECK (listing_id IS NOT NULL OR match_id IS NOT NULL),
    CONSTRAINT ck_sent_at CHECK ((status = 'sent') = (sent_at IS NOT NULL))
);

CREATE TABLE device_subscription (
    subscription_id     INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id             INT NOT NULL REFERENCES app_user (user_id) ON DELETE CASCADE,
    endpoint            TEXT NOT NULL UNIQUE,                                    -- Web Push (RFC 8030)
    p256dh_key          VARCHAR(100) NOT NULL,
    auth_key            VARCHAR(50) NOT NULL,
    last_location       geometry(Point, 4326),
    location_updated_at TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- 8. Индексы ----------
CREATE INDEX ix_listing_geog        ON listing USING GIST ((location::geography));          -- NFR-Q-1
CREATE INDEX ix_listing_active      ON listing (kind, event_at DESC) WHERE status = 'active';
CREATE INDEX ix_listing_author      ON listing (author_id);
CREATE INDEX ix_listing_breed       ON listing (breed_id);
CREATE INDEX ix_listing_chip        ON listing (chip_number) WHERE chip_number IS NOT NULL;
CREATE INDEX ix_moderation_listing  ON moderation_decision (listing_id);
CREATE INDEX ix_match_found         ON match_result (found_listing_id);
CREATE INDEX ix_match_status        ON match_result (status);
CREATE INDEX ix_payment_listing     ON payment (listing_id);
CREATE INDEX ix_notification_queue  ON notification (created_at) WHERE status = 'queued';
CREATE INDEX ix_notification_user   ON notification (user_id);
CREATE INDEX ix_device_user         ON device_subscription (user_id);
CREATE INDEX ix_device_geog         ON device_subscription USING GIST ((last_location::geography));

-- ---------- 9. Функции и триггеры ----------
CREATE FUNCTION touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END $$;
CREATE TRIGGER trg_listing_touch BEFORE UPDATE ON listing
    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE FUNCTION require_photo_before_active() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM listing_photo WHERE listing_id = NEW.listing_id) THEN
        RAISE EXCEPTION 'Для публикации объявления необходима минимум одна фотография';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_listing_photo_required BEFORE UPDATE OF status ON listing
    FOR EACH ROW WHEN (NEW.status = 'active') EXECUTE FUNCTION require_photo_before_active();

CREATE FUNCTION apply_moderation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE listing
       SET status = CASE NEW.verdict WHEN 'approved' THEN 'active'::listing_status
                                     ELSE 'rejected'::listing_status END
     WHERE listing_id = NEW.listing_id;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_moderation_apply AFTER INSERT ON moderation_decision
    FOR EACH ROW EXECUTE FUNCTION apply_moderation();                                 -- FR7-2, FR7-3

CREATE FUNCTION check_match_kinds() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF (SELECT kind FROM listing WHERE listing_id = NEW.lost_listing_id) <> 'lost'
    OR (SELECT kind FROM listing WHERE listing_id = NEW.found_listing_id) <> 'found' THEN
        RAISE EXCEPTION 'Совпадение должно связывать объявление о пропаже с объявлением о находке';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_match_kinds BEFORE INSERT OR UPDATE ON match_result
    FOR EACH ROW EXECUTE FUNCTION check_match_kinds();

CREATE FUNCTION apply_paid_tariff() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE listing
       SET radius_km = (SELECT radius_km FROM tariff WHERE tariff_id = NEW.tariff_id)
     WHERE listing_id = NEW.listing_id;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_payment_paid_ins AFTER INSERT ON payment
    FOR EACH ROW WHEN (NEW.status = 'paid') EXECUTE FUNCTION apply_paid_tariff();
CREATE TRIGGER trg_payment_paid_upd AFTER UPDATE OF status ON payment
    FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM 'paid' AND NEW.status = 'paid')
    EXECUTE FUNCTION apply_paid_tariff();                                             -- FR2-3

-- ---------- 10. Представление для карты ----------
CREATE VIEW v_map_marker AS
SELECT l.listing_id, l.kind, s.name AS species, b.name AS breed, c.name AS color,
       ST_X(l.location) AS lon, ST_Y(l.location) AS lat,
       l.radius_km, (l.radius_km = 20) AS is_turbo, l.event_at
  FROM listing l
  JOIN breed b      ON b.breed_id = l.breed_id
  JOIN species s    ON s.species_id = b.species_id
  JOIN coat_color c ON c.color_id = l.color_id
 WHERE l.status = 'active';

-- ---------- 11. Начальные данные (DML) ----------
INSERT INTO species (name) VALUES ('Собака'), ('Кошка');
INSERT INTO breed (species_id, name) VALUES
    (1, 'Метис / беспородная'), (1, 'Немецкая овчарка'), (1, 'Спаниель'), (1, 'Такса'), (1, 'Лабрадор'),
    (2, 'Беспородная'), (2, 'Британская'), (2, 'Сиамская'), (2, 'Мейн-кун');
INSERT INTO coat_color (name) VALUES
    ('Чёрный'), ('Белый'), ('Серый'), ('Рыжий'), ('Коричневый'), ('Палевый'),
    ('Чёрно-рыжий'), ('Бело-серый'), ('Трёхцветный'), ('Другой');
INSERT INTO tariff (code, title, radius_km, price) VALUES
    ('BASE',  'Базовый поиск',  5,  0.00),
    ('TURBO', 'Турбо-поиск',   20, 10.00);                                           -- FR2-1

-- ---------- 12. Примеры запросов ----------
-- 12.1. UC-5, FR5-1: встречные объявления в радиусе R (BR-4, BR-5)
SELECT f.listing_id,
       ST_Distance(l.location::geography, f.location::geography) / 1000 AS distance_km
  FROM listing l
  JOIN listing f ON f.kind = 'found' AND f.status = 'active'
                AND ST_DWithin(l.location::geography, f.location::geography, l.radius_km * 1000)
 WHERE l.listing_id = 1;

-- 12.2. UC-6, FR6-1: экспресс-проверка по номеру чипа
SELECT listing_id, kind, pet_name, event_at
  FROM listing
 WHERE chip_number = '643094100123456' AND status = 'active';

-- 12.3. Резервное копирование (NFR-D-2), выполняется ежедневно планировщиком cron:
--   pg_dump -Fc -d petradar -f /backup/petradar_$(date +%F).dump
--   find /backup -name 'petradar_*.dump' -mtime +30 -delete
