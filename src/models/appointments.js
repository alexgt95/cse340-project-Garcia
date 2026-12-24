import db, { transaction } from './db.js';

// The workflow: the statuses each status can move to next
const NEXT_STATUSES = {
    requested: ['confirmed', 'cancelled'],
    confirmed: ['completed', 'cancelled'],
    completed: [],
    cancelled: []
};

// Start times the salon offers: 09:00, 09:30 … 17:30
const TIME_SLOTS = Array.from({ length: 18 }, (_, i) =>
    `${String(9 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 === 0 ? '00' : '30'}`);

// Shared start of every appointment query. Our own fixed text, so ${} is safe here.
const APPOINTMENT_SELECT = `
    SELECT a.id, a.client_id, a.stylist_id, a.hair_length, a.price, a.starts_at, a.notes, a.status,
           s.name AS service_name, u.name AS client_name, u.email AS client_email,
           st.name AS stylist_name
    FROM appointments a
    JOIN services s ON s.id = a.service_id
    JOIN users u ON u.id = a.client_id
    LEFT JOIN users st ON st.id = a.stylist_id`;

// One client's appointments, newest first
const getAppointmentsForClient = async (clientId) => {
    const sql = `${APPOINTMENT_SELECT}
        WHERE a.client_id = $1
        ORDER BY a.starts_at DESC`;
    const result = await db.query(sql, [clientId]);
    return result.rows;
};

// Every appointment (optionally one status), soonest first, for stylists and admins
const getAllAppointments = async (status) => {
    const sql = `${APPOINTMENT_SELECT}
        WHERE ($1::text IS NULL OR a.status = $1)
        ORDER BY a.starts_at`;
    const result = await db.query(sql, [status ?? null]);
    return result.rows;
};

// One appointment, or undefined
const getAppointmentById = async (id) => {
    const result = await db.query(`${APPOINTMENT_SELECT} WHERE a.id = $1`, [id]);
    return result.rows[0];
};

// Status changes of one appointment, oldest first, with who made them
const getAppointmentHistory = async (appointmentId) => {
    const sql = `
        SELECT h.status, h.note, h.changed_at, u.name AS changed_by_name, r.name AS changed_by_role
        FROM appointment_history h
        LEFT JOIN users u ON u.id = h.changed_by
        LEFT JOIN roles r ON r.id = u.role_id
        WHERE h.appointment_id = $1
        ORDER BY h.changed_at, h.id`;
    const result = await db.query(sql, [appointmentId]);
    return result.rows;
};

// A new request plus its first history row, all or nothing.
// INSERT … SELECT copies today's price from service_prices in the same step.
const createAppointment = (clientId, data) => transaction(async (client) => {
    const result = await client.query(`
        INSERT INTO appointments (client_id, service_id, hair_length, price, starts_at, notes)
        SELECT $1, p.service_id, p.hair_length, p.price, $4, $5
        FROM service_prices p
        WHERE p.service_id = $2 AND p.hair_length = $3
        RETURNING id`,
        [clientId, data.service_id, data.hair_length, `${data.date} ${data.time}`, data.notes || null]);
    const appointmentId = result.rows[0].id;

    await client.query(`
        INSERT INTO appointment_history (appointment_id, status, changed_by)
        VALUES ($1, 'requested', $2)`,
        [appointmentId, clientId]);
    return appointmentId;
});

// Moves an appointment from one status to another and logs it, all or nothing.
// "AND status = $2" makes it fail safely if someone else changed it a moment ago:
// it returns false and nothing is saved.
const changeAppointmentStatus = (id, from, to, userId, note) => transaction(async (client) => {
    const result = await client.query(`
        UPDATE appointments
        SET status = $3, updated_at = NOW()
        WHERE id = $1 AND status = $2`,
        [id, from, to]);
    if (result.rowCount === 0) return false;

    await client.query(`
        INSERT INTO appointment_history (appointment_id, status, changed_by, note)
        VALUES ($1, $2, $3, $4)`,
        [id, to, userId, note || null]);
    return true;
});

// { requested: 2, confirmed: 5 } — statuses with no appointments are missing (show them as 0)
const countAppointmentsByStatus = async () => {
    const sql = 'SELECT status, COUNT(*)::int AS total FROM appointments GROUP BY status';
    const result = await db.query(sql);
    return Object.fromEntries(result.rows.map((row) => [row.status, row.total]));
};

export {
    NEXT_STATUSES, TIME_SLOTS, countAppointmentsByStatus,
    getAppointmentsForClient, getAllAppointments, getAppointmentById, getAppointmentHistory,
    createAppointment, changeAppointmentStatus
};