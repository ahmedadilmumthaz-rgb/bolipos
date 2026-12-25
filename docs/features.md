# InphiOne POS — Feature Documentation

> See `FEATURES.md` in the project root for the complete feature inventory and workflows.

This document covers architecture decisions and implementation notes for developers.

## Architecture

### Stack
- **Backend:** NestJS (Express) + Prisma ORM + PostgreSQL
- **Frontend:** Next.js 14 (App Router) + React + TailwindCSS + Zustand
- **Real-time:** Socket.IO (WebSocket + polling transport)
- **PWA:** Service worker + IndexedDB + manifest
- **Email:** Nodemailer (system SMTP + per-tenant SMTP)
- **Auth:** Passport JWT + bcrypt

### Key Design Decisions

| Decision | Rationale |
|----------|-----------|
| `forbidNonWhitelisted: true` on ValidationPipe | All form fields must match DTO + Prisma schema |
| `@@unique([tenantId, email])` instead of global `@unique` on User.email | Same email across different tenants |
| `Tenant.status` instead of `Tenant.isActive` | Multiple states (active, trial, suspended, expired, archived) |
| Global `RolesGuard` with `platform_admin` bypass | Permission enforcement everywhere, super-admin can skip |
| `PlatformAuditLog` separate from tenant `AuditLog` | Platform actions are cross-tenant, need separate table |
| `MasterProduct` instead of `GlobalProduct` | Renamed for clarity; "Master" → "Tenant" hierarchy |
| `TenantProductOverride` | Local price/barcode/cost overrides without duplicating products |
| Fire-and-forget email sending | Registration never blocks on SMTP availability |
| `setCurrency()` + `formatCurrency()` | Centralized currency formatting without per-component settings fetching |

### Route Organization

```
/admin/*          → Platform admin panel (platform_admin role)
/dashboard/*      → Main application (sidebar layout)
/(auth)/*         → Login, Register (no sidebar)
/public/*         → Public pages (invoice, quote, receipt)
/menu/*           → QR menu ordering (no auth)
/order/*          → Delivery ordering (no auth)
```

### Database Migrations
This project uses `prisma db push` for development. For production, switch to `prisma migrate`:
```bash
npx prisma migrate dev --name init
npx prisma migrate deploy
```

### Key Patterns

**Services:**
- All methods accept `tenantId` as first parameter
- Prisma queries always include `{ where: { tenantId } }`
- `AuthenticatedRequest` extends Express Request with `tenantId`, `user`, `outletId`

**Controllers:**
- `@UseGuards(AuthGuard("jwt"), TenantGuard)` on all tenant-scoped endpoints
- `@Permissions(PERMISSIONS.CAN_X)` on permission-gated endpoints
- No guards on public endpoints (`/auth/login`, `/auth/register`, `/public/...`)

**Frontend:**
- `api.get<T>()` / `.post<T>()` — typed HTTP client with Bearer token injection
- `useAuth()` — Zustand store for auth state (token, user, tenant)
- `useSocketEvent()` — WebSocket event listener hook
- `formatCurrency()` — reads cached currency from localStorage

### Permission Resolution Order
1. User's own `permissions` JSON field (per-user override)
2. Tenant's `rolePermissions` override (from `TenantSettings`)
3. Code defaults from `ROLE_PERMISSIONS` in `permissions.ts`

### Adding a New Page
1. Create route in `apps/web/src/app/` (App Router convention)
2. Add sidebar nav item in `apps/web/src/app/(dashboard)/layout.tsx`
3. Add command palette entry in `apps/web/src/components/CommandPalette.tsx`
4. Create API module in `apps/api/src/modules/`
5. Add Prisma model if needed → `prisma db push`
6. Add permission check if needed in `common/permissions.ts`

### Testing
```bash
cd apps/api && npx jest
# 31 unit tests covering:
# - Tax calculation
# - Depreciation (straight-line + declining)
# - Split bill quantity distribution
# - Capital allowance (MIRA)
# - Grand total calculation
# - Permission resolution hierarchy
```
