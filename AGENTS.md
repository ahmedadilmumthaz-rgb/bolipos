# BoliPOS repository notes

## In-app user guide

The tenant-facing user guide is at `/guide` (sidebar: **HELP → User Guide**).

- Guide content: `apps/web/src/app/(dashboard)/guide/guideContent.ts`
- Guide UI: `apps/web/src/app/(dashboard)/guide/page.tsx`
- Guide screenshots: `apps/web/public/guide/`
- Maintenance checklist: `docs/USER_GUIDE_MAINTENANCE.md`

**Whenever you add, change or remove a user-facing feature, you must update the guide:**
1. Edit the relevant section(s) in `guideContent.ts`.
2. Add a new entry at the top of `GUIDE_CHANGELOG`.
3. Bump `GUIDE_UPDATED` and `GUIDE_VERSION`.
4. Replace/add screenshots in `apps/web/public/guide/` when a screen visibly changes.
