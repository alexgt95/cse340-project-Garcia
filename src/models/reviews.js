import db from './db.js';

const PAGE_SIZE = 10;

// Reviews of one service, newest first, with keyset pagination.
// cursor is the id of the last review on the previous page (or null for page 1).
const getReviewsForService = async (serviceId, cursor) => {
    const sql = `
        SELECT r.id, r.user_id, r.rating, r.comment, r.created_at, u.name AS author
        FROM reviews r
        JOIN users u ON u.id = r.user_id
        WHERE r.service_id = $1
          AND ($2::int IS NULL OR r.id < $2)
        ORDER BY r.id DESC
        LIMIT $3`;
    const result = await db.query(sql, [serviceId, cursor ?? null, PAGE_SIZE + 1]);
    const hasMore = result.rows.length > PAGE_SIZE;
    const rows = hasMore ? result.rows.slice(0, PAGE_SIZE) : result.rows;
    return { rows, hasMore, nextCursor: hasMore ? rows[rows.length - 1].id : null };
};

// Average rating for a service, computed in SQL (not in JS)
const getAverageRating = async (serviceId) => {
    const { rows } = await db.query(
        'SELECT AVG(rating)::numeric(3,2) AS avg, COUNT(*)::int AS total FROM reviews WHERE service_id = $1',
        [serviceId]
    );
    return { average: rows[0].avg ? Number(rows[0].avg) : null, total: rows[0].total };
};

// Everything one client has reviewed, for their account page
const getReviewsByUser = async (userId) => {
    const sql = `
        SELECT r.id, r.rating, r.comment, r.created_at,
               s.name AS service_name, s.slug AS service_slug, s.is_active AS service_active
        FROM reviews r
        JOIN services s ON s.id = r.service_id
        WHERE r.user_id = $1
        ORDER BY r.created_at DESC`;
    const result = await db.query(sql, [userId]);
    return result.rows;
};

// One review with who wrote it and where it lives, or undefined
const getReviewById = async (id) => {
    const sql = `
        SELECT r.id, r.user_id, s.slug AS service_slug
        FROM reviews r
        JOIN services s ON s.id = r.service_id
        WHERE r.id = $1`;
    const result = await db.query(sql, [id]);
    return result.rows[0];
};

// One review per client per service: posting again replaces the old one
const saveReview = (serviceId, userId, rating, comment) => db.query(`
    INSERT INTO reviews (service_id, user_id, rating, comment)
    VALUES ($1, $2, $3, $4)
    ON CONFLICT (service_id, user_id)
    DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment, updated_at = NOW()`,
    [serviceId, userId, rating, comment]);

const deleteReview = (id) => db.query('DELETE FROM reviews WHERE id = $1', [id]);

export { getReviewsForService, getAverageRating, getReviewsByUser, getReviewById, saveReview, deleteReview };