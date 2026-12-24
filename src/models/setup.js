import { readFile, readdir } from 'fs/promises';
import db from './db.js';

const sqlDir = new URL('./sql/', import.meta.url);

const runSqlFile = async (fileName) => {
    const sql = await readFile(new URL(fileName, sqlDir), 'utf8');
    await db.query(sql);
};

const setupDatabase = async () => {
    // Ensure the migrations tracking table exists
    await db.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
            name VARCHAR(255) PRIMARY KEY,
            applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);

    // Run each numbered migration that hasn't been applied yet
    const files = (await readdir(new URL('migrations/', sqlDir))).filter(f => f.endsWith('.sql')).sort();
    const { rows: applied } = await db.query('SELECT name FROM schema_migrations');
    const done = new Set(applied.map(r => r.name));

    for (const file of files) {
        if (done.has(file)) continue;
        console.log(`Running migration: ${file}`);
        await runSqlFile(`migrations/${file}`);
        await db.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    }

    // Seed sample data only once (first deploy)
    const result = await db.query('SELECT COUNT(*)::int AS total FROM categories');
    if (result.rows[0].total === 0) {
        await runSqlFile('seed.sql');
        console.log('Database seeded with sample data');
    }

    console.log('Database ready');
};

export { setupDatabase };