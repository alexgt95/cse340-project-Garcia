import { after } from 'node:test';
import assert from 'node:assert/strict';
import db from '../src/models/db.js';
import { setupDatabase } from '../src/models/setup.js';

// The tests ERASE the whole database before they run. This guard makes sure
// that never happens to the school database (or any database on another machine).
const host = URL.canParse(process.env.DB_URL) ? new URL(process.env.DB_URL).hostname : 'no DB_URL';
if (host !== 'localhost' && host !== '127.0.0.1') {
    throw new Error(`The tests erase the database. Refusing to run them on "${host}".`);
}

// 1. Empty database: drop every table, then let setupDatabase rebuild and seed it,
//    exactly like the first start on Render. Every run begins from the same data.
await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
await setupDatabase();

// 2. Start the app on a free port (0 = "any free port", so it never clashes with pnpm dev).
//    app.js is imported only now, after the reset, because the session store
//    creates its "session" table as soon as the app is loaded.
const { default: app } = await import('../app.js');
const server = app.listen(0);
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

// 3. When every test in the file is done: stop the server and close the pool.
//    db.end() waits for every borrowed connection to come back; if a bug keeps one,
//    the 5 s timeout stops the wait (and --test-force-exit in package.json ends the run).
after(async () => {
    server.close();
    await db.end();
}, { timeout: 5000 });

// The password of every seeded test account
const PASSWORD = 'P@$$w0rd!';

// A tiny browser. It keeps its own session cookie, like a real browser tab,
// and it does NOT follow redirects, so a test can check the 302 and where it points.
//   const visit = browser();
//   await visit('/login', { email, password })   ← with a form: POST
//   await visit('/account')                       ← without: GET
const browser = () => {
    let cookie = '';
    let csrf = '';
    return async (path, form) => {
        // If POSTing without a CSRF token, GET the page that holds the form first
        if (form && !csrf) {
            // Try the POST path first; if 404, try the parent path (e.g. /appointments/1)
            for (const tryPath of [path, path.replace(/\/[^/]+$/, '')]) {
                const pre = await fetch(base + tryPath, { headers: { cookie }, redirect: 'manual' });
                const sc = pre.headers.getSetCookie()[0];
                if (sc) cookie = sc.split(';')[0];
                const html = await pre.text();
                const m = html.match(/name="_csrf" value="([^"]+)"/);
                if (m) { csrf = m[1]; break; }
            }
        }
        const body = form ? new URLSearchParams({ _csrf: csrf, ...form }) : undefined;
        csrf = '';
        const res = await fetch(base + path, {
            method: form ? 'POST' : 'GET',
            headers: { cookie, ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
            body,
            redirect: 'manual'
        });
        const setCookie = res.headers.getSetCookie()[0];
        if (setCookie) cookie = setCookie.split(';')[0];
        const text = await res.text();
        const tokenMatch = text.match(/name="_csrf" value="([^"]+)"/);
        if (tokenMatch) csrf = tokenMatch[1];
        return {
            status: res.status,
            location: res.headers.get('location'),
            html: text.replace(/\s+/g, ' ')
        };
    };
};

// A browser already logged in as one of the seeded accounts
const loginAs = async (email) => {
    const visit = browser();
    const res = await visit('/login', { email, password: PASSWORD });
    assert.equal(res.location, '/account', `login failed for ${email}`);
    return visit;
};

export { db, browser, loginAs, PASSWORD };
