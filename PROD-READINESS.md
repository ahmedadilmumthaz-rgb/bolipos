# BoliPOS — Production Readiness Checklist

> Status as of 2026-12-25. "Fixed" = changed in this pass; "Action required" = deploy-time decisions.

## ✅ Implemented in this pass

| Item | Detail |
|---|---|
| **Security headers (helmet)** | `helmet` installed; `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer` verified live. CSP disabled (uploads + socket display), CORP set to `cross-origin` so the web app can load API images. |
| **Rate limiting** | Per-IP fixed-window limiter (600 req/min, generous for multi-terminal offices) at Express level — verified returning `429` under load. Replaces `@nestjs/throttler` (v6 DI conflict with duplicated `@nestjs/core` instances). |
| **Fail-fast config guard** | `NODE_ENV=production` requires `JWT_SECRET` + `DATABASE_URL` or the API refuses to start. |
| **CORS tightened for prod** | Dev localhost origins (`:3000`, `:4177`) are excluded when `NODE_ENV=production`; only `FRONTEND_URL` is allowed. |
| **`.env.example` files** | `apps/api/.env.example` + `apps/web/.env.example` with generation instructions (`openssl rand -base64 48` for JWT, node crypto for ENCRYPTION_KEY). |
| **Rebrand → BoliPOS** | All `InphiOne`/`BoliFlow` UI strings, emails, seed, manifest (`BoliPOS POS`), PWA prompt, sidebar (`BP` collapsed), package scope `@bolipos/*`, backup filename. DB: platform admin email → `admin@bolipos.com`, platform tenant slug → `bolipos-platform`, tenant name → `BoliPOS Platform`. |

## 🔴 Action required before go-live

1. **Rotate `JWT_SECRET`** — current dev value is `"ewity-dev-secret-change-in-prod"` and appears as code fallback in 4 files (jwt.strategy, auth.module, platform.module, supplier-portal, events.gateway). Setting a strong env value overrides all of them; the bootstrap guard refuses to start without it in prod.
2. **Change the seeded `admin123` password** — `prisma/seed.ts` prints credentials to console. Change the platform admin password after first login (no forced-rotation flow exists).
3. **Set real `FRONTEND_URL` + `NEXT_PUBLIC_API_URL`** — the web bundle bakes `NEXT_PUBLIC_API_URL` at build time (currently `localhost:4000`). Rebuild the web with the production API URL.
4. **Version control** — the workspace is **not a git repo**. Initialize git, push to a remote, and tag releases before deploying. No CI/CD exists.
5. **Use Prisma migrations** — the repo has **no `prisma/migrations/`**; schema changes have been applied with `db push`. Before go-live, run `prisma migrate dev` to establish a migration baseline so production upgrades are repeatable and reviewable.
6. **HTTPS everywhere** — deploy behind a TLS-terminating reverse proxy (nginx/Caddy). HSTS will then be meaningful (helmet doesn't enable it over plain HTTP).

## 🟡 Recommended (not blocking)

- **Error tracking** (e.g. Sentry) — currently only console logs.
- **Structured logging** — console.log only; add pino/winston + request IDs when scaling up.
- **Redis-backed rate limiting** if running multiple API instances (current limiter is per-process in-memory).
- **Backup automation** — the backup/restore module exists (`/system/backups` with validation); schedule it (cron → `POST /system/backups/create`).
- **email/devise internal names** — `@ewity/*` workspace packages, `ewity-pos` IndexedDB name and `ewity-pos-v2` service-worker cache names are internal only (renaming the IndexedDB would orphan existing offline POS data; safe to do before first production user).
- **Postgres container creds** — `docker-compose.yml` uses `ewity/ewity_secret`; rotate for any exposed deployment.
- **Tighten `/auth/login` + `/auth/register`** with a stricter per-route limit (current global 600/min is generous by design for POS).

## ✅ Already in good shape

- Global `ValidationPipe` (whitelist + forbidNonWhitelisted + transform) on every endpoint.
- JWT with expiry (24h tenant tokens, 30m platform admin + impersonation).
- Multer upload size caps (5MB products, 10MB assets).
- Role + permission matrix enforced server-side (`RolesGuard` + `Permissions` decorators), coverage audited by `/system/permissions-audit`.
- Tenant scoping enforced by `TenantGuard`; cross-tenant isolation audited by `/system/security-audit`.
- Mail credentials encrypted at rest (AES-256-GCM via `ENCRYPTION_KEY`).
- `/health` endpoint; system backup + restore-validation module; audit logs (tenant + platform).
- Offline POS: service worker + IndexedDB queue with sync replay.
- Billing/plan enforcement with usage limits and subscription approval flow.
