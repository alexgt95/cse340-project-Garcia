-- Appointments can optionally be assigned to a specific stylist.
-- NULL means "any available stylist" (the current default behavior).

ALTER TABLE appointments ADD COLUMN IF NOT EXISTS stylist_id INTEGER REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_appointments_stylist ON appointments (stylist_id) WHERE stylist_id IS NOT NULL;
