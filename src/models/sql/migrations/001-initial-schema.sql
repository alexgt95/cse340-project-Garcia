-- Initial schema: everything that was in schema.sql at launch.
-- This migration is recorded but not re-run if the tables already exist
-- (every statement uses IF NOT EXISTS / ON CONFLICT DO NOTHING).

CREATE TABLE IF NOT EXISTS categories (
    id   SERIAL PRIMARY KEY,
    name VARCHAR(50) UNIQUE NOT NULL,
    slug VARCHAR(60) UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS services (
    id               SERIAL PRIMARY KEY,
    category_id      INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
    name             VARCHAR(100) NOT NULL,
    slug             VARCHAR(120) UNIQUE NOT NULL,
    description      TEXT NOT NULL,
    duration_minutes SMALLINT NOT NULL CHECK (duration_minutes > 0),
    image_url        VARCHAR(255),
    is_active        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS service_prices (
    service_id  INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    hair_length VARCHAR(10) NOT NULL CHECK (hair_length IN ('short', 'mid', 'long')),
    price       NUMERIC(7, 2) NOT NULL CHECK (price >= 0),
    PRIMARY KEY (service_id, hair_length)
);

CREATE TABLE IF NOT EXISTS contact_messages (
    id         SERIAL PRIMARY KEY,
    name       VARCHAR(100) NOT NULL,
    email      VARCHAR(255) NOT NULL,
    message    TEXT NOT NULL,
    status     VARCHAR(20) NOT NULL DEFAULT 'received'
               CHECK (status IN ('received', 'replied', 'closed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS roles (
    id   SERIAL PRIMARY KEY,
    name VARCHAR(20) UNIQUE NOT NULL
);

INSERT INTO roles (name) VALUES ('admin'), ('stylist'), ('client')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS users (
    id            SERIAL PRIMARY KEY,
    role_id       INTEGER NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
    name          VARCHAR(100) NOT NULL,
    email         VARCHAR(255) UNIQUE NOT NULL,
    password_hash CHAR(60) NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO users (name, email, password_hash, role_id)
SELECT v.name, v.email, '$2b$10$un71q3NJbabF1Dr3pLh7j.hdzBz/mDONV81zP7tyBo3HVCOfNfucu', r.id
FROM (VALUES
    ('Salon Admin',    'admin@example.com',   'admin'),
    ('Sample Stylist', 'stylist@example.com', 'stylist'),
    ('Test Client',    'client@example.com',  'client'),
    ('Second Client',  'client2@example.com', 'client')
) AS v(name, email, role)
JOIN roles r ON r.name = v.role
ON CONFLICT (email) DO NOTHING;

CREATE TABLE IF NOT EXISTS reviews (
    id         SERIAL PRIMARY KEY,
    service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rating     SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment    TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (service_id, user_id)
);

CREATE TABLE IF NOT EXISTS appointments (
    id          SERIAL PRIMARY KEY,
    client_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    service_id  INTEGER NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
    hair_length VARCHAR(10) NOT NULL CHECK (hair_length IN ('short', 'mid', 'long')),
    price       NUMERIC(7, 2) NOT NULL CHECK (price >= 0),
    starts_at   TIMESTAMP NOT NULL,
    notes       TEXT,
    status      VARCHAR(20) NOT NULL DEFAULT 'requested'
                CHECK (status IN ('requested', 'confirmed', 'completed', 'cancelled')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS appointment_history (
    id             SERIAL PRIMARY KEY,
    appointment_id INTEGER NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
    status         VARCHAR(20) NOT NULL,
    changed_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
    note           TEXT,
    changed_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
