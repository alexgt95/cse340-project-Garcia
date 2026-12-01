import db from './db.js';

// The message workflow: where each status can go next.
// received → replied → closed, or straight to closed (spam, no reply needed).
const NEXT_MESSAGE_STATUSES = {
    received: ['replied', 'closed'],
    replied: ['closed'],
    closed: []
};

// Saves a message from the contact form and returns its new id
const createContactMessage = async (name, email, message) => {
    const sql = `
        INSERT INTO contact_messages (name, email, message)
        VALUES ($1, $2, $3)
        RETURNING id`;
    const result = await db.query(sql, [name, email, message]);
    return result.rows[0].id;
};

// Newest first. With a status, only messages in that status; with null, all of them.
const getContactMessages = async (status = null) => {
    const sql = `
        SELECT id, name, email, message, status, created_at
        FROM contact_messages
        WHERE ($1::text IS NULL OR status = $1)
        ORDER BY created_at DESC`;
    const result = await db.query(sql, [status]);
    return result.rows;
};

const getContactMessageById = async (id) => {
    const sql = 'SELECT id, name, email, message, status FROM contact_messages WHERE id = $1';
    const result = await db.query(sql, [id]);
    return result.rows[0];
};

// Moves a message to its next status, but only if nobody changed it since we read it.
// Returns false when someone else got there first.
const changeContactMessageStatus = async (id, fromStatus, toStatus) => {
    const sql = 'UPDATE contact_messages SET status = $3 WHERE id = $1 AND status = $2';
    const result = await db.query(sql, [id, fromStatus, toStatus]);
    return result.rowCount === 1;
};

// { received: 3, replied: 1 } — statuses with no messages are missing (show them as 0)
const countContactMessagesByStatus = async () => {
    const sql = 'SELECT status, COUNT(*)::int AS total FROM contact_messages GROUP BY status';
    const result = await db.query(sql);
    return Object.fromEntries(result.rows.map((row) => [row.status, row.total]));
};

export {
    NEXT_MESSAGE_STATUSES,
    createContactMessage, getContactMessages, getContactMessageById,
    changeContactMessageStatus, countContactMessagesByStatus
};