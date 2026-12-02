# Jhovanna's Hair Salon

A server-rendered website for a hair salon in Ashburn, VA. Visitors browse services and prices, clients book appointments and write reviews, stylists run the appointment workflow, and the owner manages the whole site from an admin dashboard.

**Live site:** https://cse340-project-garcia.onrender.com
(Free Render instance: the first visit after 15 idle minutes takes about a minute while the server wakes up.)

CSE 340 final project. The front end started as a WDD 231 group project with Jorge Gonzales; the back end was built for this course.

## Features by role

| Role | What they can do |
|---|---|
| **Visitor** (not logged in) | Browse services by category, see prices and reviews, send a contact message, register |
| **Client** | Everything a visitor can do, plus book appointments, see their own appointments, cancel their own `requested` or `confirmed` appointments, write and delete their own reviews |
| **Stylist** | See every appointment and move it through the workflow (confirm, complete, cancel) |
| **Admin** (owner) | Everything a stylist can do, plus the dashboard (counters by status), manage services and categories, reply to and close contact messages, change user roles, delete any review |

## Workflows

**Appointments** keep a full history. Every status change adds a row to `appointment_history` with who made it, when, and an optional note.

```
requested ──► confirmed ──► completed
    │             │
    └──► cancelled ◄┘
```

**Contact messages:** `received ──► replied ──► closed` (a received message can also be closed directly).

Status changes are checked against the allowed transitions on the server, and the update only succeeds if the status has not changed since the page loaded, so two staff members can't overwrite each other.

## Database

![Entity relationship diagram](docs/erd.png)

| Table | Purpose |
|---|---|
| `roles` | `admin`, `stylist`, `client` |
| `users` | Accounts; passwords stored as bcrypt hashes |
| `categories` | Service groups (used for the filter on the services page) |
| `services` | Service catalog with slug, description, duration and image |
| `service_prices` | One price per service and hair length (short / mid / long) |
| `reviews` | One review per client per service, rating 1–5 |
| `appointments` | Bookings; price is copied at booking time so later price changes don't affect it |
| `appointment_history` | Append-only log of every appointment status change |
| `contact_messages` | Messages from the contact form with their status |
| `session` | Login sessions (created automatically by `connect-pg-simple`) |

The schema lives in [`src/models/sql/schema.sql`](src/models/sql/schema.sql). On every start the server creates any missing tables, and it loads [`seed.sql`](src/models/sql/seed.sql) only when the database is empty.

## Test accounts

All test accounts share the password submitted with the assignment.

| Role | Email |
|---|---|
| Admin | `admin@example.com` |
| Stylist | `stylist@example.com` |
| Client | `client@example.com` |
| Client (second, for ownership tests) | `client2@example.com` |

## Tech stack

- Node.js 24, Express 5, ES modules
- EJS templates with shared partials (every page is rendered on the server)
- PostgreSQL with `pg`
- `express-session` + `connect-pg-simple` for sessions, `bcrypt` for passwords
- `express-validator` for server-side form validation
- Deployed on Render

## Run locally

1. Install dependencies: `pnpm install`
2. Create a `.env` file in the project root:
   ```
   NODE_ENV=development
   PORT=3000
   DB_URL=postgresql://USER:PASSWORD@HOST:5432/DATABASE?sslmode=require
   SESSION_SECRET=any-long-random-string
   ```
3. Start the dev server: `pnpm dev`, then open http://localhost:3000

## Tests

The `tests/` folder has end-to-end scripts that log in as the test accounts, use the site with `curl`, and clean up the rows they create:

```bash
bash tests/reviews.sh
bash tests/admin-crud.sh
bash tests/appointments.sh
bash tests/dashboard.sh

# against the live site
BASE=https://cse340-project-garcia.onrender.com bash tests/appointments.sh
```

They need the `.env` file (some checks read the database directly).

## Project structure

```
server.js              app setup: sessions, static files, routes, errors
src/controllers/       route handlers; routes.js maps every URL
src/models/            database queries; sql/ holds schema and seed
src/middleware/        auth guards, validation rules, error pages, locals
src/views/             EJS pages, partials and admin views
public/                CSS, images and the small menu/modal script
tests/                 end-to-end test scripts
```

## Known limitations

- Appointment times are not checked for overlap; the stylist confirms or cancels conflicting requests.
- Contact replies are sent from the admin's own email client (`mailto:` link); the site only tracks the status.
