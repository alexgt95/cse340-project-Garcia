import db, { transaction } from './db.js';

// Every role an account can have (the same rows as the roles table)
const ROLES = ['admin', 'stylist', 'client'];

// true if an account already uses this email
const emailExists = async (email) => {
    const sql = 'SELECT EXISTS (SELECT 1 FROM users WHERE email = $1) AS taken';
    const result = await db.query(sql, [email]);
    return result.rows[0].taken;
};

// Saves a new account and returns its id. The password arrives already hashed.
// Everyone who registers is a client; the admin can change roles later.
const createUser = async (name, email, passwordHash) => {
    const sql = `
        INSERT INTO users (name, email, password_hash, role_id)
        VALUES ($1, $2, $3, (SELECT id FROM roles WHERE name = 'client'))
        RETURNING id`;
    const result = await db.query(sql, [name, email, passwordHash]);
    return result.rows[0].id;
};

// Finds an account by email for the login. Includes the hash (to compare passwords)
// and the role name. Returns undefined when no account uses that email.
const findUserByEmail = async (email) => {
    const sql = `
        SELECT u.id, u.name, u.email, u.password_hash, r.name AS role
        FROM users u
        JOIN roles r ON r.id = u.role_id
        WHERE u.email = $1`;
    const result = await db.query(sql, [email]);
    return result.rows[0];
};

// Every account with its role name, for the admin dashboard. Never selects the hash.
const getAllUsers = async () => {
    const sql = `
        SELECT u.id, u.name, u.email, r.name AS role, u.created_at
        FROM users u
        JOIN roles r ON r.id = u.role_id
        ORDER BY r.id, u.name`;
    const result = await db.query(sql);
    return result.rows;
};

// One account with its role name, or undefined
const getUserById = async (id) => {
    const sql = `
        SELECT u.id, u.name, r.name AS role
        FROM users u
        JOIN roles r ON r.id = u.role_id
        WHERE u.id = $1`;
    const result = await db.query(sql, [id]);
    return result.rows[0];
};

// Gives the account a new role and logs it out everywhere, both or neither.
// Their session still says the old role (it was copied in at login), so we delete it:
// on their next request they must log in again, and then they get the new role.
const changeUserRole = (id, role) => transaction(async (client) => {
    await client.query(`
        UPDATE users
        SET role_id = (SELECT id FROM roles WHERE name = $2), updated_at = NOW()
        WHERE id = $1`, [id, role]);
    await client.query(`DELETE FROM session WHERE (sess->'user'->>'id')::int = $1`, [id]);
});

export { ROLES, emailExists, createUser, findUserByEmail, getAllUsers, getUserById, changeUserRole };