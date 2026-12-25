# InphiOne POS — Complete Feature Inventory & Workflows

> A multi-tenant SaaS POS platform for retail, restaurant, cafe, and wholesale.
> Built with NestJS (API) + Next.js (Web) + PostgreSQL + Prisma + Socket.IO + TailwindCSS.

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Authentication & Multi-Tenant](#2-authentication--multi-tenant)
3. [Platform Admin Panel](#3-platform-admin-panel)
4. [POS Core](#4-pos-core)
5. [Products & Catalog](#5-products--catalog)
6. [Inventory Management](#6-inventory-management)
7. [Purchasing & Suppliers](#7-purchasing--suppliers)
8. [Customers & CRM](#8-customers--crm)
9. [Sales History & Payments](#9-sales-history--payments)
10. [Invoices & Quotations](#10-invoices--quotations)
11. [Expenses & Accounting](#11-expenses--accounting)
12. [Fixed Assets](#12-fixed-assets)
13. [Reports](#13-reports)
14. [Kitchen Display](#14-kitchen-display)
15. [Tables & Reservations](#15-tables--reservations)
16. [Cash Register](#16-cash-register)
17. [Loyalty System](#17-loyalty-system)
18. [Email & Notifications](#18-email--notifications)
19. [Public / Customer-Facing](#19-public--customer-facing)
20. [Offline & PWA](#20-offline--pwa)
21. [User Interface](#21-user-interface)
22. [Security & Permissions](#22-security--permissions)

---

## 1. Architecture Overview

```
apps/
├── api/                          # NestJS backend (Express + Socket.IO)
│   ├── src/
│   │   ├── common/               # Shared guards, services, utilities
│   │   │   ├── roles.guard.ts    # Global permission guard
│   │   │   ├── tenant.guard.ts   # Tenant isolation guard
│   │   │   ├── permissions.ts    # Permission constants + role defaults
│   │   │   ├── mail.service.ts   # Email sending (nodemailer)
│   │   │   ├── events.gateway.ts # WebSocket gateway
│   │   │   ├── prisma.service.ts # Prisma client
│   │   │   └── business-logic.spec.ts  # 31 unit tests
│   │   ├── modules/              # Feature modules (30+)
│   │   │   ├── auth/             # Login, register, profile, users
│   │   │   ├── platform/         # Admin panel (tenants, plans, audit)
│   │   │   ├── pos/ (usePOS)     # POS logic lives in web frontend
│   │   │   ├── sales/            # Sales CRUD, refund, void, reports
│   │   │   ├── products/         # Product CRUD, variants, import
│   │   │   ├── inventory/        # Stock, transfers, batches, counts
│   │   │   ├── kitchen/          # Kitchen orders & stations
│   │   │   ├── accounting/       # Chart of accounts, journal entries
│   │   │   ├── fixed-assets/     # Depreciation, MIRA compliance
│   │   │   ├── settings/         # Tenant settings CRUD
│   │   │   ├── customer-display/ # WebSocket tablet display
│   │   │   ├── master-products/  # Master/shared catalog (renamed from global-products)
│   │   │   └── ...               # Invoices, quotes, expenses, loyalty, etc.
│   │   └── app.module.ts         # Root module (30+ feature modules)
│   ├── prisma/
│   │   ├── schema.prisma         # 48 models
│   │   ├── seed.ts               # Demo tenant + platform admin
│   │   └── seed-global.ts        # 80+ master products
│   └── public/                   # Static files (logos, uploads, customer-display.html)
│
├── web/                          # Next.js frontend (React + TailwindCSS)
│   ├── src/
│   │   ├── app/(auth)/           # Login, Register
│   │   ├── app/(dashboard)/      # Main app (30+ page modules)
│   │   ├── app/(admin)/          # Platform admin panel
│   │   ├── app/public/           # Public pages (invoice, receipt, quote)
│   │   ├── app/menu/             # QR menu ordering
│   │   ├── app/order/            # Delivery ordering
│   │   ├── app/verify-email/     # Email verification
│   │   ├── app/offline/          # PWA offline fallback
│   │   ├── components/           # Shared React components
│   │   ├── lib/                  # API client, socket, currency, utils
│   │   └── store/                # Zustand auth store
│   ├── public/
│   │   ├── manifest.json         # PWA manifest
│   │   ├── sw.js                 # Service worker
│   │   └── icons/                # PWA icons
│   └── tailwind.config.ts        # Dark mode (class), custom theme
```

---

## 2. Authentication & Multi-Tenant

### Login Flow (Two-Step Store ID)

```
Step 1: Enter Store ID (6-digit code or slug)
  → GET /auth/check-store/:id  validates existence
  → Shows store name for confirmation
  → "Sign in with email instead" link (backward compatible)

Step 2: Enter Email + Password
  → POST /auth/login { email, password, storeId }
  → Backend checks tenant by storeId OR slug
  → Finds user by email + tenantId
  → Returns JWT + user + tenant

Role-based redirect after login:
  platform_admin → /admin
  owner/manager/etc → /dashboard
  cashier/waiter/etc → /pos (POS landing page)
```

### Registration Flow

```
Register → Business Name, Your Name, Email, Password
  → POST /auth/register { tenantName, ... }
  → Backend: generates unique 6-digit storeId, creates Tenant + User + Outlet
  → Seeds: chart of accounts (18 accounts), TenantSettings, asset categories (8)
  → Generates verification token → sends welcome email (fire-and-forget)
  → Shows success page with Store ID prominently displayed
  → Stores auto-generated slug (e.g. "my-cafe") for URL usage
```

### Store ID System

| Field | Type | Purpose |
|-------|------|---------|
| `Tenant.storeId` | String (unique) | 6-digit numeric code for staff login |
| `Tenant.slug` | String (unique) | URL-friendly name for public pages |

### Email Verification

```
Registration → verificationToken (UUID) + 7-day expiry
  → Welcome email with store ID + "Verify Email" button
  → GET /auth/verify-email?token=xxx  verifies and clears token
  → POST /auth/resend-verification (requires JWT) regenerates token
  → Login succeeds but shows amber banner if not verified
  → Banner includes "Resend verification email" link
```

### Key Files
- `apps/web/src/app/(auth)/login/page.tsx` — Two-step login
- `apps/web/src/app/(auth)/register/page.tsx` — Registration + store ID success
- `apps/web/src/app/(dashboard)/layout.tsx` — Role-based redirect
- `apps/web/src/app/verify-email/page.tsx` — Verification page
- `apps/web/src/store/auth.ts` — Zustand auth store
- `apps/api/src/modules/auth/auth.service.ts` — Login, register, verify, resend

---

## 3. Platform Admin Panel

Route: `/admin/*` — accessible only to users with `platform_admin` role.

### Admin Layout
- Dark navy sidebar with 5 nav items: Dashboard, Tenants, Master Catalog, Plans, Audit Log
- Shows admin name + email, sign out button
- Separate from tenant dashboard (different route group)

### Admin Dashboard (`/admin`)
- Summary stat cards: Total Tenants, Active, Trial, Suspended
- Quick link cards to Tenants, Master Catalog, Plans

### Tenant Management

#### Tenant List (`/admin/tenants`)
| Column | Detail |
|--------|--------|
| Name | Clickable link to detail page, slug below |
| Plan | Plan name (Starter/Business/Enterprise) |
| Status | Badge: Active/Trial/Suspended/Expired/Archived |
| Modules | First 4 module icons, "+N more" indicator |
| Users | Count |
| Outlets | Count |
| Created | Date |
| Actions | View + Suspend/Activate toggle |

Search by name/slug/storeId. Filter by status. Pagination.

#### Tenant Detail (`/admin/tenants/[id]`) — 4 Tabs

**Overview Tab:**
- Status dropdown (Active/Trial/Suspended/Expired/Archived) with Save
- Plan selector (from Plans CRUD) with Save
- Expiry date picker
- Count cards: Users, Outlets, Products, Customers, Sales
- 🔑 Login As Tenant button (impersonation)
- Tenant Metrics: "Record Snapshot" button + history table

**Modules Tab:**
- Toggle checkboxes for all modules (POS, Inventory, CRM, Loyalty, Purchasing, Accounting, Reservations, Kitchen Display, Delivery, Payments, Reporting)

**Users Tab:**
- Table: Name, Email, Role, Status

**Settings Tab:**
- Read-only view of TenantSettings (business mode, currency, GST, receipt size)

### Impersonation

```
Platform admin clicks "Login As Tenant"
  → POST /platform/tenants/:id/impersonate
  → Backend creates 30-minute JWT with { imp: true, adminId }
  → Frontend saves original token in localStorage, replaces with impersonation JWT
  → Redirects to tenant dashboard
  → Amber banner at top: "Impersonating: Store Name" with red [Exit] button
  → Exit restores original token, redirects to /admin/tenants
```

### Master Catalog (`/admin/master-catalog`)
Full CRUD for shared product database:
- Table: Barcode, Name, Brand, Category
- Search by name/barcode/brand
- Add/Edit form: barcode, name, brand, category, image URL, description
- Delete with confirmation
- Pagination (20/page)
- Tenant barcode lookup auto-fills from Master Products

### Plans (`/admin/plans`)
- List all plans with name, price, user/outlet limits, module badges
- Create/Edit modal: name, maxUsers, maxOutlets, module checkboxes, monthlyPrice
- Delete (unlinks tenants first)
- Seeded: Starter (free), Business (MVR 49/mo), Enterprise (MVR 149/mo)

### Audit Log (`/admin/audit-log`)
- Tracks all platform actions: tenant_suspended, tenant_activated, plan_changed, module_toggled, impersonation_started
- Table: Action (colored badge), Admin, Target, Details (metadata preview), Date

### Key Files
- `apps/web/src/app/(admin)/` — Full admin route group
- `apps/api/src/modules/platform/` — Tenants, master catalog, plans, audit log controllers

---

## 4. POS Core

### Retail Checkout Flow
```
1. Product grid with category filter + search bar
2. Barcode scanning (camera via html5-qrcode + text input)
3. Select product → add to cart (with variants/modifiers if applicable)
4. Select customer (search by name/phone + quick-add)
5. Apply discount (modal: % or fixed amount)
6. Adjust quantities, remove items
7. Review Order → Checkout Modal
8. Select payment method (cash/card/bank_transfer/credit)
9. Complete sale → Payment Verification modal with receipt
10. Print receipt (modern A4 or 80mm thermal)
```

### Restaurant Checkout Flow
```
1. Select table from visual grid (status colors: available/occupied/reserved/cleaning)
2. Table marks as "occupied" automatically
3. Search/add items to cart
4. Full checkout flow (same as retail)
5. Sends order to kitchen via WebSocket
6. Table status updates
```

### Cart Features
| Feature | Detail |
|---------|--------|
| Quantity adjustment | +/- buttons per item |
| Remove item | ✕ button |
| Discount modal | Percent or fixed, live preview |
| Per-item tax | Auto-calculated from product tax rate or tax group |
| Customer credit | Shows balance, limit, remaining; warning if exceeded |
| Loyalty points | Redeem slider, auto-value based on tier rate |
| Split bill | Equal/by-items/custom-amount, per-person payment methods |
| Hold/Resume | Creates held sale, resumes with full cart state |
| Offline queue | IndexedDB fallback, auto-sync on reconnect |
| Error handling | Red error banner with message + Retry button on fetch failure |
| Empty state onboarding | "Start Selling" screen with Add Product + Quick-fill Demo Products buttons |

### Barcode Scanning
- Text input: search by barcode, SKU, or product name
- Camera scanner: html5-qrcode library, rear camera, configurable FPS
- Not found → "Quick Create" modal (name + price)
- Fallback color auto-generated from product name when no image

### Payment Verification at POS
- Bank transfer shows amber info box explaining proof upload
- After sale, PaymentVerification component shows upload button
- Upload proof image → `POST /sales/:id/upload-proof`
- Green confirmation after upload

### Key Files
- `apps/web/src/app/(dashboard)/pos/retail/page.tsx`
- `apps/web/src/app/(dashboard)/pos/restaurant/page.tsx`
- `apps/web/src/components/pos/PosCart.tsx`
- `apps/web/src/components/pos/CheckoutModal.tsx`
- `apps/web/src/components/pos/PaymentVerification.tsx`
- `apps/web/src/components/pos/SplitBillModal.tsx`
- `apps/web/src/lib/pos/usePOS.ts`

---

## 5. Products & Catalog

### Product Types
| Type | Description |
|------|-------------|
| Standard | Simple product with price and stock |
| Variant | Product with size/color variants (SKU, barcode, price adjustment) |
| Serialized | Individual serial number tracking |
| Kit / Assembly | Assembly of sub-components with BOM |
| Service | Labour/service without stock tracking |
| Raw Material | Ingredient for production |
| Digital | Digital goods (no stock) |

### Product Fields
- Name*, selling price*, cost price, SKU (auto: PRD-00001), barcode
- Category, brand, unit (with multiple UOMs), tax group
- Stock, low stock threshold, reorder settings (reorderLevel, targetStock, min/max qty, orderMultiple, preferredSupplier)
- Track stock toggle, taxable toggle
- Type selector grid, fallback color picker (10 colors)
- Tags (comma-separated for search)
- Image upload, modifier groups, recipe/BOM items
- Kitchen station assignment

### Barcode Lookup Flow
```
User scans/enters barcode in product form
  → GET /global-products/barcode/:barcode  (MasterProduct lookup)
  → Auto-fills: name, brand, category, image
  → Sets masterProductId (persistent link to master catalog)
  → Shows green success banner: "Found: Coca-Cola 500ml · Linked to Master Catalog"
```

### Batch Operations
- CSV Import (with template download, error reporting)
- Bulk price update (percentage/fixed, increase/decrease/set)
- Batch archive (soft delete)
- Batch delete (permanent)
- Batch barcode generation
- Batch barcode label printing (select products → print grid of Code 39 labels)

### Key Files
- `apps/web/src/app/(dashboard)/products/page.tsx` — Full CRUD + batch operations
- `apps/web/src/app/(dashboard)/products/[id]/page.tsx` — Product detail (stats, batches, movements)
- `apps/api/src/modules/products/` — Controller, service, DTOs
- `apps/api/src/modules/global-products/` — Master catalog controller

---

## 6. Inventory Management

Single-page hub at `/inventory` with 7 tabs:

### Stock Tab
- Search by name/SKU, status filter (All/Low/Out)
- Stat cards: Total Items, Low Stock, Out of Stock, Stock Value
- Table: Product, SKU, Category, Price, Stock, Status badge, Actions
- CSV export
- Adjust Stock modal (add/remove with movement recording)

### Transfers Tab
- Create transfer: product search, quantity, destination
- Accept: increments destination stock, records movement
- Cancel: restores source stock

### Batches Tab
- Create: product, batch number, quantity, cost price, expiry date
- Delete batch
- Used for expiry tracking and lot tracing

### Stock Counts Tab
- Create count: pre-populates all tracked products with expected quantities
- Real-time variance display (green/red)
- Complete: applies all variances to product stock
- View detail modal with item-level expected vs counted

### Wastage Tab
- Log wastage: searchable product selector, quantity, reason
- Records movement with type "wastage"
- Table with product, qty (red), reason, date

### Movements Tab
- Full audit trail: all stock changes with type, before/after qty, reference
- Filter by product, date range
- CSV export

### Expiring Tab
- Expired and soon-to-expire batches with countdown
- Configurable threshold (default 30 days)
- Notification bell alerts

### Key Files
- `apps/web/src/app/(dashboard)/inventory/page.tsx` — All 7 tabs
- `apps/api/src/modules/inventory/` — Controller + service (18 endpoints)

---

## 7. Purchasing & Suppliers

### Purchase Order Lifecycle
```
Draft → Sent → Partial → Received → Cancelled
```
- Create PO: supplier, items with qty + unit cost, tax, notes
- Auto-numbering: PO-00001
- Goods receipt: invoice fields, per-item received qty, cost allocation
- Direct receipt: receive without PO, searchable product selector
- Supplier returns: item-level, validates against received qty

### Purchase Requests
- Auto-generate from low stock (threshold-crossing rule)
- Manual "Auto Generate" button
- Grouped by preferred supplier
- Print/Download with package labels and instructions
- Convert to PO with price entry

### Supplier CRUD
- Name, phone, email, address, GST TIN
- Delivery fields: boatName, island, islandCode, contactNumber
- Search + pagination + delete confirmation

### Key Files
- `apps/web/src/app/(dashboard)/purchasing/page.tsx`
- `apps/web/src/app/(dashboard)/purchase-requests/page.tsx`
- `apps/web/src/app/(dashboard)/suppliers/page.tsx`
- `apps/api/src/modules/purchasing/`

---

## 8. Customers & CRM

### Customer Management
- Full CRUD: name, phone, email, address, GST TIN, credit limit, notes
- Customer groups with discount percentage
- Credit tracking: outstanding balance auto-updated on credit sales
- Receive payment against outstanding balance
- Credit statement: merged charges + payments with running balance
- Sales history per customer with date filter

### CRM Dashboard (`/crm`)
- Stat cards: Total Customers, New This Month, Active (30d), Inactive
- Monthly new customers chart (bar chart, last 6 months)
- Top 10 customers by spend (name, phone, total spent, visits, avg order, last visit)
- Customer groups distribution (bar chart with %)

### Key Files
- `apps/web/src/app/(dashboard)/customers/page.tsx`
- `apps/web/src/app/(dashboard)/customers/[id]/page.tsx`
- `apps/web/src/app/(dashboard)/crm/page.tsx`
- `apps/api/src/modules/customers/`

---

## 9. Sales History & Payments

### Sales History (`/sales`)
- Status filter tabs (completed, pending, held, refunded, pending_verification)
- Date range filter + method filter + text search (customer, user, note)
- Expandable items per sale
- Receipt reprint (modern A4 with GST, subtotal/tax/total breakdown)
- Item-level partial refund

### Payments Page (`/payments`)
- Full payment verification workflow for bank transfers
- Verify/reject with proof image review
- PDF export via hidden iframe print
- Excel export (CSV with BOM)
- Filter by method, status, date range

### Key Files
- `apps/web/src/app/(dashboard)/sales/page.tsx`
- `apps/web/src/app/(dashboard)/payments/page.tsx`
- `apps/api/src/modules/sales/`

---

## 10. Invoices & Quotations

### Invoices (`/invoices`)
- Create from scratch (product search, customer, due date) or from credit sales
- Status: draft → sent → paid (overdue detection)
- Professional A4 print with:
  - Logo + business details
  - Customer info + GST TIN
  - Items table with TAX markers
  - Subtotal/tax/total breakdown (3-column)
  - Amount in words (Rufiyaa/Laari)
  - QR code (real QR via qrcode library, configurable)
  - DRAFT watermark (configurable)
  - Public invoice view at `/public/invoice/[id]`

### Quotations (`/quotes`)
- Create with customer, items, expiry date, notes
- Edit drafts, status: draft → sent → accepted/rejected
- Convert to invoice
- Same A4 modern template as invoices (labeled "QUOTATION")
- New: public quote page at `/public/quote/[id]`, real QR code

### Shared Document Template
- `DOCUMENT_CSS` extracted to `lib/documentCss.ts`
- CSS custom properties: `--primary: #4F46E5`, `--muted`, `--border`, `--bg`
- system-ui font stack, A4 portrait @page, 6mm margins
- Print-optimized with compact sizes

### Key Files
- `apps/web/src/app/(dashboard)/invoices/page.tsx`
- `apps/web/src/app/(dashboard)/quotes/page.tsx`
- `apps/web/src/lib/documentCss.ts`
- `apps/web/src/lib/numberToWords.ts`
- `apps/api/src/modules/invoices/`
- `apps/api/src/modules/quotes/`

---

## 11. Expenses & Accounting

### Expenses (`/expenses`)
- Full CRUD: category, amount, date, description, notes
- Category breakdown bar chart with budget tracking
- Input GST tracking (gstAmount field)
- Date range filter
- Auto-posts journal entry (Dr Expense, Cr Cash/AR)

### Accounting (`/accounting`) — 3 Tabs

**Chart of Accounts:**
- Tree view with search
- CRUD: code, name, type (asset/liability/equity/income/expense)
- Parent-child hierarchy

**Journal Entries:**
- Double-entry with validation (debits = credits)
- Dynamic debit/credit lines
- Date, description, reference

**Financial Reports:**
- Income Statement (this month/this year)
- Balance Sheet (assets = liabilities + equity)

### Auto-Posting Rules
| Event | Debit | Credit |
|-------|-------|--------|
| Cash sale | Cash (1100) | Revenue (4100) |
| Credit sale | AR (1300) | Revenue (4100) |
| Customer payment | Cash (1100) | AR (1300) |
| Refund | Revenue (4100) | Cash/AR |
| Expense | Expense account | Cash/AR |
| Depreciation | Depreciation Expense | Accum. Depreciation |
| Disposal (gain) | Cash + Accum Dep | Asset + Gain |
| Disposal (loss) | Cash + Accum Dep + Loss | Asset |

### Key Files
- `apps/web/src/app/(dashboard)/expenses/page.tsx`
- `apps/web/src/app/(dashboard)/accounting/page.tsx`
- `apps/api/src/modules/expenses/`
- `apps/api/src/modules/accounting/`

---

## 12. Fixed Assets

MIRA-compliant asset lifecycle management.

### Asset Categories (Seeded)
| Code | Name | MIRA Class | Rate |
|------|------|------------|------|
| BUILD | Buildings | building | 4% |
| FURN | Furniture & Fittings | furniture | 10% |
| OFFICEQ | Office Equipment | office_equipment | 20% |
| COMP | Computers | computer_software | 33.33% |
| VEH | Vehicles | motor_vehicle | 20% |
| MACH | Machinery | other | 10% |
| SOFT | Software | computer_software | 33.33% |
| LEASE | Leasehold Improvements | building | 4% |

### Asset Lifecycle
```
Create → auto-code AST-YYYY-00001
  → Select category (pre-fills MIRA class & rate)
  → Option: low-value immediate deduction (threshold configurable)
  → Monthly depreciation (batch or per-asset, auto-posts journal entry)
  → Tax year-end → Capital Allowance schedule
  → Disposal → record proceeds, auto gain/loss, auto-post journal entry
  → Transfer, maintenance, document upload throughout lifecycle
```

### Asset Detail (6 Tabs)
Details, Depreciation History, Capital Allowance, Documents, Transfers, Maintenance

### Accounting Separation
- Accounting: `accountingAccumulatedDepreciation`, `accountingNetBookValue`
- Tax: `taxWrittenDownValue`, `taxCapitalAllowanceClaimed`
- Never mix depreciation with capital allowance

### Key Files
- `apps/web/src/app/(dashboard)/fixed-assets/` — Register, detail, report, categories
- `apps/api/src/modules/fixed-assets/` — Full module with disposal, transfers, maintenance

---

## 13. Reports

### Reports Page (`/reports`) — 7 Tabs

**Overview:** Revenue, credit sales, expenses, profit, totals
**Sales:** Daily revenue/credit stacked chart, taxable/non-taxable chart, daily table
**Products:** Top selling products with revenue bars
**Tax:** GST summary (output GST on sales - input GST on expenses = net payable)
**Payment Methods:** Method breakdown with % bars
**Cash Flow:** Inflow/outflow chart, itemized lists
**Staff:** Sales by user, avg order, transaction count

All tabs support date range filtering + CSV/XLSX export.

### Key Files
- `apps/web/src/app/(dashboard)/reports/page.tsx`
- `apps/api/src/modules/sales/sales.service.ts` — Report queries

---

## 14. Kitchen Display

### Kanban Board
```
New Orders (blue) → Preparing (yellow) → Ready to Serve (green) → Served (slate) → Cancelled (red)
```

### Features
- **Audio alerts:** Web Audio API chime on new orders (toggleable 🔊/🔇)
- **Urgent pulse:** `animate-pulse` CSS on urgent priority badges
- **Station tabs:** Color-coded, show active order count + pulsing red dot for new
- **Order cards:** Table name, station badge, items (parsed JSON), notes, timer bar, assigned chef
- **Timer bar:** Progress bar (green→orange→red), elapsed vs estimated time
- **Priority system:** Low/Normal/High/Urgent with icons, inline quick-set
- **WebSocket:** Real-time updates (`kitchen:new`, `kitchen:updated`)
- **Auto-refresh:** Polls every 10s + 1s timer re-render
- **Cancelled column:** Limited to last 5, "+N more" shown if exceeded
- **Station management:** Modal with list, edit, delete (unlinks orders/products)
- **Actions:** Advance status, assign chef (free-text), send back, cancel, set priority

### Auto-Routing
- Products assigned to stations via `Product.stationId`
- On sale completion → items grouped by station → one KitchenOrder per station
- Respects `autoRouteToStation` setting (configurable in Settings → Restaurant)
- Unassigned items go to a single order with no station

### Key Files
- `apps/web/src/app/(dashboard)/kitchen/page.tsx`
- `apps/api/src/modules/kitchen/` — Controller + service
- `apps/api/src/modules/sales/sales.service.ts` — Auto-creation on sale

---

## 15. Tables & Reservations

### Tables (`/tables`)
- Visual grid by section with status colors
- Section/status filter
- CRUD: name, seats, section, position
- Detail modal: status change, merge/split/transfer, waiter assignment, QR code generation
- Table occupies on restaurant POS selection

### Reservations (`/reservations`)
- CRUD: customer name, phone, guest count, date, time, table assignment, notes
- Status: confirmed → seated → completed → cancelled
- Date filter, inline status change buttons
- Table assignment dropdown in form

### Key Files
- `apps/web/src/app/(dashboard)/tables/page.tsx`
- `apps/web/src/app/(dashboard)/reservations/page.tsx`
- `apps/api/src/modules/tables/`
- `apps/api/src/modules/reservations/`

---

## 16. Cash Register

### Register Sessions
- Open: denomination grid with configurable bill/coin values, auto-calculates opening cash
- Close: denomination grid with opening as reference, auto-calculates:
  - Expected cash (opening + cash sales + pickups - drops - expenses)
  - Counted cash (from closing denominations)
  - Variance display with notes
- Cash events: Drop, Pickup, Expense, No Sale — amount + reason
- Session history: opened/closed, opening/expected/closing/variance
- Cash payments blocked when register is closed
- Refund/void auto-reverse cash from register

### Session Detail Modal
- Summary cards, variance display
- Opening/closing denomination breakdowns
- All cash events with type icons
- Linked sales with ID, payment method, time, total
- Print session report (A4 formatted)

### Key Files
- `apps/web/src/app/(dashboard)/register-sessions/page.tsx`
- `apps/api/src/modules/register/`

---

## 17. Loyalty System

### Tiers
- CRUD: name, minPoints, discount %, points multiplier, redeem rate
- Seeded configurable via `/loyalty`

### Points Earning
- Auto-earned on completed sales: `points = total × tier.multiplier`
- Reversed on refund (proportional)

### Points Redemption at POS
- Select customer → shows points balance
- Redeem slider in cart → `redeemValue = points / tier.redeemRate`
- Applied as discount: `grandTotal = subtotal + tax - discount - redeemValue`
- Points deducted after successful sale

### Key Files
- `apps/web/src/app/(dashboard)/loyalty/page.tsx`
- `apps/web/src/lib/pos/usePOS.ts` — Redemption logic
- `apps/api/src/modules/loyalty/` — Tiers, transactions, earning

---

## 18. Email & Notifications

### Email Architecture
```
System Mailer (.env)                    Per-Tenant Mailer (Settings)
┌───────────────────────┐               ┌──────────────────────────┐
│ SMTP_HOST / USER /    │               │ TenantSettings.smtpHost  │
│ PASS / FROM           │               │ smtpPort / smtpUser /    │
│                       │               │ smtpPass / smtpFrom      │
│ Registration emails   │               │                          │
│ Verification emails   │               │ Invoices, quotations,    │
└───────────────────────┘               │ documents to customers   │
                                        └──────────────────────────┘
```

### MailService (`common/mail.service.ts`)
- `sendMail(to, subject, html, tenantId?)` — Sends via system or per-tenant SMTP
- `sendTestEmail(to, config)` — Tests SMTP config before saving
- `sendWelcomeWithVerification(to, name, storeId, storeName, verificationLink)` — Combined welcome + verification email
- Fire-and-forget: doesn't block registration if SMTP is offline

### Welcome Email Template
- Indigo header "Welcome to InphiOne"
- Store ID prominently displayed in box
- Verification link button
- Clean HTML with dark mode support (prefers-color-scheme)

### SMTP Settings (Settings → Email tab)
- Host, Port, Username, Password, From Address
- "Send Test Email" button (uses form values before saving)
- Info box: system mailer is for registration, tenant mailer for documents

### In-App Notifications
- Notifications bell in dashboard header
- Types: low_stock, payment_pending, sale_completed, kitchen_delay, etc.
- Unread count badge, dropdown with mark-as-read
- Created during: sale completion, bank transfer, low stock, expiry alerts

### Key Files
- `apps/api/src/common/mail.service.ts` — Mail sending
- `apps/web/src/app/(dashboard)/settings/page.tsx` — Email tab
- `apps/web/src/components/ImpersonationBanner.tsx`
- `apps/api/src/modules/notifications/`

---

## 19. Public / Customer-Facing

| Page | Route | Description |
|------|-------|-------------|
| Invoice View | `/public/invoice/:id` | Styled invoice with logo, business details, items, totals, print button |
| Quote View | `/public/quote/:id` | Same as invoice, labeled "QUOTATION" |
| Receipt View | `/public/receipt/:slug` | Modern A4 receipt with business details, items, subtotal/tax/total |
| QR Menu | `/menu/:slug/:tableHash` | Restaurant menu with categories, modifiers, cart, submit order |
| Delivery Order | `/order/:slug` | Menu with delivery form (name, phone, address), cart, place order |
| Customer Display | `/customer-display.html?token=xxx` | Real-time cart broadcast via WebSocket with dark/light toggle |

### Public Pages Features
- **QR Menu:** Category filter, product search, modifier selections, cart review, customer name + notes, order submission
- **Delivery Order:** Same menu UI + mandatory delivery details, delivery fee calculation (max(10, 5% of subtotal)), order submission
- **Customer Display:** Indigo theme, dark/light toggle, real-time cart items, payment complete screen with SVG checkmark, WebSocket connection status

### Key Files
- `apps/web/src/app/public/` — Invoice, quote, receipt pages
- `apps/web/src/app/menu/[slug]/[tableHash]/page.tsx` — QR menu
- `apps/web/src/app/order/[slug]/page.tsx` — Delivery ordering
- `apps/api/public/customer-display.html` — Customer display
- `apps/api/src/modules/public/` — Public API endpoints

---

## 20. Offline & PWA

### Offline Infrastructure
- **IndexedDB** (`localDB`): caches products, customers, categories, modifierGroups, settings
- **SyncEngine**: 30s interval + online/focus events
  - Push: posts pending sales from queue
  - Pull: caches latest products, customers, categories, modifier groups, settings
- **Online/offline indicator**: `useOnlineStatus` hook using `navigator.onLine`
- **Pending sync count**: shown in dashboard header, polls every 10s

### PWA
- **Manifest**: theme_color #4F46E5, background #F8FAFC, standalone display, SVG icon
- **Service Worker**: network-first for API routes, cache-first for static assets
  - Offline navigation → `/offline` fallback page
  - Cache management with versioned CACHE_NAME
  - Active clean of old caches on activate
- **Install prompt**: `beforeinstallprompt` handler stored in state, manual trigger button
- **Dark mode**: toggled via header button, persisted in localStorage, respects system preference

### Key Files
- `apps/web/src/lib/db.ts` — IndexedDB wrapper
- `apps/web/src/lib/sync.ts` — SyncEngine
- `apps/web/public/sw.js` — Service worker
- `apps/web/public/manifest.json` — PWA manifest
- `apps/web/src/app/offline/page.tsx` — Offline fallback

---

## 21. User Interface

### Sidebar Navigation
6 collapsible sections with localStorage persistence:
- **SALES:** POS, Sales History, Invoices, Quotes, Payments
- **OPERATIONS:** Table Layout, Kitchen, Reservations, QR Orders, Delivery, Waiters, Register
- **INVENTORY & SUPPLY:** Products, Categories, Global Catalog, Inventory, Stock Alerts, Ingredients, Purchasing, Purchase Requests, Suppliers
- **CUSTOMERS:** Customers, CRM, Loyalty
- **FINANCE:** Expenses, Accounting, Fixed Assets, Reports
- **SYSTEM:** Settings, Profile, Users, Audit Logs

- Items filtered by: business mode, enabled modules, user permissions
- Collapsible sidebar (icon-only mode), collapsible sections
- Dashboard item pinned at top

### Mobile Responsiveness
- Sidebar: fixed on mobile (slide-in/out), relative on desktop
- Backdrop overlay when sidebar open on mobile
- POS: flex-col on mobile, flex-row on desktop
- PosCart: full width on mobile, fixed width on desktop
- Product grid: responsive columns (2→3→4→5 on larger screens)
- Tables: horizontal scroll on mobile

### Keyboard Shortcuts
| Key | Action |
|-----|--------|
| `?` | Show shortcuts modal |
| `Ctrl+K` / `⌘K` | Command palette |
| `Escape` | Close modals |

### Command Palette
Ctrl+K accessible, search across all routes with section grouping:
- Navigation, SALES, OPERATIONS, INVENTORY & SUPPLY, FINANCE, SYSTEM
- Section names match sidebar sections

### Dark Mode
- Toggle button in dashboard header
- Persisted in localStorage (`theme` key)
- Respects system preference on first visit
- CSS variable approach in `globals.css`:
  - `--bg-page`, `--bg-card`, `--text-primary`, `--text-muted`, `--border`
  - Overrides for `bg-white`, `bg-slate-50`, text colors, border colors, inputs
  - Card shadow radius for dark mode

### Toggle Component
- Reusable `Toggle.tsx` component used across all permission editors and module toggles
- iOS-style switch: 44×24px track, 20×20px knob, `left-[22px]`/`left-0.5` positioning
- Uses `absolute` positioning instead of `translate` to avoid subpixel clipping
- Accessible: `aria-pressed`, `focus:ring-2 focus:ring-indigo-500`
- Cards use `flex items-center justify-between gap-4` layout to prevent text/toggle overlap
- Long labels handled with `flex-1 min-w-0 truncate`

### Font Size & Typography
- Base font: `html { font-size: 15px }` (reduced from browser default 16px for compact density)
- Font family: `Inter, system-ui, -apple-system, sans-serif`
- Desktop ≥1280px: body drops to `14.0625px` for tighter data density
- Responsive overrides for mobile (`text-2xl` → `1.25rem`, `text-3xl` → `1.5rem`)

### Loading States
- All pages show loading spinners/text while fetching
- Error states handled via `.catch(() => {}` (swallowed) or toast notifications
- Empty states shown with helpful messages
- Auth check before rendering dashboard (redirects to login if no token)

### Notifications
- Bell icon with unread count badge
- Dropdown with scrollable list
- Types: low_stock (📦), payment_pending (💳), kitchen_delay (👨‍🍳), info (🔔)
- Click to mark as read, link to relevant page
- Polled + event-driven updates

---

## 22. Security & Permissions

### Permission System
12 granular permissions with role-based defaults and per-user overrides:

| Key | Label | Default Roles |
|-----|-------|---------------|
| `can_refund` | Refund Sales | admin, owner, manager, supervisor |
| `can_void` | Void Sales | admin, owner, manager, supervisor |
| `can_discount` | Apply Discounts | admin, owner, manager, supervisor, cashier |
| `can_edit_price` | Edit Prices | admin, owner |
| `can_view_reports` | View Reports | admin, owner, manager, supervisor, accountant, auditor |
| `can_adjust_inventory` | Adjust Inventory | admin, owner, manager, inventory_staff |
| `can_verify_payments` | Verify Payments | admin, owner, manager |
| `can_manage_users` | Manage Users | admin, owner |
| `can_manage_settings` | Manage Settings | admin, owner |
| `can_view_accounting` | View Accounting | admin, owner, manager, accountant, auditor |
| `can_manage_global_catalog` | Manage Global Catalog | admin |
| `can_manage_platform` | Manage Platform | platform_admin |

### Roles (11)
```
platform_admin  → all 12 permissions
administrator   → 11 (all except platform)
owner           → 10 (all except global_catalog + platform)
manager         → 7 (refund, void, discount, reports, inventory, verify, accounting)
supervisor      → 4 (refund, void, discount, reports)
cashier         → 1 (discount)
accountant      → 2 (reports, accounting)
inventory_staff → 1 (adjust_inventory)
waiter          → 0
kitchen_staff   → 0
auditor         → 2 (reports, accounting)
```

### Tenant-Level Role Override
Settings → Roles tab allows business managers to override default permissions per role using toggle switches. Stored as JSON in `TenantSettings.rolePermissions`.

### Role-Based Login Redirect
```
platform_admin → /admin
owner/manager  → /dashboard
cashier/waiter → /pos
```

### API Security Layers
1. **JWT Authentication** — Bearer token, 24h expiry
2. **TenantGuard** — Scopes all queries to `tenantId` from JWT; skipped for platform_admin
3. **RolesGuard** — Checks @Permissions() decorators against user's effective permissions; platform_admin bypasses all checks
4. **ValidationPipe** — `whitelist: true`, `forbidNonWhitelisted: true`
5. **Active check** — Suspended users blocked at guard level

### Key Files
- `apps/api/src/common/permissions.ts` — Constants + defaults
- `apps/api/src/common/roles.guard.ts` — Permission enforcement
- `apps/api/src/common/tenant.guard.ts` — Tenant isolation
- `apps/web/src/app/(dashboard)/settings/page.tsx` — Roles tab
- `apps/web/src/app/(dashboard)/users/page.tsx` — User permission editor
- `apps/web/src/app/(dashboard)/layout.tsx` — Sidebar gating

---

## Development Notes

### Build Commands
```bash
# API
cd apps/api && npx nest build        # Compile TypeScript
npx prisma db push                    # Sync schema to database
npx prisma generate                   # Regenerate Prisma client
npx jest                              # Run 31 unit tests

# Web
cd apps/web && npx tsc --noEmit       # TypeScript check
npx next build                        # Production build (48 routes)
```

### Database Schema
48 models in `prisma/schema.prisma`. Key models:
- **Tenant** — Multi-tenant root with plan, status, modules, expiryDate
- **Plan** — Subscription plans with user/outlet limits, module access
- **User** — With emailVerified, verificationToken, role, permissions JSON
- **Sale** — With receiptSlug, verificationStatus, proofImage, sessionId
- **MasterProduct** — Shared catalog (renamed from GlobalProduct)
- **TenantProductOverride** — Per-tenant price/barcode overrides
- **PlatformAuditLog** — Platform-wide action audit trail
- **TenantMetric** — Historical tenant snapshots

### Currency System
- Tenant's `currency` setting (default MVR) cached in localStorage via `setCurrency()`
- `formatCurrency(amount)` utility reads from cache, returns formatted string
- Backend notification strings also use tenant's currency setting
- Remaining hardcoded `"MVR"` in accounting, customers, fixed-assets pages (cosmetic only)

### Key Environment Variables
```env
DATABASE_URL="postgresql://..."
JWT_SECRET="your-secret"
PORT=4000
FRONTEND_URL="http://localhost:3000"
SMTP_HOST=""                    # System mailer SMTP
SMTP_PORT=587
SMTP_USER=""
SMTP_PASS=""
MAIL_FROM="noreply@inphione.com"
```
