import { randomUUID } from "crypto";

/**
 * Existing numbering sources used to seed a new DocumentSequence safely when
 * historical records already exist (backward compatibility on migration).
 */
const EXISTING_SOURCES: Record<string, { table: string; column: string }> = {
  purchase_request: { table: "PurchaseRequest", column: "prNumber" },
  purchase_order: { table: "PurchaseOrder", column: "poNumber" },
  rfq: { table: "RequestForQuote", column: "rfqNumber" },
  goods_receipt: { table: "GoodsReceipt", column: "receiptNumber" },
  supplier_return: { table: "SupplierReturn", column: "returnNumber" },
  supplier_credit_note: { table: "SupplierCreditNote", column: "creditNoteNumber" },
  purchase_payment: { table: "PurchaseOrderPayment", column: "paymentNumber" },
  shipment: { table: "SupplierDelivery", column: "shipmentRef" },
};

function maxTrailingNumber(values: (string | null | undefined)[]): number {
  let max = 0;
  for (const raw of values) {
    if (!raw) continue;
    const m = /(\d+)\s*$/.exec(String(raw));
    if (m) max = Math.max(max, parseInt(m[1], 10) || 0);
  }
  return max;
}

/**
 * Concurrency-safe document numbering backed by the DocumentSequence table.
 * Uses an atomic INSERT ... ON CONFLICT ... DO UPDATE ... RETURNING so two
 * concurrent requests can never receive the same number. On first use for a
 * tenant/document type, existing legacy document numbers are inspected so a
 * new sequence never collides with historical records.
 */
export async function nextDocumentNumber(
  tx: any,
  tenantId: string,
  outletId: string | null | undefined,
  key: string,
  prefix: string,
  pad = 5,
): Promise<string> {
  const outletKey = outletId || "";
  const existingSeq = await tx.documentSequence.findUnique({
    where: { tenantId_outletId_key: { tenantId, outletId: outletKey, key } },
    select: { id: true },
  });

  let startNext = 2;
  if (!existingSeq) {
    const source = EXISTING_SOURCES[key];
    if (source) {
      try {
        const rows: { value: string | null }[] = await tx.$queryRawUnsafe(
          `SELECT "${source.column}" AS value FROM "${source.table}" WHERE "${source.column}" IS NOT NULL`,
        );
        startNext = maxTrailingNumber(rows.map((r) => r.value)) + 2;
      } catch {
        startNext = 2;
      }
    }
  }

  const rows = await tx.$queryRaw<{ nextValue: number }[]>`
    INSERT INTO "DocumentSequence" ("id", "tenantId", "outletId", "key", "nextValue")
    VALUES (${randomUUID()}, ${tenantId}, ${outletKey}, ${key}, ${startNext})
    ON CONFLICT ("tenantId", "outletId", "key")
    DO UPDATE SET "nextValue" = "DocumentSequence"."nextValue" + 1
    RETURNING "nextValue"
  `;
  const allocated = (Number(rows?.[0]?.nextValue) || startNext) - 1;
  return `${prefix}-${String(allocated).padStart(pad, "0")}`;
}
