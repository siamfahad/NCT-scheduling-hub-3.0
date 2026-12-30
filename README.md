# NCT Scheduling Hub 3.0

Independent portfolio project for academic operations; not an official college service.

A Next.js React application backed by PostgreSQL (Neon). The public demo creates a private, password-free workspace with fictional records and a 24-hour expiry. Production access uses server-side sessions and role-based authorization; no production records appear in the demo.

## Features
- Master schedule and instructor/classroom management, spreadsheet imports and exports
- Calendar, room booking and approval, announcements, staff scheduling
- Academic file upload/download with workspace quotas, inventory, production account administration
- Server-side password hashing (scrypt), HTTP-only session cookies, scoped SQL queries, rate limits

## Run locally
1. Install Node 22 and run `npm ci`.
2. Create a PostgreSQL database and apply `db/schema.sql`.
3. Set `DATABASE_URL` in `.env.local`; never commit credentials.
4. Run `npm run dev`. The public demo works after the schema is applied. Production administrators are provisioned separately; no default password is shipped.

## Deployment and limits
Vercel runs the Next.js server and Neon stores data. Legacy MySQL/Express backend under backend-api is not used by the hosted app. No actual university records were imported. Demo data is disposable; don't enter personal information. Uploads are limited to 1 MB per file, with additional workspace quotas. Email delivery and automatic reminders require a separately configured mail service and are not enabled. Free-tier resource limits and cold starts apply; this is not a production SLA.
