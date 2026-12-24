-- Prevent two active appointments at the exact same time for the same client.
-- Only blocks if both are in an active status (not cancelled).
CREATE UNIQUE INDEX IF NOT EXISTS idx_no_double_booking
    ON appointments (client_id, starts_at)
    WHERE status NOT IN ('cancelled');
