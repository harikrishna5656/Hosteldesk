# HostelDesk (HostelPMS) — Complete System Design & Architecture

> **Purpose of this Document**  
> A complete, end-to-end overview of **HostelDesk (HostelPMS)**—written so both non-technical stakeholders and AI assistants / engineers can immediately understand the entire codebase, database schema, REST APIs, frontend routes, business logic, and deployment setup.

---

## 1. Executive Overview & Product Goal

**HostelDesk** is a multi-tenant, multi-branch **Hostel / Paying Guest (PG) Property Management System**. A single hostel owner can register multiple hostel branches (Boys, Girls, Co-ed), bulk-configure rooms across floors (`1-Sharing` to `6+ Sharing`), check in residents with ID & payment tracking, automatically email welcome passes and monthly rent reminders, calculate notice-period advance refunds at checkout, and track branch-wise or portfolio-wide revenue and operating expenses.

---

## 2. High-Level Architecture

```
+-----------------------------------------------------------------------+
| 1. FRONTEND (React 19 + TanStack Start / Router + Vite 7 + Tailwind)  |
| Deployed on: Vercel (https://hosteldesk-ten.vercel.app)               |
| • Midnight Black (#0B0B0B) & Highlighter Yellow (#EEFF2E) theme       |
| • Client + SSR (Nitro node-server / vercel preset), lazy chunks       |
+-----------------------------------------------------------------------+
                                  │ HTTPS + JWT Bearer Auth
                                  ▼
+-----------------------------------------------------------------------+
| 2. BACKEND (Node.js + Express 4 + TypeScript)                         |
| Deployed on: Render (https://hosteldesk-x1f4.onrender.com)            |
| • JWT verification, multi-tenant hostel ownership scoping             |
| • Atomic bulk rooms, check-in email + rollback, Nodemailer Gmail SMTP |
| • Health check & 5-minute keep-alive telemetry                        |
+-----------------------------------------------------------------------+
                                  │ Supabase JS (Service Role)
                                  ▼
+-----------------------------------------------------------------------+
| 3. DATABASE (Supabase PostgreSQL)                                   |
| • 8 relational tables with foreign keys, constraints, and triggers    |
| • Strict owner_id isolation enforced at the API & helper layer        |
+-----------------------------------------------------------------------+
```

### Tech Stack Summary
| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, TanStack Start + TanStack Router (file-based routes), TanStack React Query, Vite 7, Nitro, Tailwind CSS v4, Recharts, Lucide React, Sonner |
| **Backend** | Node.js, Express 4, TypeScript (`tsx` in dev, `tsc` build), JSON Web Tokens (`jsonwebtoken`), Nodemailer (Gmail SMTP), CORS, `dotenv/config` |
| **Database** | PostgreSQL on Supabase (`@supabase/supabase-js`, SQL migrations in `backend/src/db/migrations/`) |
| **Automation & Infra** | GitHub Actions 5-min Keep-Alive Cron (`.github/workflows/keep-alive.yml`), Docker / Docker Compose (`docker-compose.yml`, `docker-compose.prod.yml`), Caddy (`Caddyfile`), Jenkins (`jenkinsfile`) |

---

## 3. Repository Structure

```text
HostelPMS/
├── .github/workflows/
│   └── keep-alive.yml                 # External 5-min curl ping to keep Render & DB warm
├── backend/
│   ├── src/
│   │   ├── index.ts                   # Express app entry, CORS, request logger, route mounts, keep-alive start
│   │   ├── config/jwt.ts              # JWT_SECRET & JWT_EXPIRES_IN (loads dotenv/config first)
│   │   ├── db/
│   │   │   ├── supabase.ts            # Supabase service-role client
│   │   │   ├── prisma.ts              # Prisma client wrapper
│   │   │   └── migrations/            # 001_multi_tenancy.sql, 002_complete_schema.sql, 003_hostel_compliance_fields.sql
│   │   ├── middleware/
│   │   │   ├── auth.ts                # Bearer JWT verification -> req.user
│   │   │   ├── errorHandler.ts        # Global error responder
│   │   │   └── hostelContext.ts       # Branch context helper
│   │   ├── routes/
│   │   │   ├── auth.ts                # /api/auth (signup, login, me)
│   │   │   ├── health.ts              # /api/health, /api/health/ping, /healthz
│   │   │   ├── hostels.ts             # /api/hostels + /portfolio/summary
│   │   │   ├── rooms.ts               # /api/rooms + POST /api/rooms/bulk
│   │   │   ├── tenants.ts             # /api/tenants (check-in, cycle updates, checkout)
│   │   │   ├── payments.ts            # /api/payments (Rent, Advance, Advance Refund)
│   │   │   ├── expenses.ts            # /api/expenses
│   │   │   └── email.ts               # /api/email (checkin-welcome, rent-reminder, payment-confirmation, support, test)
│   │   ├── services/
│   │   │   ├── authStore.ts           # Password hashing & user lookup/registration in Supabase users
│   │   │   ├── email.ts               # Nodemailer Gmail templates & payload builders
│   │   │   └── keepAlive.ts           # 5-min self-ping scheduler & telemetry state
│   │   ├── types/                     # express.d.ts, hostel.ts
│   │   └── utils/                     # hostelScope.ts (getUserHostelIds), uuid.ts
└── frontend/
    └── src/
        ├── router.tsx                 # TanStack Router + QueryClient + pending skeletons
        ├── routeTree.gen.ts           # Auto-generated TanStack route tree
        ├── lib/
        │   ├── apiConfig.ts           # Resolves VITE_API_URL -> localhost:3001 / Render prod URL
        │   ├── auth.tsx               # AuthProvider (JWT storage, login, signup, logout)
        │   ├── hostelContext.tsx      # HostelProvider (multi-branch state, cold-start retry, 5-min ping, API mutations)
        │   ├── mockData.ts            # Domain TypeScript types & helpers (formatINR, sharingCountToType, formatSharingLabel)
        │   └── rentCycle.ts           # Monthly anniversary billing cycle engine
        ├── hooks/                     # use-mobile.tsx, use-section-transition.ts
        ├── components/
        │   ├── brand/                 # BrandLogo.tsx, SplashScreen.tsx (MP4 video splash)
        │   ├── layout/                # AppShell.tsx (desktop sidebar, mobile drawer, HELP section, bottom nav), HostelSwitcher.tsx
        │   ├── dialogs/               # AddHostelDialog.tsx (compliance fields)
        │   ├── rooms/                 # BulkRoomModal.tsx, RoomsCalendarView.tsx
        │   ├── charts/                # DashboardCharts.tsx, PaymentsRevenueChart.tsx, ExpensesCharts.tsx
        │   └── ui-kit/                # PageSkeletons.tsx, SectionHeader.tsx, StatCard.tsx
        └── routes/
            ├── index.tsx              # Dashboard (KPIs, charts, compliance overview, quick actions)
            ├── rooms.tsx              # Rooms (floor grouping, sharing filters, single & bulk add)
            ├── tenants.tsx            # Tenants (check-in modal, strict welcome email, cycle tracking, checkout/refund)
            ├── payments.tsx           # Payments (Rent/Advance/Refund ledger, filters, CSV export)
            ├── expenses.tsx           # Expenses (category breakdown, charts, CSV export)
            ├── notifications.tsx      # Alerts & due rent reminders
            ├── getting-started.tsx    # HELP: Live 4-step property onboarding checklist
            ├── how-to-guides.tsx      # HELP: Searchable category-filtered user guides
            ├── contact-us.tsx         # HELP: Support form wired to POST /api/email/support
            ├── login.tsx / signup.tsx # Authentication screens
            └── sitemap[.]xml.ts       # XML sitemap endpoint
```

---

## 4. Database Schema (Supabase PostgreSQL)

All domain tables are linked by foreign keys with `ON DELETE CASCADE` (for branch deletion) and strict `owner_id` authorization checks in the backend (`getUserHostelIds(userId)`).

| Table | Purpose & Key Columns |
| :--- | :--- |
| **`users`** | Owner/staff accounts (`id`, `email`, `password_hash`, `full_name`, `phone`, `global_role`). |
| **`hostels`** | Hostel branches (`id`, `owner_id`, `name`, `code`, `type` [`Boys`/`Girls`/`Co-ed`], `address`, `city`, `state`, `pincode`, `contact_phone`, `contact_email`, `monthly_target_revenue`) + compliance columns from `003_hostel_compliance_fields.sql`: **`hostel_registration_number`**, **`fssai_registration_number`** *(required)*, **`fssai_valid_upto`**, **`gst_number`**, **`fire_noc_number`**. |
| **`hostel_staff`** | Branch-level RBAC mapping (`hostel_id`, `user_id`, `branch_role` [`warden`/`manager`/`accountant`/`cleaner`], `permissions`). |
| **`rooms`** | Floor & bed inventory (`id`, `hostel_id`, `room_number`, `type` [`Single`/`Double`/`Triple`/`Sharing`], `capacity`, `occupied`, `rent`, `floor`, `status` [`available`/`occupied`/`maintenance`]). Unique constraint `(hostel_id, room_number)`. |
| **`tenants`** | Resident lifecycle (`id`, `hostel_id`, `room_id`, `room_number`, `name`, `phone`, `email`, `check_in`, `rent_due`, `rent_amount`, `cycle_start_date`, `cycle_end_date`, `reminders_sent`, `advance_amount`, `advance_paid`, `advance_returned`, `advance_return_date`, `advance_refund_amount`, `maintenance_deduction`, `negligence_penalty`, `notice_status`, `status` [`active`/`checkout-pending`/`left`], `paid`). |
| **`payments`** | Financial inflows & refunds (`id`, `hostel_id`, `tenant_id`, `tenant_name`, `room_number`, `amount`, `method` [`Cash`/`UPI`/`Bank Transfer`], `type` [`Rent`/`Advance`/`Advance Refund`], `notes`, `date`). |
| **`expenses`** | Operating costs (`id`, `hostel_id`, `date`, `category` [`Utilities`/`Maintenance`/`Salaries`/`Groceries`/`Other`], `amount`, `note`). |
| **`notifications`** | Notification log (`id`, `hostel_id`, `tenant_id`, `type`, `title`, `message`, `status`). |

---

## 5. Multi-Tenancy & Multi-Branch Isolation

1. **Account Isolation (Tenant Separation)**:  
   Every protected endpoint requires a verified JWT (`authMiddleware`). Domain queries filter strictly through `getUserHostelIds(req.user.id)` (owned `hostels`), ensuring User B can never read, update, or delete User A's hostels, rooms, tenants, payments, or expenses.
2. **Multi-Branch Portfolio Switching**:  
   A single owner can manage multiple hostels under one account, toggling via `HostelSwitcher` between a specific branch (`activeHostelId`) or **`All Hostels` portfolio mode** (`activeHostelId === "all"`).
3. **Frontend Scoped Persistence**:  
   `HostelContext` scopes local cache keys by `hostelpms_${user.id}_*`, preventing state leakage across logins on shared browsers.

---

## 6. Core Business Workflows & API Endpoints

### A. Authentication (`/api/auth`)
- `POST /api/auth/signup`: Creates user in `users`, hashes password, returns signed JWT + user profile.
- `POST /api/auth/login`: Verifies credentials, returns signed JWT (`401`/`404` on invalid credentials).
- `GET /api/auth/me`: Returns current authenticated user from JWT.

### B. Hostel Branches & Compliance (`/api/hostels`, auth required)
- `GET /api/hostels`, `POST /api/hostels`, `PUT /api/hostels/:id`, `DELETE /api/hostels/:id` (returns `404` if not owned/not found).
- `GET /api/hostels/portfolio/summary`: Aggregates total hostels, rooms, beds, occupied/available beds, occupancy %, monthly revenue, expenses, and pending dues.
- `fssaiRegistrationNumber` is required during branch creation/update; `hostelRegistrationNumber`, `fssaiValidUpto`, `gstNumber`, and `fireNocNumber` are persisted and displayed in branch views & check-in emails.

### C. Single & Bulk Room Management (`/api/rooms`, auth required)
- `GET /api/rooms`, `POST /api/rooms`, `PUT /api/rooms/:id`, `DELETE /api/rooms/:id` (blocks deletion if room has occupied beds or active tenants).
- **`POST /api/rooms/bulk`** (`BulkRoomModal.tsx` lazy-loaded):
  - Owners choose Branch, Floor (`G`, `F1`–`F4`, or custom), Sharing (`1-Sharing`–`6-Sharing` or Custom capacity), **No. of Rooms**, **Room Numbers** (starting number, e.g. `101` → `101, 102, 103, 104`), Rent/Bed, and optional Prefix.
  - Supports multiple sharing groups in one submission and a **Live Room Preview** (`Room No:` and `Rent / Bed (₹):` editable per card) with **`Auto-skip existing room numbers`** conflict protection.

### D. Atomic Tenant Check-in, Non-Blocking Welcome Email, Private S3 ID Proofs & Checkout (`/api/tenants`, auth required)
- **Atomic RPC Transactions (`004_hardening_atomic_and_pii.sql`)**:
  - `POST /api/tenants` validates via Zod (`email` optional) and invokes Postgres RPC `checkin_tenant(...)` which locks the room row (`SELECT ... FOR UPDATE`), verifies `occupied < capacity`, inserts the tenant row (`aadhaar_last4`, `consent_at`), increments occupancy, and records checked upfront `Advance` / `Rent` payments in one transaction.
  - Check-in welcome email is **non-blocking**: if `email` is provided and SMTP fails, `POST /api/tenants` returns `201` with `welcomeEmailSent: false` and queues a retry in `email_retry_queue` (`emailQueue.ts`).
  - `PUT /api/tenants/:id` (`status === 'left'`) invokes atomic `checkout_tenant(...)` RPC to mark resident `left`, free the room bed, and log any `Advance Refund`.
- **Private S3 ID Proof Storage (`services/storage.ts`)**:
  - Aadhaar images/PDFs upload to private Supabase S3 bucket `tenant-id-proofs` via `POST /api/tenants/:id/aadhaar`; only `aadhaar_last4` and `aadhaar_storage_path` are saved in Postgres.
  - `GET /api/tenants/:id/aadhaar-url` issues a 5-minute presigned S3 URL (`getSignedUrl`); `DELETE /api/tenants/:id/aadhaar` removes both the S3 object and DB PII fields.

### E. Email Service (`/api/email`)
- `POST /api/email/checkin-welcome` *(auth required)*: Resends the branded Check-in Welcome & Allotment Email from the Resident Profile drawer.
- `POST /api/email/rent-reminder` *(auth required + Starter+ feature `email_reminders`)*: Dispatches billing-cycle rent due notifications via Gmail (`GMAIL_USER`).
- `POST /api/email/payment-confirmation`: Sends payment confirmation receipts.
- `POST /api/email/support` *(auth required)*: Sends **Contact Us** support inquiries from `"HostelDesk Support Form" <GMAIL_USER>` to `SUPPORT_EMAIL || GMAIL_USER` with `Reply-To` set to the owner's email.
- `POST /api/email/test`: Verifies Nodemailer Gmail SMTP configuration.

### F. Financial Ledger (`/api/payments`, `/api/expenses`, auth required)
- `Payments` tracks `Rent`, `Advance`, and `Advance Refund` separately (`Advance Refund` subtracts from collected net totals; current-month calculations filter strictly by `YYYY-MM`).
- `Expenses` tracks `Utilities`, `Maintenance`, `Salaries`, `Groceries`, and `Other` with Recharts analytics and CSV export on both pages.

### G. Subscription & Billing Engine (`005_subscriptions.sql`, `/api/plans`, `/api/subscription`, `/api/webhooks/razorpay`)
- **Plans & Trials**: Seeded DB plans (`free` 10 beds/1 hostel, `starter` ₹299/mo or ₹2,990/yr for 30 beds, `growth` ₹599/mo or ₹5,990/yr for 75 beds/2 hostels, `pro` ₹999/mo or ₹9,990/yr for 150 beds/5 hostels, extra property add-on ₹1,499/mo for +150 beds/+1 branch), `18%` GST, and `LAUNCH199` coupon (`₹199/mo` on Starter). New signups receive a 14-day Starter trial (`TRIAL_DAYS=14`).
- **Server-Side Enforcement (`middleware/planGuard.ts`)**: Request-cached `enforceLimit('beds'|'hostels'|'staff')` on `POST /api/hostels`, `POST /api/rooms`, and `POST /api/rooms/bulk`, plus `requireFeature(key)` returning HTTP `402` (`LIMIT_REACHED` / `FEATURE_LOCKED`). Expired/downgraded accounts preserve all existing data safely.
- **Razorpay & Invoices**: `POST /api/subscription/checkout`, HMAC-SHA256 `/verify`, `/cancel`, `/change-plan`, `/invoices/:id/pdf` (`pdfkit`), idempotent raw-body webhook `/api/webhooks/razorpay` (`subscription_events`), and daily lifecycle cron (`subscriptionCron.ts`).
- **Frontend Billing UI**: `/billing` route, public `/pricing` SEO page, `usePlan()` hook, global `UpgradeModal` triggered on `402` responses, and `AppShell` trial banner.

### H. Auth & Security Hardening
- `bcryptjs` password hashing (transparently migrating legacy SHA-256 hashes on login), 5-attempt failed-login lockout (`locked_until`), 1-hour access JWT + `httpOnly` rotated refresh tokens (`refresh_tokens`), `express-rate-limit`, `helmet()`, strict CORS allow-list, Zod request validation (`validateBody`), and defence-in-depth Supabase RLS.

---

## 7. Health Check, 5-Minute Keep-Alive & Cold-Start Resilience

To prevent Render free-tier instances or idle Supabase projects from sleeping and causing client fetch timeouts:
1. **Health & Ping Endpoints (`backend/src/routes/health.ts`)**:
   - `GET /api/health` & `HEAD /api/health` (and `/healthz` alias): Queries Supabase (`SELECT id FROM hostels LIMIT 1`) to return database status/latency, keep-alive telemetry, and uptime.
   - `GET /api/health/ping` & `HEAD /api/health/ping`: Lightweight endpoint with `Cache-Control: no-store` for frequent uptime pinging.
2. **External 5-Minute GitHub Actions Cron (`.github/workflows/keep-alive.yml`)**:
   - Pings `https://hosteldesk-x1f4.onrender.com/api/health/ping` every 5 minutes (`*/5 * * * *`) from outside Render's network.
3. **Backend Self-Keep-Alive (`backend/src/services/keepAlive.ts`)**:
   - When `KEEP_ALIVE_URL` or `RENDER_EXTERNAL_URL` is configured, pings `/api/health/ping` every 5 minutes.
4. **Frontend Cold-Start Retry & Tab Keep-Alive (`frontend/src/lib/hostelContext.tsx`)**:
   - On `refreshData()`, if initial requests hit transient `502`/`503`/`504` or network errors, warms `/api/health/ping` and retries automatically once so clients load data normally.
   - Pings `/api/health/ping` every 5 minutes while an authenticated tab is visible.

---

## 8. Responsive UI & Help Center

- **Desktop**: Fixed `#0B0B0B` sidebar with main links (`Dashboard`, `Rooms`, `Tenants`, `Payments`, `Expenses`, `Alerts`) and a **`HELP`** section (`Getting Started`, `How-to Guides`, `Contact Us`), sticky top header with `HostelSwitcher`, pending-dues Alerts bell, Light/Dark toggle, and Logout.
- **Mobile**: Slide-out drawer containing all main + `HELP` links, branch switcher, and user profile footer, paired with a 5-tab bottom bar.
- **Media & Loading UX**: Animated video splash screen (`SplashScreen.tsx`), top shimmer sync bar, lazy-loaded modals/charts, and route-matched skeleton loaders (`PageSkeletons.tsx`).
