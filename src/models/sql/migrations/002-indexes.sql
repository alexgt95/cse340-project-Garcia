-- Indexes for the most common query patterns.
-- Every CREATE INDEX IF NOT EXISTS is safe to re-run.

-- Reviews: paginated by service, sorted by newest first
CREATE INDEX IF NOT EXISTS idx_reviews_service_created
    ON reviews (service_id, created_at DESC);

-- Reviews: average rating per service (covers the AVG query without touching the table)
CREATE INDEX IF NOT EXISTS idx_reviews_service_rating
    ON reviews (service_id, rating);

-- Appointments: filtered by client on the "my appointments" page
CREATE INDEX IF NOT EXISTS idx_appointments_client
    ON appointments (client_id, created_at DESC);

-- Appointments: filtered by status on the admin dashboard
CREATE INDEX IF NOT EXISTS idx_appointments_status
    ON appointments (status);

-- Appointment history: joined when viewing a single appointment
CREATE INDEX IF NOT EXISTS idx_history_appointment
    ON appointment_history (appointment_id, changed_at);

-- Users: looked up by email on every login
-- (email already has a UNIQUE constraint which creates an implicit index,
--  but naming it explicitly documents the intent)

-- Services: looked up by slug on every service detail page
-- (slug already has a UNIQUE constraint = implicit index)

-- Contact messages: filtered by status in the admin panel
CREATE INDEX IF NOT EXISTS idx_contact_status
    ON contact_messages (status, created_at DESC);
