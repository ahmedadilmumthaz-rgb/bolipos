# BoliPOS — Full Application Outline & Gap Analysis

> Generated 2026-12-25 from source cross-reference:
> **55 API modules · 461 endpoints · 98 Prisma models · 95 pages · 55 auth-guarded dashboard routes · 12 supplier-portal pages · ~10 public pages**

---

## 1. Architecture overview

```
┌──────────────────────────────────────────────────────────────────┐
│  Web (Next.js 14 App Router, :4177)                              │
│  ├─ (auth)      /login /register /verify-email                   │
│  ├─ (dashboard) 55 routes behind JWT + tenant/outlet guards      │
│  ├─ portal/     12 supplier self-service pages (separate JWT)    │
│  ├─ public/     receipts, invoices, quotes, ordering, booking    │
│  ├─ POS retail/cafe/restaurant — offline-first (IndexedDB+SW)    │
│  └─ customer display (token-verified, socket-driven)             │
├──────────────────────────────────────────────────────────────────┤
│  API (NestJS, :4000)                                             │
│  ├─ 55 modules, 461 REST endpoints                               │
│  ├─ JWT auth + TenantGuard (tenant scoping) + RolesGuard         │
│  ├─ Socket.IO gateway (tenant rooms, live updates)               │
│  ├─ Mail service (Mailgun | SMTP, AES-256-GCM credentials)       │
│  └─ Static assets /uploads (logos, products, proofs)             │
├──────────────────────────────────────────────────────────────────┤
│  PostgreSQL (Prisma) — 98 models, tenant-scoped                  │
└──────────────────────────────────────────────────────────────────┘
```

**Cross-cutting systems**
- **Auth**: email+password login → 6-digit store ID step → JWT. Platform admin bypasses outlet resolution. Roles (11) + per-user permission overrides; sidebar/permissions driven by role defaults.
- **Tenancy**: every table carries `tenantId`; TenantGuard injects/validates it. Outlet scoping via `X-Outlet-Id` header + `OutletGuard`.
- **Realtime**: `EventsGateway` per-tenant rooms; emits `sale:created`, `stock:updated`, `table:updated`, `kitchen:new/updated`, `station:*`, `reservation:new`, `waitlist:updated`, `register:updated`, `loyalty:tier`.
- **Offline POS**: service worker (network-first API cache, shell cache) + IndexedDB queue (`sync.ts`) — sales queued offline, replayed on reconnect; catalog pulled to local DB.
- **Billing/plan enforcement**: Subscription (trial/active/expired/pending_payment), usage limits (users/outlets), banner + gate.
- **Audit**: `AuditLog` (tenant) + `PlatformAuditLog` (platform actions).

---

## 2. Feature map by domain

### 2.1 POS & Sales
- POS modes by business mode: **retail / cafe / restaurant / spa / wholesale / hybrid** (per-tenant setting; POS redirect page routes accordingly).
- Cart with discounts (% / fixed), tax, tip, quick-tender cash buttons (configurable amounts from settings), hold/resume, split bill, courses & seats (restaurant).
- Payment methods: cash, card, credit (customer credit limit + outstanding balance), bank transfer, customer credit; offline queue for cash/card.
- Sale pipeline (`sales.service`): stock decrement (per-outlet override materialization) → cash-sale to register session → **loyalty points earn** → **accounting auto-post** → credit-balance update + limit warning → **kitchen auto-route** (setting-gated) → socket broadcast.
- After-sale: receipt (public URL + print), refund/void (with permission), payment verification (proof upload + verify/reject for bank transfers), delivery order creation.
- Sales history, filters, GST report, floor/seat report, sales report + XLSX export.

### 2.2 Inventory & Supply chain
- Products (variants, images, barcodes, archive, bulk price, CSV import template, favorites, multi-unit base), categories/brands/units/tax groups/customer groups (settings catalogue CRUD).
- Inventory: per-outlet stock, transfers, forecast, batches, stock counts, wastage, movements, integrity rebuild check, stock alerts (low/out/expiring).
- Purchasing: purchase orders (draft→approval→sent→partial→received→cancelled; approval threshold setting), direct receipt (GRN), supplier payments (prepaid), goods receipts.
- Purchase requests: auto-generate from low stock, mark sent, convert to PO, revert.
- Replenishment planner: 30-day sales window → suggestions → generate PR/PO/RFQ/transfer.
- RFQ engine: multi-supplier quote rounds, award/close/cancel, quote comparison, portal integration.
- Inter-outlet requests: request/approve/reject/fulfill/cancel + AI suggestions.

### 2.3 Customers & CRM
- Customers (GST TIN, credit limit, outstanding), credit transactions, receive payments, stats; AR dashboard (aging, over-limit).
- CRM dashboard, credit notes (supplier), loyalty (tiers, points earn/redeem, tier history, recalculation).

### 2.4 Restaurant ops
- Tables: floors/sections, occupancy, merge/split/transfer, bill request, cleaning, QR generation, waiter assignment.
- Kitchen display: stations, auto-route, item status, priority, throughput report.
- Reservations: slots, conflicts, no-show reconciliation; waitlist promotions; booking page (public).
- Waiters; customer display (token QR, cart updates via socket).

### 2.5 Accounting & Finance
- Chart of accounts, journal entries, auto-post sale entries; income statement, balance sheet, cash flow.
- Expenses (categories, budgets, GST tracking), reconciliation center (balanced/discrepancy/critical checks).
- AR (aging buckets, over-credit), register sessions (open/close, cash events, denominations).

### 2.6 Delivery
- Drivers CRUD; DeliveryOrder lifecycle `pending → assigned → picked_up → out_for_delivery → delivered/failed/returned/cancelled` with strict transition map; proof of delivery (receiver name + signature canvas + photo + GPS); public delivery ordering (order/[slug]); AI delivery advisor.

### 2.7 Production & Recipes
- Ingredients, recipe per product, production runs (batch refs, ingredient deduction, output stock), producible planning.

### 2.8 Fixed assets (MIRA compliance)
- Asset register, categories, depreciation (individual/batch), capital allowance, disposal, transfers, maintenance, documents, tax-year view, CSV/XLSX export.

### 2.9 Platform / SaaS ops
- Platform admin (tenants CRUD, impersonate, metrics, audit log), master product catalog, plans + subscriptions approval, demo tenant generator, billing plans.
- System: security audit (tenant scoping/route guards), permissions audit (coverage matrix), backups (create/validate/restore check), operations dashboard (maintenance mode).
- Onboarding wizard (business type + demo seed), email templates (editable, variables), notifications.

### 2.10 Public / portals
- Public: menu ordering (QR table hash), delivery ordering, booking, receipts/invoices/quotes (printable), landing site.
- Supplier portal: login/forgot/reset, orders (accept/request changes), deliveries (ship), RFQs (quote/accept/decline), invoices, messages, performance + risk notifications.

---

## 3. Core business logic details

| Flow | Logic |
|---|---|
| **Sale → stock** | Transaction: per-outlet `ProductOutlet` override materialized on first touch; base `product.stock` or override decremented; `StockMovement` recorded |
| **Sale → loyalty** | `LoyaltyService.earnPoints` on completed sales w/ customer; tiers auto-recalculated; redeem at POS |
| **Sale → accounting** | `AccountingService.autoPostSale` journal entry (revenue/COGS/cash) |
| **Sale → kitchen** | Auto-routes items to stations (setting `autoRouteToStation`), KDS socket push |
| **Sale → register** | Cash sales recorded into open `RegisterSession` (`CashEvent`) |
| **Credit sales** | Customer `outstandingBalance` increment + limit console warning (no hard block) |
| **Refund/void** | Restores stock, posts reversal, loyalty reversal |
| **PO receiving** | `POST /goods-receipts` → stock increment + PO partial/received status |
| **Supplier returns → credit note** | Return creates `SupplierCreditNote`; notes applied against POs (`/credit-notes/:id/apply`) |
| **Delivery** | Created from sale or public order; driver assignment; POD proof; status transitions validated server-side |
| **Production run** | Ingredient stock checks (shortage → 400), deduction, output produced-units, batch ref |
| **Offline queue** | IndexedDB pending ops → replay on `online` event; `navigator.onLine` gating; duplicate-safe via `clientSaleId` |

---

## 4. Verified gaps & incomplete code

Cross-referenced: **461 endpoints ↔ all web call sites** (including template-literal, `cachedGet`, `portalApi`, and `href` download usages). Result: **3 false-positives only — every web call resolves to a real endpoint.** The reverse direction found **53 endpoints never called from any page**, verified one-by-one below.

### 4.1 Fully-built backend features with no UI (real gaps)
| # | Endpoint(s) | What's missing |
|---|---|---|
| 1 | `GET/POST/PUT/DELETE /products/:id/units[...]` | **Per-product multi-unit pricing UI.** The `ProductUnit` sub-system (e.g. "case of 12" pricing) is fully built but no page manages product units or sells by them. Biggest dead feature. |
| 2 | `GET /goods-receipts`, `GET /goods-receipts/:id` | Purchasing page *creates* GRNs but there is **no GRN history/list view** — you can't see what was received when. |
| 3 | `GET /purchase-orders/:id/messages` | Back-office **PO message thread** missing (supplier portal has `/portal/messages`; HQ side can't read replies). |
| 4 | `GET /accounts-receivable/customers/:id` | AR **customer drill-down detail** (per-customer aging) unused; AR page shows overview only. |
| 5 | `GET /purchasing/expected-deliveries` | Expected-deliveries view missing from purchasing. |
| 6 | `GET /purchasing/supplier-invoices` | Supplier-invoice list unused in back office (portal uploads them; HQ never sees them). |
| 7 | `GET /supplier-returns/:id` | Return detail view unused (list is shown on credit-notes page). |
| 8 | `GET /fixed-assets/next-tax-year` | Next-tax-year allowance planner endpoint unused. |
| 9 | `GET/DELETE /purchase-requests/:id` | PR **detail page** and **delete** action unused (list + edit only). |
| 10 | `PUT /loyalty/customers/:customerId/tier` | Manual tier override unused (auto tiers only). |
| 11 | `PUT /outlet-requests/:id` | Stock-request edit unused (create + actions only). |
| 12 | `PUT /rfqs/:id` | RFQ **edit** unused (create + actions only). |
| 13 | `PUT /units/:id`, `PUT /customer-groups/:id` | Catalogue items can be added/deleted but **not renamed**. |
| 14 | `GET /settings/roles` | Roles list endpoint unused (roles hardcoded in web `ROLES` arrays — drift risk if backend adds roles). |
| 15 | `GET /platform/master-products/:id` | Master product detail fetch unused (list data reused). |
| 16 | `GET /public/customer-display/verify` | Token verify GET unused (display page uses `/customer-display/token` POST + socket). |
| 17 | `GET /customers/:id/credit-transactions` variants | Used, but only from one page — fine. *(no gap)* |

### 4.2 Realtime gaps
- `stock:updated` is emitted by the sale pipeline **with a hardcoded `0`** (`sales.service.ts` L297/L504 — payload should be the new stock value), and **no page listens to it**. Inventory/POS stock counts only refresh on reload. Fix: emit real stock + add `useSocketEvent("stock:updated")` in inventory/products.
- `register:updated` emitted but no listener (register page re-fetches manually).
- `loyalty:tier` emitted, no listener.

### 4.3 Logic observations (behavioral, not broken)
- **Credit-limit is advisory**: exceeding a customer's limit logs a warning but the sale still completes. If hard blocking is desired, it needs a setting + guard.
- **Delivery → sale**: completing a delivery does **not** mark anything on the originating sale (no `delivered` status linkage) — sale and delivery are independent records once created.
- **"/" landing double-fetch**: dashboard page mounts then redirects to `/dashboard/executive` → `/sales`, `/sales/report`, `/expenses/summary` fetched twice on the very first visit.
- **Duplicate `Main Course` categories** in demo data (data, not code).
- **Trial expired** tenant state shows banners everywhere (business state, by design).

### 4.4 What's clean
- **Zero** web → nonexistent-endpoint calls (no broken links in the API surface).
- **Zero** TODO/FIXME/stub markers in the entire codebase.
- All 98 Prisma models have at least indirect CRUD coverage via modules (ProductUnit and GRN models being the only write-only/no-UI-read ones, per §4.1).
- Public pages, portal pages, and exports all resolve to live endpoints (verified in-browser earlier).

---

## 5. Recommended next work (priority order)

> **Status update (2026-12-25): items 1-6 below are DONE** — see §5.1. Remaining: item 7 polish + the future extension noted in #1.

1. ~~**Per-product multi-unit UI**~~ ✅ Done — "Selling Units" section in the product editor (list/add/edit/delete with base + POS-default flags), wired to all 4 `/products/:id/units` endpoints.
2. ~~**Live stock updates**~~ ✅ Done — `sales.service` now emits the real post-sale stock (collected inside both transactions); Inventory Stock tab listens via `useSocketEvent("stock:updated")` and updates rows in place.
3. ~~**GRN history view**~~ ✅ Done — Purchasing → "Goods Receipts" tab.
4. ~~**PO messages (HQ side)**~~ ✅ Done — "Messages with supplier" thread + reply box in the PO detail modal (sent/partial/received POs).
5. ~~**AR customer drill-down**~~ ✅ Done — "Ledger" button per customer row → modal with aging summary, credit sales, and payments received.
6. ~~**Purchasing: expected deliveries + supplier invoices tabs**~~ ✅ Done — "Expected Deliveries" and "Supplier Invoices" tabs.
7. ~~Remaining small polish~~ ✅ Done — RFQ edit (`PUT /rfqs/:id`, draft-only, reuses the create modal), stock-request edit (`PUT /outlet-requests/:id`, draft-only), and the users page now loads roles + per-role default permissions from `GET /settings/roles` (server-driven, includes `platform_admin` which the old hardcoded list missed).

**Bonus bug found & fixed during verification**: `rfqNumber` generation collided (`Unique constraint failed on rfqNumber`) because numbering counted per-tenant while the column is globally unique — and deleted RFQs made the count regress. `nextNumber()` now derives from the global max number with collision retries and a timestamp fallback.

### 5.1 Completed in this pass
- Purchasing page restructured into 4 tabs: Purchase Orders / Goods Receipts / Expected Deliveries / Supplier Invoices (lazy-loaded, empty states included).
- Supplier-invoice file links use the shared `assetUrl()` helper (API-origin uploads).
- PR delete action (draft only) added; catalogue rename (units/brands/tax groups/customer groups) added in Settings.
- API: `stockUpdates[]` collected inside both sale transactions (create + complete) and emitted with real values after commit.
- POS sale-by-unit remains a future extension (requires `SaleItem.unitId`/scale schema + cart changes).

### 4.4 What's clean
