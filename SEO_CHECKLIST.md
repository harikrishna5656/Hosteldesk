# HostelDesk SEO & Performance Checklist

## Completed Across Phases 1–5

### Phase 1 — Rendering & Crawlability
- Rendered full SSR HTML via Nitro on public `/pricing` ([AppShell.tsx](frontend/src/components/layout/AppShell.tsx), [planContext.tsx](frontend/src/lib/planContext.tsx)) so View Source displays `<h1>`, pricing tiers, and FAQs immediately.
- Returned real HTTP `404` status and rendered `NotFoundComponent` on unmatched routes without redirecting unknown URLs to `/login`.
- Kept all private dashboard/management/auth routes (`/`, `/rooms`, `/tenants`, `/payments`, `/expenses`, `/staff`, `/billing`, `/notifications`, `/login`, `/signup`) client-side rendered (`noindex,nofollow`).

### Phase 2 — On-Page SEO
- Added lightweight TanStack Router metadata helper ([seo.ts](frontend/src/lib/seo.ts)) — zero extra packages needed (`SITE_URL` via `VITE_SITE_URL`, defaulting to `https://hosteldesk.in`).
- Configured unique `<title>`, `<meta name="description">`, `<link rel="canonical">`, `robots`, absolute Open Graph / Twitter tags across [__root.tsx](frontend/src/routes/__root.tsx), [pricing.tsx](frontend/src/routes/pricing.tsx), [login.tsx](frontend/src/routes/login.tsx), and [signup.tsx](frontend/src/routes/signup.tsx).
- Added JSON-LD structured data (`Organization`, `WebSite`, `BreadcrumbList`, `SoftwareApplication`/`AggregateOffer`, `FAQPage`) and semantic `<footer>` on `/pricing`.
- Added explicit `width`, `height`, and `fetchPriority="high"` to the brand logo `<img>` in [BrandLogo.tsx](frontend/src/components/brand/BrandLogo.tsx) to eliminate CLS.

### Phase 3 — Technical SEO
- Updated [robots.txt](frontend/public/robots.txt) and [sitemap.xml](frontend/src/routes/sitemap[.]xml.ts) to point to `https://hosteldesk.in`, include only public indexable URLs (`/pricing`), and disallow private/auth routes.
- Updated [Caddyfile](Caddyfile) with 301 redirect `www.hosteldesk.in` → `https://hosteldesk.in` and `encode zstd gzip`.
- Added 301 trailing-slash normalization and explicit HTML `Cache-Control` headers (`public, max-age=300, stale-while-revalidate=3600` on `/pricing`; `private, no-store` on private/auth/404 HTML) in [server.ts](frontend/src/server.ts).
- Added `Cache-Control: no-store` default on Express API responses in [backend/src/index.ts](backend/src/index.ts) (overridden with `public, max-age=300` only on public `GET /api/plans`).

### Phase 4 — Frontend Performance
- Lazy-loaded `UpgradeModal`, `ProfileDialog`, `SplashScreen` ([AppShell.tsx](frontend/src/components/layout/AppShell.tsx)), and `AddHostelDialog` ([index.tsx](frontend/src/routes/index.tsx)) on demand alongside existing lazy-loaded charts.
- Configured default `QueryClient` caching/deduping ([router.tsx](frontend/src/router.tsx)) and migrated `/api/plans` fetching to `useQuery` ([planContext.tsx](frontend/src/lib/planContext.tsx)).

### Phase 5 — Backend & Supabase Performance
- Replaced `.select('*')` with explicit column lists and optional backwards-compatible `?limit=&offset=` `.range()` pagination on [rooms.ts](backend/src/routes/rooms.ts), [tenants.ts](backend/src/routes/tenants.ts), [payments.ts](backend/src/routes/payments.ts), [expenses.ts](backend/src/routes/expenses.ts), and [hostels.ts](backend/src/routes/hostels.ts).
- Added 5-minute in-memory TTL cache on `listActivePlans()` in [subscriptionService.ts](backend/src/services/subscriptionService.ts).
- Created proposed index migration [007_perf_indexes.sql](backend/src/db/migrations/007_perf_indexes.sql) for manual review & approval.

---

## Remaining Manual / Ops Steps

1. **Review & Run SQL Indexes (`backend/src/db/migrations/007_perf_indexes.sql`):**
   - Review [007_perf_indexes.sql](backend/src/db/migrations/007_perf_indexes.sql) and run it manually in Supabase SQL Editor (`payments`, `expenses`, `tenants`, `email_retry_queue`, `subscriptions`, `subscription_invoices`).
2. **Optional Asset & CDN Upgrades (No behavior risk):**
   - Convert `frontend/public/logo*.png` (`84 KB` / `30 KB`) and `logo_black.mp4` (`170 KB`) to WebP/AVIF where possible, or place **Cloudflare** in front of `hosteldesk.in` with Polish/Image Resizing enabled.
   - Use **Supabase Storage Image Transformations** on any future public hostel/marketing galleries.
   - Optionally remove unused `prisma` / `@prisma/client` devDependencies from `backend/package.json` if no longer used for schema inspection.
3. **Production Verification Steps:**
   - **View Source:** Visit `https://hosteldesk.in/pricing` → Ctrl+U → confirm full pricing cards, FAQs, `<link rel="canonical">`, and JSON-LD appear in raw HTML.
   - **Status Codes:** Verify `/pricing/` returns `301`, `www.hosteldesk.in` returns `301`, `/nonexistent` returns HTTP `404`, and `/robots.txt` + `/sitemap.xml` return `200` on `https://hosteldesk.in`.
   - **Google Rich Results Test:** Test `https://hosteldesk.in/pricing` at https://search.google.com/test/rich-results to validate `SoftwareApplication` and `FAQPage` schemas.
   - **Lighthouse / Core Web Vitals:** Run Chrome DevTools Lighthouse on Mobile & Desktop (`LCP < 2.5s`, `INP < 200ms`, `CLS < 0.1`).
4. **Search Console, Webmaster Tools & Growth:**
   - Open **Google Search Console** (`https://hosteldesk.in` — verification meta tag is already in `__root.tsx`) → submit `https://hosteldesk.in/sitemap.xml` and run **URL Inspection** on `/pricing`.
   - Register & verify `https://hosteldesk.in` in **Bing Webmaster Tools** (can import directly from Search Console) and submit the sitemap.
   - Add analytics (**Plausible** / **Cloudflare Web Analytics** / **GA4**) if marketing attribution is needed.
   - Plan public landing/feature pages (`/features`, `/hostel-management-software`, city/PG guides) if you later decide to expose marketing pages at `/` or additional public routes.
