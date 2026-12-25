# Asset Management Module — Final Plan

## Overview
Fixed Asset Management module compliant with Maldives Income Tax regulations. Supports both accounting depreciation (financial statements) and MIRA capital allowance (tax computation) as entirely separate calculations stored separately.

## Foundational Rules
1. NEVER mix accounting depreciation with tax capital allowance — store as separate fields
2. Asset Categories are a master table — never hardcode categories or rates
3. tenantId on every table — multi-company ready from day one
4. Excel (.xlsx) export is required — CSV alone is insufficient
5. Configurable asset number prefix: AST-{YEAR}-{SEQUENCE}

---

## 1. Prisma Models

### AssetCategory (Master — seeded but user-managed)
id, tenantId, code, name, defaultUsefulLifeYears, defaultDepreciationMethod (straight-line|declining), miraAssetClass, capitalAllowanceRate, isActive

Seeded examples:
- BUILD | Buildings | 40 yrs | SL | building | 4%
- FURN | Furniture & Fixtures | 10 yrs | SL | furniture | 10%
- OFFICEQ | Office Equipment | 5 yrs | SL | office_equipment | 20%
- COMP | Computers | 3 yrs | SL | computer_software | 33.33%
- VEH | Vehicles | 5 yrs | SL | motor_vehicle | 20%
- MACH | Machinery | 10 yrs | SL | other | 10%
- SOFT | Software | 3 yrs | SL | computer_software | 33.33%
- LEASE | Leasehold Improvements | 5 yrs | SL | building | 4%

### FixedAsset
id, tenantId, assetCode (AST-2026-00001), assetTag?, name, description?, categoryId?, purchaseDate, supplierName?, invoiceRef?, location?, department?, cost, salvageValue, usefulLifeYears, depreciationMethod, 
  — Accounting fields —
  accountingAccumulatedDepreciation (Float @default(0)),
  accountingNetBookValue (Float),
  — Tax fields (MIRA) —
  miraAssetClass?, capitalAllowanceRate?, taxWrittenDownValue?, taxCapitalAllowanceClaimed (Float @default(0)),
  — Status —
  status (active|disposed|fully_expensed),
  disposalDate?, disposalReason? (sold|scrapped|lost|destroyed|donated|transferred_out),
  disposalValue?, disposalReference?, disposalGainLoss?, approvedBy?,
  — Low-value —
  lowValueTreatment (Boolean @default(false)),
  lowValueImmediateDeduction (Boolean @default(false)),
  createdAt, updatedAt

Relations: tenant, category, documents, allowances, transfers, maintenance, depreciationHistory

### AssetDocument
id, assetId, fileName, fileUrl, documentType (invoice|warranty|quotation|photo|service_record|disposal_approval), createdAt

### AssetCapitalAllowance
id, assetId, taxYear (Int), openingValue, allowanceRate, allowanceAmount, closingValue
@@unique([assetId, taxYear])

### AssetDepreciationHistory
id, assetId, periodDate (DateTime), amount (Float), journalEntryId? (String?), createdAt
@@unique([assetId, periodDate]) — prevents duplicate runs for same period

### AssetTransfer
id, assetId, fromLocation, toLocation, transferDate, notes, createdAt

### AssetMaintenance
id, assetId, serviceDate, vendor, description, cost, attachmentId? (String?), createdAt

---

## 2. Settings (Accounting > Asset Management)

Configurable in Settings:
- Asset Number Prefix: AST (default)
- Next Asset Number: 1 (auto-increments)
- Low Value Asset Threshold: 5000 (default)
- Default Depreciation Frequency: monthly

---

## 3. Chart of Accounts Seed

Add alongside existing accounts:

| Code | Name | Type |
|------|------|------|
| 1500 | Fixed Assets (Cost) | asset |
| 1501 | Accumulated Depreciation | asset (contra) |
| 5700 | Depreciation Expense | expense |
| 8100 | Gain on Disposal | income |
| 8200 | Loss on Disposal | expense |

---

## 4. Backend — Module Structure

apps/api/src/modules/fixed-assets/
  fixed-assets.module.ts
  fixed-assets.controller.ts
  fixed-assets.service.ts
  depreciation.service.ts
  capital-allowance.service.ts
  disposal.service.ts
  transfer.service.ts
  maintenance.service.ts
  dto/

### Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| CRUD | /asset-categories | Manage categories |
| GET | /fixed-assets | List with search/filter/pagination |
| GET | /fixed-assets/:id | Detail with all relations |
| POST | /fixed-assets | Create (auto assetCode, compute NBV) |
| PUT | /fixed-assets/:id | Update |
| DELETE | /fixed-assets/:id | Soft-delete or block if has history |
| POST | /fixed-assets/:id/documents | Upload (public/uploads/asset-documents/) |
| DELETE | /fixed-assets/:id/documents/:docId | Remove |
| POST | /fixed-assets/:id/dispose | Full disposal: reason, ref, approve, compute gain/loss |
| POST | /fixed-assets/batch-depreciate | Batch — runs depreciation for all eligible active assets |
| POST | /fixed-assets/:id/depreciate | Per-asset recalculation |
| POST | /fixed-assets/batch-allowance | Batch — generate capital allowance for a tax year |
| GET | /fixed-assets/:id/allowance-schedule | Return allowance by year |
| CRUD | /fixed-assets/:id/transfers | Asset transfers |
| CRUD | /fixed-assets/:id/maintenance | Service/maintenance records |
| GET | /fixed-assets/report/register | Asset Register Report (Excel + CSV + PDF) |

---

## 5. Key Business Logic

### Auto-Numbering
Format: {PREFIX}-{YEAR}-{SEQUENCE} (e.g. AST-2026-00001)
Configurable prefix in Settings. Year extracted from creation date. Sequence auto-increments per tenant.

### Accounting Depreciation
Stored entirely separately from tax values.
Straight-line: (cost - salvageValue) / usefulLifeYears / 12 per month
Declining balance: accountingNetBookValue * (1/usefulLifeYears * 2) / 12
Posts: Dr 5700, Cr 1501
Records in AssetDepreciationHistory — prevents duplicates for same period

### MIRA Capital Allowance
Computed from taxWrittenDownValue (not accounting NBV).
allowance = openingTaxWdv * capitalAllowanceRate / 100
Stores each year in AssetCapitalAllowance
taxCapitalAllowanceClaimed accumulates

### Disposal
Requires: reason (sold|scrapped|lost|destroyed|donated|transferred_out), reference, approvedBy
Journal: Dr Cash (proceeds), Dr Accum Dep (accounting), Cr Fixed Asset (cost), Cr/Gain Dr/Loss on Disposal
MIRA: balancing allowance (if sale price < tax WDV) or balancing charge (if sale price > tax WDV)

### Low-Value Asset (cost <= threshold)
On create: prompt "Immediately deduct for tax purposes?"
If Yes: Dr Depreciation Expense (full cost), Cr Fixed Asset account
status = fully_expensed, lowValueImmediateDeduction = true
Asset remains visible in register for audit trail

### Transfers
Records movement between locations/departments.
fromLocation, toLocation, transferDate, notes — keeps audit trail.

### Maintenance
Service records per asset: date, vendor, description, cost, optional attachment.

---

## 6. Frontend — Pages

### /fixed-assets — Asset Register
Table: Code, Name, Category, Purchase Date, Cost, Accounting NBV, Tax WDV, Status
Search by name/code/tag, filter by status/category
Action buttons: "Run Monthly Depreciation" (batch), "Generate Capital Allowance" (batch), "Export Register" (Excel/CSV)
"+ Add Asset" button

### /fixed-assets/[id] — Asset Detail
Tabs:
  1. Details — All fields, status badge (active/disposed/fully_expensed)
  2. Depreciation — History table + "Run Depreciation" per-asset button
  3. Capital Allowance — Yearly schedule table + "Generate for Year" button
  4. Documents — Upload/list/delete (with document type tags)
  5. Transfers — Transfer history + "Record Transfer" button
  6. Maintenance — Service records + "Add Service" button

### /fixed-assets/new (or modal) — Add Asset
Full form with category selector, MIRA class auto-fill, low-value prompt

### /fixed-assets/categories — Category Management
Table: Code, Name, Useful Life, Method, MIRA Class, Rate, Active status
Add/Edit/Delete/Toggle active

### /fixed-assets/reports/register — Asset Register Report
Full register with export to Excel (.xlsx), CSV, PDF
Columns: Code, Name, Purchase Date, Cost, Accum Dep, NBV, Tax WDV, Status

### Settings UI
Settings > Accounting > Asset Management section:
- Asset Number Prefix: [AST]
- Next Asset Number: [1]
- Low Value Threshold: [5000]
- Default Depreciation Frequency: [monthly]

### Sidebar
FINANCE > Fixed Assets (gated by "AssetManagement" module)

---

## 7. Implementation Order

### Phase 1 — Core (Mandatory before any other phase)
| # | Task | Days |
|---|------|------|
| 1 | Prisma models + db push | 0.5 |
| 2 | Seed chart of accounts | 0.5 |
| 3 | Asset Categories CRUD (backend + frontend) | 1 |
| 4 | FixedAsset CRUD with auto-numbering | 2 |
| 5 | Asset Register list page with search/filter | 1 |
| 6 | Add/Edit Asset form with category selector + MIRA class | 1.5 |
| 7 | Asset Register Excel/CSV/PDF export | 1 |
| 8 | Asset Detail page (basic) | 0.5 |
| **Phase 1 total** | | **~8 days** |

### Phase 2 — Depreciation
| # | Task | Days |
|---|------|------|
| 9 | Batch depreciation engine + history | 1.5 |
| 10 | Per-asset depreciation recalculation | 0.5 |
| 11 | Journal entry auto-posting | 0.5 |
| 12 | Depreciation tab on detail page | 1 |
| **Phase 2 total** | | **~3.5 days** |

### Phase 3 — MIRA Capital Allowance
| # | Task | Days |
|---|------|------|
| 13 | Capital allowance batch generation | 1 |
| 14 | Allowance schedule tab on detail page | 0.5 |
| **Phase 3 total** | | **~1.5 days** |

### Phase 4 — Disposal, Transfers, Maintenance
| # | Task | Days |
|---|------|------|
| 15 | Disposal workflow (reason, reference, approve) | 1.5 |
| 16 | Transfer records + UI | 1 |
| 17 | Maintenance records + UI | 1 |
| **Phase 4 total** | | **~3.5 days** |

### Phase 5 — Settings, Polishing
| # | Task | Days |
|---|------|------|
| 18 | Settings UI (prefix, threshold, etc.) | 0.5 |
| 19 | Sidebar, module gating, CommandPalette | 0.5 |
| 20 | Low-value asset prompt + auto-deduct | 0.5 |
| **Phase 5 total** | | **~1.5 days** |

### Grand Total: ~18 days
