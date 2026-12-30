# LendLoop

Borrow what you need. Lend what you don't.

LendLoop is a neighborhood tool-lending board. Neighbors list tools, request loans, approve or decline those requests, and get automated notifications and overdue reminders through n8n.

This repository is the take-home submission for the Full-Stack Developer role at Fluence International.

## Stack

- **Next.js App Router** for the public board and signed-in dashboard
- **Clerk** for authentication
- **Convex** for data, backend rules, HTTP endpoints, and outbound webhooks
- **n8n** for request notifications and daily overdue reminders
- **TypeScript** throughout

## What the app does

Public visitors can see available tools by **name and category only**. Owner names, descriptions, and contact details stay behind sign-in.

Signed-in neighbors can:

- list a tool with name, category, condition, and a short description
- request to borrow a tool for a date range
- approve or decline requests on their own tools
- mark a loan as returned
- browse every listing with availability, filtered by category
- use **My listings**, **My requests**, and **Incoming requests**

Admins can remove any listing, view every loan, and mark a neighbor as a **Trusted Lender**.

The first signed-in user becomes an admin so a reviewer can exercise those screens immediately. Set `BOOTSTRAP_ADMIN_EMAIL` on the Convex deployment if you want a specific account to keep admin rights.

## Architecture

```text
Browser ── Clerk session ──► Next.js
   │                            │
   │                            ▼
   └──────── Convex queries/mutations (RBAC enforced here)
                    │
                    │ signed webhook (HMAC)
                    ▼
                   n8n  ── mock notification / reminder
                    │
                    │ signed write-back (HMAC + idempotency key)
                    ▼
              Convex HTTP actions
```

Convex owns the lending rules. The UI hides actions a neighbor should not take, but every mutation and query re-checks identity and role on the server.

When a borrow request is created, cancelled, approved, or declined, Convex schedules an internal action. That action sends a **minimized** payload to n8n. n8n verifies the signature, logs a mock notification, and returns 200.

A daily n8n schedule fetches overdue loans from a Convex HTTP endpoint, logs a reminder for each borrower, and writes the reminder status back. Convex stores that activity so the loan card can say things like “Reminder sent 2 days ago”.

## Local setup

### 1. Install dependencies

```bash
npm install
cp .env.example .env.local
```

### 2. Clerk

1. Create a Clerk application.
2. Enable the Convex integration, or create a JWT template named `convex` with audience `convex`.
3. Copy the Frontend API URL.
4. Put the publishable key and secret key in `.env.local`.

### 3. Convex

```bash
npx convex dev
```

This writes `NEXT_PUBLIC_CONVEX_URL` to `.env.local` and creates `convex/_generated`.

Then set Convex environment variables (dashboard or CLI):

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://your-app.clerk.accounts.dev
npx convex env set LENDLOOP_WEBHOOK_SECRET "$(openssl rand -hex 32)"
npx convex env set N8N_REQUEST_WEBHOOK_URL "http://localhost:5678/webhook/lendloop-request"
# optional
npx convex env set BOOTSTRAP_ADMIN_EMAIL "you@example.com"
```

Use the same `LENDLOOP_WEBHOOK_SECRET` in n8n.

### 4. Next.js

In a second terminal:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Sign in, then use **Load sample neighborhood** to seed Lucía, Martín, Sofía, and a few tools.

### 5. n8n with Docker

```bash
cp .env.n8n.example .env.n8n
# edit the secrets and CONVEX_SITE_URL
docker compose --env-file .env.n8n up
```

Open [http://localhost:5678](http://localhost:5678), import the three files in `n8n/workflows/`, attach **LendLoop Error Handler** as the error workflow on the other two, then activate them.

`CONVEX_SITE_URL` is the HTTP Actions origin (`.convex.site`), not the `.convex.cloud` client URL. If Convex is running on your machine and n8n is in Docker, use `http://host.docker.internal:3211` for a local Convex backend, or your cloud `.convex.site` URL.

n8n Cloud works too: import the same JSON, set the two environment variables on the n8n instance, and point Convex at the Cloud webhook URL.

## Environment variables

| Name | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Next.js | Clerk browser key |
| `CLERK_SECRET_KEY` | Next.js | Clerk server key |
| `NEXT_PUBLIC_CONVEX_URL` | Next.js | Convex client URL |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex | Validates Clerk JWTs |
| `LENDLOOP_WEBHOOK_SECRET` | Convex and n8n | Shared HMAC secret |
| `N8N_REQUEST_WEBHOOK_URL` | Convex | Request-notification webhook |
| `BOOTSTRAP_ADMIN_EMAIL` | Convex | Optional admin bootstrap |
| `N8N_ENCRYPTION_KEY` | n8n Docker | Encrypts n8n credentials |
| `CONVEX_SITE_URL` | n8n | Convex HTTP Actions origin |

Never commit `.env.local`, `.env.n8n`, or real secrets. The workflow JSON files contain no secret values.

## Security and privacy

### Signed webhooks in both directions

Every Convex → n8n and n8n → Convex call is signed with HMAC-SHA256 over `timestamp + "." + rawBody`. Receivers check:

- the signature with a constant-time comparison
- a timestamp skew of at most five minutes

Unsigned or stale requests get `401`. The shared secret lives only in environment variables.

### RBAC in the backend

Roles are stored on the Convex `users` table and enforced in queries and mutations:

- a neighbor can edit or delete only their own listings
- a neighbor can approve or decline only requests for their own tools
- a neighbor can cancel only their own pending requests
- a neighbor can see only loans and requests they are part of
- an admin can remove any listing, view every loan, and mark a trusted lender

Hiding a button in the dashboard is convenience. The Convex function is the authority.

### Data minimization

- The public board returns tool name and category only.
- Signed-in cards show a neighbor’s display name, not their email.
- n8n receives only the fields needed to notify someone: event type, tool name, dates, status, recipient display name, and email when present.
- Seed neighbors use `@example.invalid` addresses so sample data cannot mail a real person.

### Idempotency

- Request notifications use a stable event id derived from request id, event type, status, and update time.
- Overdue reminders use `reminder:{loanId}:{YYYY-MM-DD}`.
- Convex stores those keys on `automationEvents`. A retry returns the existing record and does not increment `reminderCount` again.

### Secrets handling

- `.env.example` and `.env.n8n.example` are templates only.
- Workflow exports read `$env.LENDLOOP_WEBHOOK_SECRET` and `$env.CONVEX_SITE_URL`.
- Docker Compose injects those values at runtime.

### Failure handling

- Convex retries the n8n webhook three times with backoff, then records `webhook_failed`.
- n8n HTTP and notification nodes retry on failure.
- Both automation workflows should use **LendLoop Error Handler**, which logs a structured error so failed runs stay visible in n8n Executions.
- A lending action still succeeds if n8n is down. The missed notification is recorded instead of failing silently.

## Tests and checks

```bash
npm test
npm run typecheck
npm run build
```

`npm test` covers the authorization helpers, HMAC signing/verification, and date-range rules.

For a production Next.js build without real Clerk or Convex projects, placeholder values are enough:

```bash
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_placeholder \
CLERK_SECRET_KEY=sk_test_placeholder \
NEXT_PUBLIC_CONVEX_URL=https://placeholder.convex.cloud \
npm run build
```

## Production notes

To run LendLoop for a real neighborhood I would:

- use a production Clerk instance and a production Convex deployment, with separate webhook secrets
- put n8n behind HTTPS, turn off env access in Code nodes, and store the HMAC secret in an n8n credential
- replace mock notifications with email or a neighborhood Slack/Discord channel, still sending the minimum fields
- add rate limits on request creation and on the public HTTP endpoints
- keep an audit log for admin removals and trusted-lender changes
- set a retention period for notification emails and automation events
- monitor n8n error executions and Convex `webhook_failed` events
- stop auto-promoting the first user to admin and assign roles explicitly

## Project layout

```text
app/                  Next.js routes
components/           Public board, dashboard, Clerk/Convex providers
convex/               Schema, RBAC queries/mutations, HTTP actions, seed
convex/lib/           Authz helpers, HMAC, date rules
n8n/workflows/        Exported workflows, no secrets
tests/                Authorization, HMAC, and date tests
docker-compose.yml    Local n8n
```
