-- Bulk synthetic data for exercising indexes, pagination and aggregates
-- (phases 27 and 30 of the roadmap) with a realistic volume of rows.
-- Not part of setup.js: run this by hand, once, against an empty-of-fake-data
-- database. Re-running never duplicates a row (users/reviews use
-- ON CONFLICT DO NOTHING on their unique columns, appointments stop once
-- there are 400+), though a second run can add a few more reviews, since
-- each client/service pair gets a fresh random chance to be included.
BEGIN;

-- 50 throwaway client accounts, reusing the course's shared test password hash
INSERT INTO users (name, email, password_hash, role_id)
SELECT
    'Fake Client ' || n,
    'fakeclient' || n || '@example.com',
    '$2b$10$un71q3NJbabF1Dr3pLh7j.hdzBz/mDONV81zP7tyBo3HVCOfNfucu',
    (SELECT id FROM roles WHERE name = 'client')
FROM generate_series(1, 50) AS n
ON CONFLICT (email) DO NOTHING;

-- Each fake client reviews most services (UNIQUE (service_id, user_id) keeps
-- it to one review per client per service); ~85% chance skips a given pair
-- so ratings/dates don't all land on the exact same combinations.
INSERT INTO reviews (service_id, user_id, rating, comment, created_at)
SELECT
    s.id,
    u.id,
    1 + floor(random() * 5)::int,
    (ARRAY[
        'Great service, very happy with the result.',
        'Loved it, will come back for sure.',
        'Good experience, a bit pricier than expected.',
        'My stylist was amazing and very attentive.',
        'Not quite what I expected, but still decent.',
        'Excellent attention to detail from start to finish.',
        'Will recommend this salon to friends and family.'
    ])[1 + floor(random() * 7)::int],
    NOW() - (random() * INTERVAL '730 days')
FROM users u
CROSS JOIN services s
WHERE u.email LIKE 'fakeclient%@example.com'
AND random() < 0.85
ON CONFLICT (service_id, user_id) DO NOTHING;

-- ~500 appointments spread across the fake clients, every service and hair
-- length, over the last year, weighted toward "completed" like real history.
INSERT INTO appointments (client_id, service_id, hair_length, price, starts_at, status, created_at)
SELECT
    client.id,
    service.id,
    length.hair_length,
    price.price,
    (NOW() - (random() * INTERVAL '365 days'))::timestamp,
    (ARRAY['requested', 'confirmed', 'completed', 'completed', 'completed', 'cancelled'])[1 + floor(random() * 6)::int],
    NOW() - (random() * INTERVAL '365 days')
FROM generate_series(1, 500) AS g
JOIN LATERAL (
    SELECT id FROM users WHERE email LIKE 'fakeclient%@example.com' ORDER BY random() LIMIT 1
) AS client ON TRUE
JOIN LATERAL (
    SELECT id FROM services ORDER BY random() LIMIT 1
) AS service ON TRUE
JOIN LATERAL (
    SELECT (ARRAY['short', 'mid', 'long'])[1 + floor(random() * 3)::int] AS hair_length
) AS length ON TRUE
JOIN LATERAL (
    SELECT price FROM service_prices
    WHERE service_id = service.id AND hair_length = length.hair_length
) AS price ON TRUE
WHERE (SELECT COUNT(*) FROM appointments) < 400;

COMMIT;
