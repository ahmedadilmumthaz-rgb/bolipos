# BoliPOS User Guide — Maintenance Checklist

The in-app user guide lives at `/guide` (tenant dashboard sidebar → **HELP → User Guide**).

Files:
- `apps/web/src/app/(dashboard)/guide/guideContent.ts` — all guide writing, versions, changelog and screenshots references.
- `apps/web/src/app/(dashboard)/guide/page.tsx` — guide layout, search, table of contents and lightbox.
- `apps/web/public/guide/` — screenshots embedded in the guide.

## Rule: every feature change updates the guide

Whenever a feature is added, removed or changed (labels, flows, shortcuts, permissions, payments, settings, etc.):

1. **Update the relevant guide section** in `guideContent.ts` (`GUIDE_SECTIONS`).
   - Keep the same logical flow: Getting Started → Catalogue/Stock → Selling → Customers/Growth → Finance/Admin.
   - Use short step titles and clear “how to” instructions.
   - Update `tips`, `links` and `summary` if behavior changed.
2. **Add a changelog entry** at the top of `GUIDE_CHANGELOG` with today's date, a short title and a concise description of the change.
3. **Bump the guide version and date**:
   - `GUIDE_VERSION` (format `YYYY.MM` or increment suffix)
   - `GUIDE_UPDATED` (human date)
4. **Update screenshots** when a screen's layout visibly changes:
   - Capture the page at ~1200px wide with the trial banner hidden.
   - Save as PNG in `apps/web/public/guide/` using the existing file name or add a new file and reference it in `images` for the section.
   - Keep captions clear and describe what the user should notice.
5. **Verify**:
   - `npx tsc --noEmit -p tsconfig.json`
   - `npm run build`
   - Open `/guide`, test search, table of contents, lightbox and print layout.

## Section ownership map

| Area changed | Guide section(s) to update |
| --- | --- |
| Login, Executive dashboard, setup checklist | `getting-started`, `analytics` |
| Products, barcode scanning, selling units, variants | `products` |
| POS layouts, Product-card POS | `pos-views`, `pos-selling` |
| Invoice/table POS, held-sale tabs, references, shortcuts | `pos-invoice`, `shortcuts` |
| Payments, bank transfers, register | `payments`, `sales-history` |
| Customers, credit, loyalty, quick-add | `customers` |
| Inventory, transfers, ingredients/production | `inventory` |
| Purchasing, receiving, supplier invoices/payments/portal | `purchasing` |
| Tables, kitchen, reservations, QR, delivery | `operations`, `online-ordering` |
| Analytics / Reports | `analytics` |
| Finance, expenses, assets, reports | `finance` |
| Any settings screen | `settings` |
| Users, roles, audit, billing, backups | `team` |
| Offline/PWA | `offline` |
| BoliPOS logo, branding, email templates | `getting-started` / `changelog` |
| New feature not covered above | Add a new section in the best matching group |

## Documentation style

- Write for shop owners and cashiers, not developers.
- Prefer “Open X → click Y → do Z” phrasing.
- Mention exact labels shown in the UI.
- Warn about permissions or prerequisites (for example: register must be open for cash sales, camera requires HTTPS, analytics requires Cafe/Restaurant/Hybrid + `can_view_reports`).
- Keep screenshots current so the guide remains a reliable visual reference.
