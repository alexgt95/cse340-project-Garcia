// Safety net: the main paths of the site, run against a throwaway database.
// Run with:  pnpm test
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { db, browser, loginAs } from './helpers.js';
import { transaction } from '../src/models/db.js';
import { changeAppointmentStatus } from '../src/models/appointments.js';

describe('public pages', () => {
    const visit = browser();

    it('home, services and contact answer 200', async () => {
        for (const path of ['/', '/services', '/contact', '/book', '/login', '/register']) {
            assert.equal((await visit(path)).status, 200, path);
        }
    });

    it('a service page shows its name', async () => {
        const page = await visit('/services/womens-haircut');
        assert.equal(page.status, 200);
        assert.match(page.html, /Women&#39;s Haircut/);   // EJS writes ' as &#39; (escaping)
    });

    it('unknown pages and services answer 404', async () => {
        assert.equal((await visit('/no-such-page')).status, 404);
        assert.equal((await visit('/services/no-such-service')).status, 404);
    });
});

describe('accounts and sessions', () => {
    it('a wrong password is refused with one generic message', async () => {
        const page = await browser()('/login', { email: 'client@example.com', password: 'wrong' });
        assert.equal(page.status, 401);
        assert.match(page.html, /Invalid email or password\./);
    });

    it('logging in keeps you logged in on the next pages', async () => {
        const visit = await loginAs('client@example.com');
        const account = await visit('/account');
        assert.equal(account.status, 200);
        assert.match(account.html, /Hello, Test Client/);
        assert.match(account.html, /Welcome back, Test Client!/);   // flash from the login
    });

    it('logging out ends the session', async () => {
        const visit = await loginAs('client@example.com');
        await visit('/logout');
        const account = await visit('/account');
        assert.equal(account.status, 302);
        assert.equal(account.location, '/login');
    });

    it('a new account can register and then log in', async () => {
        const visit = browser();
        const res = await visit('/register', {
            name: 'New Person', email: 'new@example.com',
            password: 'S3cure!pass', passwordConfirm: 'S3cure!pass'
        });
        assert.equal(res.location, '/login');
        const login = await visit('/login', { email: 'new@example.com', password: 'S3cure!pass' });
        assert.equal(login.location, '/account');
    });
});

describe('who can see what', () => {
    it('visitors are sent to log in', async () => {
        const res = await browser()('/appointments');
        assert.equal(res.status, 302);
        assert.equal(res.location, '/login');
    });

    it('a client gets 403 on the admin dashboard', async () => {
        const visit = await loginAs('client@example.com');
        assert.equal((await visit('/admin')).status, 403);
    });

    it('the admin sees the dashboard', async () => {
        const visit = await loginAs('admin@example.com');
        const page = await visit('/admin');
        assert.equal(page.status, 200);
        assert.match(page.html, /Admin Dashboard/);
    });
});

describe('contact form', () => {
    it('refuses an invalid message with 400', async () => {
        const page = await browser()('/contact', { name: '', email: 'nope', message: 'short' });
        assert.equal(page.status, 400);
    });

    it('saves a valid message and the admin can read it', async () => {
        const res = await browser()('/contact', {
            name: 'Ana Test', email: 'ana@example.com', message: 'Do you have openings on Saturday?'
        });
        assert.equal(res.location, '/contact');   // Post/Redirect/Get

        const admin = await loginAs('admin@example.com');
        assert.match((await admin('/admin/messages')).html, /Do you have openings on Saturday\?/);
    });
});

describe('appointment workflow', () => {
    // The next open day (Monday to Saturday) at least 2 days from now
    const day = new Date(Date.now() + 2 * 864e5);
    if (day.getDay() === 0) day.setDate(day.getDate() + 1);
    const date = day.toLocaleDateString('en-CA');

    let url;   // address of the appointment the first test books

    it('a client books: appointment + first history row', async () => {
        const { rows: [service] } = await db.query("SELECT id FROM services WHERE slug = 'womens-haircut'");
        const client = await loginAs('client@example.com');

        const res = await client('/book', {
            service_id: service.id, hair_length: 'mid', date, time: '10:30', notes: 'quiet room please'
        });
        assert.match(res.location, /^\/appointments\/\d+$/);
        url = res.location;

        const page = await client(url);
        assert.match(page.html, /status status-requested/);
        assert.match(page.html, /by Test Client \(client\)/);
    });

    it('another client can not see it', async () => {
        const other = await loginAs('client2@example.com');
        assert.equal((await other(url)).status, 403);
    });

    it('the stylist confirms it, and the history grows', async () => {
        const stylist = await loginAs('stylist@example.com');
        const res = await stylist(`${url}/status`, { status: 'confirmed', note: 'See you then!' });
        assert.equal(res.location, url);

        const page = await stylist(url);
        assert.match(page.html, /The appointment is now confirmed\./);
        assert.match(page.html, /by Sample Stylist \(stylist\)/);
    });

    it('it can not be confirmed twice', async () => {
        const stylist = await loginAs('stylist@example.com');
        await stylist(`${url}/status`, { status: 'confirmed' });
        assert.match((await stylist(url)).html, /can&#39;t be marked confirmed/);

        const id = url.split('/').pop();
        const { rows } = await db.query('SELECT status FROM appointment_history WHERE appointment_id = $1', [id]);
        assert.deepEqual(rows.map((row) => row.status), ['requested', 'confirmed']);
    });

    it('a stale change (two stylists at once) saves nothing', async () => {
        // The second stylist still has the page from before: it says "requested".
        // The model must refuse, because the appointment is already "confirmed".
        const id = url.split('/').pop();
        const changed = await changeAppointmentStatus(id, 'requested', 'cancelled', null, 'too late');
        assert.equal(changed, false);

        const { rows: [appointment] } = await db.query('SELECT status FROM appointments WHERE id = $1', [id]);
        assert.equal(appointment.status, 'confirmed');
    });
});

describe('transaction()', () => {
    it('saves everything when the work succeeds', async () => {
        await transaction(async (client) => {
            await client.query("INSERT INTO categories (name, slug) VALUES ('Tx Ok', 'tx-ok')");
        });
        const { rowCount } = await db.query("SELECT 1 FROM categories WHERE slug = 'tx-ok'");
        assert.equal(rowCount, 1);
    });

    it('saves nothing when the work fails halfway (ROLLBACK)', async () => {
        await assert.rejects(transaction(async (client) => {
            await client.query("INSERT INTO categories (name, slug) VALUES ('Tx Fail', 'tx-fail')");
            throw new Error('something broke after the first INSERT');
        }), /something broke/);

        const { rowCount } = await db.query("SELECT 1 FROM categories WHERE slug = 'tx-fail'");
        assert.equal(rowCount, 0);
    });

    // timeout: if this hangs for 5 s, it fails instead of freezing the whole run
    it('gives the connection back to the pool either way', { timeout: 5000 }, async () => {
        // The pool lends out at most 10 connections. If transaction() kept one per call,
        // these 30 calls would run out after 10 and wait forever.
        for (let i = 0; i < 15; i++) {
            await transaction((client) => client.query('SELECT 1'));
            await transaction(async () => { throw new Error('fail'); }).catch(() => {});
        }
        assert.equal(db.idleCount, db.totalCount);   // every connection is back, resting in the pool
    });
});
