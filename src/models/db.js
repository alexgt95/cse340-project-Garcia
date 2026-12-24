import { Pool } from 'pg';

const pool = new Pool({
    connectionString: process.env.DB_URL,
    // Neon free tier sleeps after 5 min of inactivity; first query after wake-up
    // can take 2–4 s while the compute spins up. 10 s covers that comfortably.
    connectionTimeoutMillis: 10_000,
    statement_timeout: 30_000,
});

// A Pool emits 'error' when an idle connection is dropped by the server (Neon
// scale-to-zero, network blip). Without this listener the process crashes.
pool.on('error', (err) => {
    console.error('Unexpected idle-client error', err.message);
});

const transaction = async (work) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release(true);
    }
};

export default pool;
export { transaction };