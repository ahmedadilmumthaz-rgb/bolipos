"use client";

import { useEffect, useMemo, useState } from "react";
import { Camera } from "lucide-react";
import { api, uploadFile } from "@/lib/api";
import { useToast } from "@/components/Toast";
import { Button, Input, Label, Modal } from "@/components/ui";
import BarcodeScannerModal from "@/components/BarcodeScannerModal";
import { formatCurrency } from "@/lib/currency";

interface ProductOption {
  id: string; name: string; sku?: string | null; barcode?: string | null;
  unit?: { id?: string; name?: string } | null;
  units?: { id: string; name: string; scale: number }[];
  sellingPrice?: number; costPrice?: number;
}
interface NewProductForm {
  name: string; sku: string; barcode: string; categoryId: string; brandId: string; unitId: string;
  description: string; sellingPrice: string; unitName: string;
}
interface ExpenseRow { name: string; type: string; amount: number; notes?: string }
interface WizardLine {
  key: string;
  purchaseOrderItemId?: string;
  productId: string;
  productName: string;
  quantityReceived: number;
  acceptedQuantity: number;
  damagedQuantity: number;
  missingQuantity: number;
  rejectedQuantity: number;
  unitCost: number;
  purchaseUnit: string;
  conversionFactor: number;
  inspectionNotes: string;
  photoUrl: string;
  batchNumber: string;
  expiryDate: string;
  manualExpenseAllocation: number;
  newSellingPrice?: number;
  createNewProduct: boolean;
  newProduct: NewProductForm;
  // PO context only
  orderedQuantity?: number;
  alreadyReceived?: number;
  overReceiveQty?: number;
  previousAvgCost?: number;
  newAvgCost?: number;
  landedUnitCost?: number;
  grossMarginPct?: number;
  markupPct?: number;
  warnings?: string[];
}

const emptyNewProduct = (name = ""): NewProductForm => ({
  name, sku: "", barcode: "", categoryId: "", brandId: "", unitId: "",
  description: "", sellingPrice: "", unitName: "",
});
const emptyLine = (idx = 0): WizardLine => ({
  key: `new-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
  productId: "", productName: "",
  quantityReceived: 1, acceptedQuantity: 1, damagedQuantity: 0, missingQuantity: 0, rejectedQuantity: 0,
  unitCost: 0, purchaseUnit: "", conversionFactor: 1, inspectionNotes: "", photoUrl: "", batchNumber: "", expiryDate: "",
  manualExpenseAllocation: 0, createNewProduct: false, newProduct: emptyNewProduct(),
});
const num = (v: any) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

interface Props {
  open: boolean;
  onClose: () => void;
  onCompleted: () => void;
  initialPurchaseOrderId?: string | null;
  initialShipmentId?: string | null;
  lockPurchaseOrder?: boolean;
}

export default function ReceiveStockWizard({ open, onClose, onCompleted, initialPurchaseOrderId, initialShipmentId, lockPurchaseOrder }: Props) {
  const { toast } = useToast();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [units, setUnits] = useState<{ id: string; name: string }[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [poId, setPoId] = useState("");
  const [poDetail, setPoDetail] = useState<any>(null);
  const [shipments, setShipments] = useState<any[]>([]);
  const [shipmentId, setShipmentId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [lines, setLines] = useState<WizardLine[]>([]);
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [subtotalExclGst, setSubtotalExclGst] = useState("");
  const [gstAmount, setGstAmount] = useState("");
  const [currency, setCurrency] = useState("MVR");
  const [expenses, setExpenses] = useState<ExpenseRow[]>([{ name: "Freight / transport", type: "freight", amount: 0 }]);
  const [allocationMethod, setAllocationMethod] = useState<"value" | "quantity" | "manual">("value");
  const [unitPriceIncludesTax, setUnitPriceIncludesTax] = useState(false);
  const [taxRecoverable, setTaxRecoverable] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [preview, setPreview] = useState<any>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmKey, setConfirmKey] = useState(() => `rcv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const [openProductDropdown, setOpenProductDropdown] = useState<Record<string, boolean>>({});
  const [scannerTarget, setScannerTarget] = useState<{ key: string; field: "sku" | "barcode" } | null>(null);
  const [productSearch, setProductSearch] = useState<Record<string, string>>({});
  const [uploadingLine, setUploadingLine] = useState<string | null>(null);
  const [stepError, setStepError] = useState("");

  const isDirect = poId === "direct";

  const resetAll = () => {
    setStep(1); setError(""); setPoId(initialPurchaseOrderId || ""); setPoDetail(null); setShipments([]);
    setShipmentId(initialShipmentId || ""); setSupplierId(""); setLines([]); setInvoiceNumber(""); setInvoiceDate("");
    setSubtotalExclGst(""); setGstAmount(""); setCurrency("MVR");
    setExpenses([{ name: "Freight / transport", type: "freight", amount: 0 }]);
    setAllocationMethod("value"); setUnitPriceIncludesTax(false); setTaxRecoverable(false);
    setOverrideReason(""); setPreview(null); setStepError("");
    setConfirmKey(`rcv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  };

  useEffect(() => {
    if (!open) return;
    resetAll();
    setLoading(true);
    Promise.all([
      api.get<ProductOption[]>("/products/pos").catch(() => []),
      api.get<any[]>("/categories").catch(() => []),
      api.get<any[]>("/brands").catch(() => []),
      api.get<any[]>("/units").catch(() => []),
      api.get<any[]>("/suppliers").catch(() => []),
      api.get<any[]>("/purchase-orders").catch(() => []),
      api.get<any>("/settings").catch(() => ({})),
    ]).then(([p, c, b, u, s, o, settings]) => {
      setProducts(Array.isArray(p) ? p : []);
      setCategories(Array.isArray(c) ? c : []);
      setBrands(Array.isArray(b) ? b : []);
      setUnits(Array.isArray(u) ? u : []);
      setSuppliers(Array.isArray(s) ? s : []);
      setOrders(Array.isArray(o) ? o.filter((x) => ["approved", "sent", "acknowledged", "accepted", "partially_confirmed", "partial"].includes(x.status) || x.receivingStatus === "partial") : []);
      setTaxRecoverable(!!(settings as any)?.gstRecoverable);
      if ((settings as any)?.currency) setCurrency((settings as any).currency);
    }).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPurchaseOrderId]);

  useEffect(() => {
    if (!open || !poId || poId === "direct") {
      if (poId === "direct") {
        setPoDetail(null);
        setShipments([]);
        setLines((prev) => (prev.length > 0 ? prev : [emptyLine(0)]));
      }
      return;
    }
    let cancelled = false;
    setLoading(true);
    api.get<any>(`/purchase-orders/${poId}`).then((po) => {
      if (cancelled) return;
      setPoDetail(po);
      setSupplierId(po.supplierId || "");
      const remainingLines: WizardLine[] = (po.items || []).map((item: any, idx: number) => {
        const remaining = Math.max(0, (item.quantity || 0) - (item.receivedQuantity || 0));
        const product = products.find((p) => p.id === item.productId);
        return {
          ...emptyLine(idx),
          key: `po-${item.id}`,
          purchaseOrderItemId: item.id,
          productId: item.productId || "",
          productName: item.product?.name || item.productName || "",
          quantityReceived: remaining,
          acceptedQuantity: remaining,
          unitCost: item.unitCost || 0,
          purchaseUnit: item.purchaseUnit || item.unitName || product?.unit?.name || "",
          conversionFactor: item.conversionFactor || 1,
          createNewProduct: !item.productId,
          newProduct: item.productId ? emptyNewProduct() : emptyNewProduct(item.productName || ""),
          orderedQuantity: item.quantity || 0,
          alreadyReceived: item.receivedQuantity || 0,
        };
      });
      setLines(remainingLines);
    }).catch((err) => { if (!cancelled) setError(err?.message || "Failed to load purchase order"); }).finally(() => { if (!cancelled) setLoading(false); });
    api.get<any[]>(`/purchasing/shipments?purchaseOrderId=${poId}`).then((sh) => { if (!cancelled) setShipments(Array.isArray(sh) ? sh : []); }).catch(() => {});
    return () => { cancelled = true; };
  }, [open, poId, products]);

  const selectPo = (value: string) => {
    setPoId(value === "direct" ? "direct" : value);
    setShipmentId("");
    setPreview(null);
    setStepError("");
    if (value === "direct") {
      setPoDetail(null);
      setShipments([]);
      setLines([emptyLine(0)]);
    } else {
      setLines([]);
    }
  };

  const selectShipment = (id: string) => {
    setShipmentId(id);
    const sh = shipments.find((s) => s.id === id);
    if (!sh) return;
    if (Array.isArray(sh.items) && sh.items.length > 0) {
      setLines((prev) => prev.map((line) => {
        const si = sh.items.find((x: any) => x.purchaseOrderItemId === line.purchaseOrderItemId || (x.productName && x.productName === line.productName));
        if (!si) return line;
        const qty = num(si.quantity);
        return { ...line, quantityReceived: qty, acceptedQuantity: qty };
      }));
    }
  };

  const updateLine = (key: string, patch: Partial<WizardLine>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };
  const updateNewProduct = (key: string, patch: Partial<NewProductForm>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, newProduct: { ...l.newProduct, ...patch } } : l)));
  };

  const selectProduct = (key: string, productId: string) => {
    const p = products.find((x) => x.id === productId);
    updateLine(key, {
      productId,
      productName: p?.name || "",
      createNewProduct: false,
      purchaseUnit: p?.unit?.name || "",
      conversionFactor: 1,
    });
    setProductSearch((prev) => ({ ...prev, [key]: "" }));
    setOpenProductDropdown((prev) => ({ ...prev, [key]: false }));
  };

  const lineValid = (line: WizardLine) => {
    if (line.createNewProduct) {
      if (!line.newProduct.name.trim()) return "New product name is required";
    } else if (!line.productId) {
      return "Select an existing product or create a new product";
    }
    if (num(line.quantityReceived) <= 0) return "Quantity received must be greater than 0";
    if (num(line.acceptedQuantity) + num(line.damagedQuantity) + num(line.rejectedQuantity) > num(line.quantityReceived) + 0.0001) {
      return "Accepted + damaged + rejected cannot exceed quantity received";
    }
    if (num(line.acceptedQuantity) < 0 || num(line.damagedQuantity) < 0 || num(line.missingQuantity) < 0 || num(line.rejectedQuantity) < 0) return "Quantities cannot be negative";
    return "";
  };

  const buildPayload = () => {
    const cleanExpenses = expenses.filter((e) => e.name.trim() && num(e.amount) > 0).map((e) => ({ name: e.name.trim(), type: e.type, amount: num(e.amount) }));
    return {
      ...(poId && poId !== "direct" ? { purchaseOrderId: poId } : {}),
      ...(supplierId ? { supplierId } : {}),
      ...(shipmentId ? { shipmentId } : {}),
      invoiceNumber: invoiceNumber.trim() || undefined,
      invoiceDate: invoiceDate || undefined,
      subtotalExclGst: subtotalExclGst !== "" ? num(subtotalExclGst) : undefined,
      gstAmount: gstAmount !== "" ? num(gstAmount) : 0,
      currency,
      unitPriceIncludesTax,
      taxRecoverable,
      allocationMethod,
      expenses: cleanExpenses,
      overrideReason: overrideReason.trim() || undefined,
      idempotencyKey: confirmKey,
      items: lines.map((line) => ({
        ...(line.purchaseOrderItemId ? { purchaseOrderItemId: line.purchaseOrderItemId } : {}),
        ...(line.createNewProduct ? {} : { productId: line.productId || undefined }),
        productName: line.createNewProduct ? line.newProduct.name.trim() : line.productName || undefined,
        quantityReceived: num(line.quantityReceived),
        acceptedQuantity: num(line.acceptedQuantity),
        damagedQuantity: num(line.damagedQuantity),
        missingQuantity: num(line.missingQuantity),
        rejectedQuantity: num(line.rejectedQuantity),
        purchaseUnit: line.purchaseUnit || undefined,
        conversionFactor: num(line.conversionFactor) || 1,
        unitCost: num(line.unitCost),
        inspectionNotes: line.inspectionNotes || undefined,
        photoUrl: line.photoUrl || undefined,
        batchNumber: line.batchNumber || undefined,
        expiryDate: line.expiryDate || undefined,
        manualExpenseAllocation: allocationMethod === "manual" ? num(line.manualExpenseAllocation) : undefined,
        ...(line.newSellingPrice !== undefined && Number.isFinite(line.newSellingPrice) ? { newSellingPrice: line.newSellingPrice, updateSellingPrice: true } : {}),
        ...(line.createNewProduct ? {
          newProduct: {
            name: line.newProduct.name.trim(),
            ...(line.newProduct.sku.trim() ? { sku: line.newProduct.sku.trim() } : {}),
            ...(line.newProduct.barcode.trim() ? { barcode: line.newProduct.barcode.trim() } : {}),
            ...(line.newProduct.description.trim() ? { description: line.newProduct.description.trim() } : {}),
            ...(line.newProduct.categoryId ? { categoryId: line.newProduct.categoryId } : {}),
            ...(line.newProduct.brandId ? { brandId: line.newProduct.brandId } : {}),
            ...(line.newProduct.unitId ? { unitId: line.newProduct.unitId } : {}),
            ...(line.newProduct.unitName.trim() ? { unitName: line.newProduct.unitName.trim() } : {}),
            sellingPrice: line.newSellingPrice ?? (num(line.newProduct.sellingPrice) || 0),
            trackStock: true,
          },
        } : {}),
      })),
    };
  };

  const validateStep = (target: number): string => {
    if (target >= 2) {
      if (!poId) return "Select a purchase order or Direct Receipt";
      if (lines.length === 0) return "Add at least one item to receive";
    }
    if (target >= 3) {
      for (const line of lines) {
        const err = lineValid(line);
        if (err) return `${line.productName || line.newProduct.name || "Line"}: ${err}`;
      }
    }
    if (target >= 4) {
      if (!invoiceNumber.trim()) return "Invoice number is required";
    }
    return "";
  };

  const goNext = async () => {
    setStepError("");
    const target = step + 1;
    const msg = validateStep(target);
    if (msg) { setStepError(msg); return; }
    if (step === 3 || step === 4) {
      // Preview before moving to allocation / pricing.
      if (step === 3) {
        const ok = await runPreview();
        if (!ok) return;
      }
    }
    if (step === 4) {
      // Entering pricing review: compute preview with current selling prices / new prices.
      const ok = await runPreview();
      if (!ok) return;
    }
    if (step === 5) {
      // confirm happens on final button
    }
    setStep(target);
  };

  const goBack = () => { setStepError(""); setStep((s) => Math.max(1, s - 1)); };

  const runPreview = async (): Promise<boolean> => {
    setStepError("");
    setPreviewLoading(true);
    try {
      const payload = buildPayload();
      // Preview does not require invoice number, but the wizard validates it later.
      const data = await api.post<any>("/goods-receipts/preview", payload);
      setPreview(data);
      setLines((prev) => prev.map((line, idx) => {
        const p = data.lines?.[idx];
        if (!p) return line;
        return {
          ...line,
          overReceiveQty: p.overReceiveQty,
          previousAvgCost: p.previousAvgCost,
          newAvgCost: p.newAvgCost,
          landedUnitCost: p.landedUnitCost,
          grossMarginPct: p.grossMarginPct,
          markupPct: p.markupPct,
          warnings: p.warnings || [],
          newSellingPrice: line.newSellingPrice !== undefined ? line.newSellingPrice : undefined,
          unitCost: line.unitCost,
        };
      }));
      return true;
    } catch (err: any) {
      setStepError(err?.message || "Failed to calculate landed cost");
      return false;
    } finally {
      setPreviewLoading(false);
    }
  };

  const submit = async () => {
    setStepError("");
    const msg = validateStep(6);
    if (msg) { setStepError(msg); return; }
    if (isDirect && !invoiceNumber.trim()) { setStepError("Invoice number is required for a direct receipt"); return; }
    const needsOverride = (preview?.lines || []).some((l: any) => (l.overReceiveQty || 0) > 0.0001);
    if (needsOverride && !overrideReason.trim()) {
      setStepError("One or more lines exceed the remaining PO quantity. Enter an override reason.");
      return;
    }
    setSubmitting(true);
    try {
      await api.post("/goods-receipts/confirm", buildPayload());
      toast("Stock received and costs updated!", "success");
      onCompleted();
      onClose();
    } catch (err: any) {
      setStepError(err?.message || "Failed to confirm receipt");
    } finally {
      setSubmitting(false);
    }
  };

  const uploadPhoto = async (lineKey: string, file: File) => {
    setUploadingLine(lineKey);
    try {
      const res = await uploadFile<{ url: string }>("/purchasing/upload?type=receipt-photo", file);
      updateLine(lineKey, { photoUrl: res.url });
    } catch (err: any) {
      toast(err?.message || "Photo upload failed", "error");
    } finally { setUploadingLine(null); }
  };

  const totalsPreview = preview?.totals;
  const stepLabels = ["Select", "Inspect items", "Invoice & expenses", "Landed cost", "Pricing & margins", "Review & confirm"];

  const filteredProducts = (key: string) => {
    const q = (productSearch[key] || "").trim().toLowerCase();
    if (!q) return products.slice(0, 30);
    return products.filter((p) => p.name.toLowerCase().includes(q) || (p.sku || "").toLowerCase().includes(q) || (p.barcode || "").toLowerCase().includes(q)).slice(0, 30);
  };

  return (
    <>
    <Modal
      open={open}
      onClose={() => { if (!submitting) onClose(); }}
      title="Receive Stock"
      description="One unified receiving workflow: inspect, cost, price and update inventory."
      size="xl"
      footer={
        <div className="flex items-center justify-between gap-2 w-full">
          <div className="flex gap-2">
            {step > 1 && <Button type="button" variant="secondary" onClick={goBack} disabled={submitting}>Back</Button>}
          </div>
          <div className="flex gap-2">
            {step < 6 && (
              <Button type="button" onClick={goNext} loading={previewLoading} disabled={previewLoading}>
                {step === 4 ? "Recalculate & continue" : "Next"}
              </Button>
            )}
            {step === 6 && (
              <Button type="button" variant="success" onClick={submit} loading={submitting} disabled={submitting}>
                {submitting ? "Confirming..." : "Confirm stock receipt"}
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={onClose} disabled={submitting}>Cancel</Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {stepLabels.map((label, i) => {
            const n = i + 1;
            return (
              <div key={label} className={`px-2.5 py-1 rounded-full text-[11px] font-medium border ${step === n ? "bg-sales text-white border-sales" : step > n ? "bg-sales-light text-sales border-sales/20 dark:bg-sales/20" : "bg-slate-50 text-slate-400 border-slate-200 dark:bg-slate-800 dark:border-slate-700"}`}>
                {n}. {label}
              </div>
            );
          })}
        </div>

        {(stepError || error) && (
          <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 rounded-xl px-3 py-2 text-sm">
            {stepError || error}
          </div>
        )}

        {loading ? (
          <p className="text-sm text-slate-400 py-8 text-center">Loading receiving data...</p>
        ) : (
          <>
            {step === 1 && (
              <div className="space-y-4">
                <div className="grid md:grid-cols-2 gap-3">
                  <div>
                    <Label>Receive against *</Label>
                    <select
                      value={poId || ""}
                      disabled={!!lockPurchaseOrder && !!initialPurchaseOrderId}
                      onChange={(e) => selectPo(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    >
                      <option value="">Select purchase order...</option>
                      {!lockPurchaseOrder && <option value="direct">Direct Receipt (no purchase order)</option>}
                      {orders.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.poNumber} — {o.supplier?.name || "Supplier"} — {o.status} — {formatCurrency(o.total)}
                        </option>
                      ))}
                    </select>
                    {lockPurchaseOrder && poDetail && <p className="text-xs text-slate-500 mt-1">{poDetail.poNumber} · {poDetail.supplier?.name}</p>}
                  </div>
                  <div>
                    <Label>Shipment (optional)</Label>
                    <select
                      value={shipmentId}
                      onChange={(e) => selectShipment(e.target.value)}
                      disabled={!poId || poId === "direct"}
                      className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm disabled:opacity-50"
                    >
                      <option value="">No shipment selected</option>
                      {shipments.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.shipmentRef || s.id.slice(0, 6)} — {s.vesselName || "vessel TBD"} — {s.status}
                        </option>
                      ))}
                    </select>
                  </div>
                  {isDirect && (
                    <div>
                      <Label>Supplier (optional)</Label>
                      <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                        <option value="">No supplier / walk-in</option>
                        {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </div>
                  )}
                </div>
                {poDetail && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 text-sm">
                    <p className="font-semibold">{poDetail.poNumber} · {poDetail.supplier?.name}</p>
                    <p className="text-xs text-slate-500 mt-1">
                      Status: {poDetail.status} · Receiving: {poDetail.receivingStatus || "not_received"} · Total {formatCurrency(poDetail.total)}
                    </p>
                    {poDetail.boatName || poDetail.island || poDetail.deliveryAddress ? (
                      <p className="text-xs text-slate-500 mt-1">Delivery: {[poDetail.deliveryAddress, poDetail.boatName, poDetail.island, poDetail.islandCode, poDetail.contactNumber].filter(Boolean).join(" · ")}</p>
                    ) : null}
                  </div>
                )}
                {isDirect && (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-600 p-3 text-xs text-slate-500">
                    Direct Receipt records goods with no purchase order, using the same inspection, landed-cost, weighted-average costing and product-creation workflow.
                  </div>
                )}
                {!isDirect && lines.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-xs text-slate-400 border-b dark:border-slate-700"><th className="py-2">Item</th><th className="py-2 text-right">Ordered</th><th className="py-2 text-right">Received</th><th className="py-2 text-right">Remaining</th></tr></thead>
                      <tbody>
                        {lines.map((l) => (
                          <tr key={l.key} className="border-b border-slate-100 dark:border-slate-800">
                            <td className="py-2">{l.productName || l.newProduct.name || "Unmatched line"}</td>
                            <td className="py-2 text-right">{l.orderedQuantity ?? 0}</td>
                            <td className="py-2 text-right">{l.alreadyReceived ?? 0}</td>
                            <td className="py-2 text-right">{Math.max(0, (l.orderedQuantity ?? 0) - (l.alreadyReceived ?? 0))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {isDirect && (
                  <div>
                    <Button type="button" variant="secondary" size="sm" onClick={() => setLines((prev) => [...prev, emptyLine(prev.length)])}>+ Add item line</Button>
                    {lines.length > 0 && (
                      <div className="mt-2 space-y-1">
                        {lines.map((l) => (
                          <div key={l.key} className="text-sm flex items-center justify-between bg-slate-50 dark:bg-slate-800/60 rounded-lg px-3 py-2">
                            <span>{l.productName || l.newProduct.name || "New line — choose product in next step"}</span>
                            <button type="button" className="text-red-500 text-xs" onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}>Remove</button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-slate-500">Inspect each line. Only accepted quantities increase sellable stock.</p>
                  {isDirect && <Button type="button" variant="secondary" size="sm" onClick={() => setLines((prev) => [...prev, emptyLine(prev.length)])}>+ Add line</Button>}
                </div>
                {lines.length === 0 && <p className="text-sm text-slate-400">No lines yet. Add at least one item.</p>}
                {lines.map((line) => {
                  const err = lineValid(line);
                  const key = line.key;
                  return (
                    <div key={key} className={`rounded-2xl border p-3 space-y-3 ${err ? "border-red-300 dark:border-red-800" : "border-slate-200 dark:border-slate-700"}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-medium text-sm">
                          {line.createNewProduct ? (line.newProduct.name || "New product") : (line.productName || "Select product")}
                          {line.purchaseOrderItemId && <span className="ml-2 text-xs text-slate-400">PO line</span>}
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="flex items-center gap-1 text-xs">
                            <input type="checkbox" checked={line.createNewProduct} onChange={(e) => updateLine(key, { createNewProduct: e.target.checked, productId: e.target.checked ? "" : line.productId })} className="w-3.5 h-3.5 accent-sales" />
                            New product
                          </label>
                          {isDirect && lines.length > 1 && (
                            <button type="button" className="text-red-500 text-xs" onClick={() => setLines((prev) => prev.filter((x) => x.key !== key))}>Remove</button>
                          )}
                        </div>
                      </div>

                      {line.createNewProduct ? (
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                          <div className="md:col-span-2"><Label className="text-xs">Product name *</Label><Input value={line.newProduct.name} onChange={(e) => updateNewProduct(key, { name: e.target.value })} /></div>
                          <div>
                            <Label className="text-xs">SKU / ALU</Label>
                            <div className="flex gap-1.5">
                              <Input value={line.newProduct.sku} onChange={(e) => updateNewProduct(key, { sku: e.target.value })} />
                              <Button type="button" variant="secondary" size="sm" onClick={() => setScannerTarget({ key, field: "sku" })} title="Scan barcode with mobile camera for SKU / ALU">
                                <Camera className="w-4 h-4" />
                              </Button>
                            </div>
                          </div>
                          <div>
                            <Label className="text-xs">Barcode</Label>
                            <div className="flex gap-1.5">
                              <Input value={line.newProduct.barcode} onChange={(e) => updateNewProduct(key, { barcode: e.target.value })} />
                              <Button type="button" variant="secondary" size="sm" onClick={() => setScannerTarget({ key, field: "barcode" })} title="Scan barcode with mobile camera">
                                <Camera className="w-4 h-4" />
                              </Button>
                            </div>
                          </div>
                          <div>
                            <Label className="text-xs">Category</Label>
                            <select value={line.newProduct.categoryId} onChange={(e) => updateNewProduct(key, { categoryId: e.target.value })} className="w-full h-10 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                              <option value="">None</option>
                              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </select>
                          </div>
                          <div>
                            <Label className="text-xs">Brand</Label>
                            <select value={line.newProduct.brandId} onChange={(e) => updateNewProduct(key, { brandId: e.target.value })} className="w-full h-10 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                              <option value="">None</option>
                              {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                            </select>
                          </div>
                          <div>
                            <Label className="text-xs">Base unit</Label>
                            <select value={line.newProduct.unitId} onChange={(e) => updateNewProduct(key, { unitId: e.target.value })} className="w-full h-10 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                              <option value="">None</option>
                              {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                            </select>
                          </div>
                          <div><Label className="text-xs">Selling price</Label><Input type="number" step="0.01" value={line.newProduct.sellingPrice} onChange={(e) => updateNewProduct(key, { sellingPrice: e.target.value })} /></div>
                          <div className="md:col-span-4"><Label className="text-xs">Description</Label><Input value={line.newProduct.description} onChange={(e) => updateNewProduct(key, { description: e.target.value })} /></div>
                        </div>
                      ) : (
                        <div className="relative max-w-xl">
                          <Label className="text-xs">Match existing product</Label>
                          <Input
                            value={line.productId ? line.productName : (productSearch[key] || "")}
                            placeholder="Search product by name, SKU or barcode..."
                            onChange={(e) => {
                              setProductSearch((prev) => ({ ...prev, [key]: e.target.value }));
                              setOpenProductDropdown((prev) => ({ ...prev, [key]: true }));
                              if (line.productId) updateLine(key, { productId: "", productName: "" });
                            }}
                            onFocus={() => setOpenProductDropdown((prev) => ({ ...prev, [key]: true }))}
                          />
                          {openProductDropdown[key] && (
                            <div className="absolute z-20 top-full mt-1 left-0 right-0 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                              {filteredProducts(key).map((p) => (
                                <button key={p.id} type="button" onClick={() => selectProduct(key, p.id)} className="w-full text-left px-3 py-2 text-sm hover:bg-sales-light dark:hover:bg-sales/20 flex justify-between gap-2">
                                  <span className="truncate">{p.name}</span>
                                  <span className="text-xs text-slate-400 shrink-0">{p.sku || p.barcode || ""}</span>
                                </button>
                              ))}
                              {filteredProducts(key).length === 0 && <p className="px-3 py-2 text-sm text-slate-400">No matches — use “New product”</p>}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
                        <div><Label className="text-xs">Qty received</Label><Input type="number" step="0.0001" value={line.quantityReceived} onChange={(e) => updateLine(key, { quantityReceived: num(e.target.value) })} /></div>
                        <div><Label className="text-xs">Accepted</Label><Input type="number" step="0.0001" value={line.acceptedQuantity} onChange={(e) => updateLine(key, { acceptedQuantity: num(e.target.value) })} /></div>
                        <div><Label className="text-xs">Damaged</Label><Input type="number" step="0.0001" value={line.damagedQuantity} onChange={(e) => updateLine(key, { damagedQuantity: num(e.target.value) })} /></div>
                        <div><Label className="text-xs">Missing</Label><Input type="number" step="0.0001" value={line.missingQuantity} onChange={(e) => updateLine(key, { missingQuantity: num(e.target.value) })} /></div>
                        <div><Label className="text-xs">Rejected</Label><Input type="number" step="0.0001" value={line.rejectedQuantity} onChange={(e) => updateLine(key, { rejectedQuantity: num(e.target.value) })} /></div>
                        <div><Label className="text-xs">Unit cost</Label><Input type="number" step="0.01" value={line.unitCost} onChange={(e) => updateLine(key, { unitCost: num(e.target.value) })} /></div>
                        <div><Label className="text-xs">Purchase unit</Label><Input value={line.purchaseUnit} onChange={(e) => updateLine(key, { purchaseUnit: e.target.value })} placeholder="e.g. carton" /></div>
                        <div><Label className="text-xs">Conversion to base</Label><Input type="number" step="0.0001" value={line.conversionFactor} onChange={(e) => updateLine(key, { conversionFactor: num(e.target.value) || 1 })} title="Base units per purchase unit" /></div>
                        <div><Label className="text-xs">Batch #</Label><Input value={line.batchNumber} onChange={(e) => updateLine(key, { batchNumber: e.target.value })} /></div>
                        <div><Label className="text-xs">Expiry</Label><Input type="date" value={line.expiryDate} onChange={(e) => updateLine(key, { expiryDate: e.target.value })} /></div>
                        <div className="col-span-2"><Label className="text-xs">Inspection notes</Label><Input value={line.inspectionNotes} onChange={(e) => updateLine(key, { inspectionNotes: e.target.value })} /></div>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <label className="inline-flex items-center gap-2 cursor-pointer text-slate-600 dark:text-slate-300">
                          <input type="file" accept="image/*" className="text-xs" disabled={uploadingLine === key}
                            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadPhoto(key, f); }} />
                          {uploadingLine === key ? "Uploading..." : line.photoUrl ? "Photo attached" : "Attach inspection photo"}
                        </label>
                        {line.orderedQuantity !== undefined && (
                          <span className="text-slate-400">
                            Ordered {line.orderedQuantity} · Previously received {line.alreadyReceived || 0} · This receipt {line.quantityReceived} · Remaining after {Math.max(0, line.orderedQuantity - (line.alreadyReceived || 0) - line.quantityReceived)}
                          </span>
                        )}
                        {err && <span className="text-red-600 font-medium">{err}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div><Label>Invoice number *</Label><Input value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} placeholder="INV-2026-001" /></div>
                  <div><Label>Invoice date</Label><Input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} /></div>
                  <div>
                    <Label>Currency</Label>
                    <Input value={currency} onChange={(e) => setCurrency(e.target.value)} />
                  </div>
                  <div><Label>Subtotal (excl. tax)</Label><Input type="number" step="0.01" value={subtotalExclGst} onChange={(e) => setSubtotalExclGst(e.target.value)} placeholder="Optional" /></div>
                  <div><Label>GST / tax amount</Label><Input type="number" step="0.01" value={gstAmount} onChange={(e) => setGstAmount(e.target.value)} /></div>
                </div>
                <div className="flex flex-wrap gap-5 text-sm">
                  <label className="flex items-center gap-2"><input type="checkbox" checked={unitPriceIncludesTax} onChange={(e) => setUnitPriceIncludesTax(e.target.checked)} className="w-4 h-4 accent-sales" /> Unit prices include tax</label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={taxRecoverable} onChange={(e) => setTaxRecoverable(e.target.checked)} className="w-4 h-4 accent-sales" /> GST is recoverable (exclude from inventory cost)</label>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <Label>Additional acquisition expenses</Label>
                    <Button type="button" variant="secondary" size="sm" onClick={() => setExpenses((prev) => [...prev, { name: "", type: "other", amount: 0 }])}>+ Add expense</Button>
                  </div>
                  <div className="space-y-2">
                    {expenses.map((ex, i) => (
                      <div key={i} className="grid grid-cols-12 gap-2 items-end">
                        <div className="col-span-5"><Input placeholder="Expense name" value={ex.name} onChange={(e) => setExpenses((prev) => prev.map((x, ix) => ix === i ? { ...x, name: e.target.value } : x))} /></div>
                        <div className="col-span-3">
                          <select value={ex.type} onChange={(e) => setExpenses((prev) => prev.map((x, ix) => ix === i ? { ...x, type: e.target.value } : x))} className="w-full h-10 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                            <option value="freight">Freight / transport</option>
                            <option value="handling">Handling</option>
                            <option value="customs">Customs</option>
                            <option value="other">Other</option>
                          </select>
                        </div>
                        <div className="col-span-3"><Input type="number" step="0.01" placeholder="Amount" value={ex.amount || ""} onChange={(e) => setExpenses((prev) => prev.map((x, ix) => ix === i ? { ...x, amount: num(e.target.value) } : x))} /></div>
                        <div className="col-span-1"><button type="button" className="text-red-500" onClick={() => setExpenses((prev) => prev.filter((_, ix) => ix !== i))}>✕</button></div>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <Label>Expense allocation method</Label>
                  <div className="flex flex-wrap gap-2 mt-1">
                    {[
                      { key: "value", label: "By value" },
                      { key: "quantity", label: "By quantity" },
                      { key: "manual", label: "Manual" },
                    ].map((m) => (
                      <button key={m.key} type="button" onClick={() => setAllocationMethod(m.key as any)}
                        className={`px-3 py-2 rounded-xl text-sm border ${allocationMethod === m.key ? "bg-sales text-white border-sales" : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700"}`}>
                        {m.label}
                      </button>
                    ))}
                  </div>
                  {allocationMethod === "manual" && (
                    <div className="mt-3 space-y-2">
                      {lines.map((l) => (
                        <div key={l.key} className="flex items-center gap-3 text-sm">
                          <span className="flex-1">{l.productName || l.newProduct.name || "Line"}</span>
                          <Input type="number" step="0.01" className="!w-28" value={l.manualExpenseAllocation || ""} onChange={(e) => updateLine(l.key, { manualExpenseAllocation: num(e.target.value) })} placeholder="Amount" />
                        </div>
                      ))}
                      <p className="text-xs text-slate-400">Manual amounts are reconciled to the total expense pool on the server.</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <p className="text-sm text-slate-500">Review how expenses were allocated before moving to pricing.</p>
                {previewLoading && !preview ? <p className="text-sm text-slate-400">Calculating landed costs...</p> : preview && (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left text-xs text-slate-400 border-b dark:border-slate-700">
                            <th className="py-2">Item</th>
                            <th className="py-2 text-right">Accepted base qty</th>
                            <th className="py-2 text-right">Goods (ex tax)</th>
                            <th className="py-2 text-right">Tax in cost</th>
                            <th className="py-2 text-right">Allocated expenses</th>
                            <th className="py-2 text-right">Landed unit cost</th>
                          </tr>
                        </thead>
                        <tbody>
                          {preview.lines.map((p: any) => (
                            <tr key={p.key} className="border-b border-slate-100 dark:border-slate-800">
                              <td className="py-2">{p.productName || p.newProduct?.name || "Item"}</td>
                              <td className="py-2 text-right">{p.baseUnitQuantity}</td>
                              <td className="py-2 text-right">{formatCurrency(p.goodsCostExTax)}</td>
                              <td className="py-2 text-right">{formatCurrency(p.allocatedTax)}</td>
                              <td className="py-2 text-right">{formatCurrency(p.allocatedExpenses)}</td>
                              <td className="py-2 text-right font-semibold">{formatCurrency(p.landedUnitCost)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                      <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3"><p className="text-xs text-slate-400">Goods ex tax</p><p className="font-semibold">{formatCurrency(totalsPreview?.goodsCostExTax || 0)}</p></div>
                      <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3"><p className="text-xs text-slate-400">Non-recoverable tax</p><p className="font-semibold">{formatCurrency(totalsPreview?.nonRecoverableTax || 0)}</p></div>
                      <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3"><p className="text-xs text-slate-400">Recoverable tax excluded</p><p className="font-semibold">{formatCurrency(totalsPreview?.recoverableTax || 0)}</p></div>
                      <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3"><p className="text-xs text-slate-400">Total inventory value</p><p className="font-semibold">{formatCurrency(totalsPreview?.totalInventoryValue || 0)}</p></div>
                    </div>
                    {preview.warnings?.length > 0 && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900 p-3 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                        {preview.warnings.map((w: string, i: number) => <p key={i}>• {w}</p>)}
                      </div>
                    )}
                    <div className="flex justify-end"><Button type="button" variant="secondary" size="sm" onClick={runPreview} loading={previewLoading}>Recalculate</Button></div>
                  </>
                )}
              </div>
            )}

            {step === 5 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-slate-500">Review weighted average cost and margins. Selling prices are never changed unless you confirm them here.</p>
                  <Button type="button" variant="secondary" size="sm" onClick={runPreview} loading={previewLoading}>Recalculate</Button>
                </div>
                {previewLoading && !preview ? <p className="text-sm text-slate-400">Calculating margins...</p> : (
                  <div className="space-y-3">
                    {preview?.lines?.map((p: any, idx: number) => {
                      const line = lines[idx];
                      if (!line) return null;
                      const proposed = line.newSellingPrice !== undefined ? line.newSellingPrice : p.proposedSellingPrice;
                      const cost = p.newAvgCost || 0;
                      const margin = proposed > 0 ? ((proposed - cost) / proposed) * 100 : 0;
                      const markup = cost > 0 ? ((proposed - cost) / cost) * 100 : 0;
                      return (
                        <div key={p.key} className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                            <p className="font-medium text-sm">{p.productName || p.newProduct?.name || "Item"}</p>
                            {p.warnings?.length > 0 && <span className="text-xs text-amber-600 dark:text-amber-400">{p.warnings.join(" · ")}</span>}
                          </div>
                          <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-sm">
                            <div><p className="text-xs text-slate-400">Previous avg cost</p><p className="font-medium">{formatCurrency(p.previousAvgCost || 0)}</p></div>
                            <div><p className="text-xs text-slate-400">New landed unit cost</p><p className="font-medium">{formatCurrency(p.landedUnitCost || 0)}</p></div>
                            <div><p className="text-xs text-slate-400">New weighted avg cost</p><p className="font-semibold">{formatCurrency(cost)}</p></div>
                            <div><p className="text-xs text-slate-400">Existing selling price</p><p className="font-medium">{formatCurrency(p.existingSellingPrice || 0)}</p></div>
                            <div>
                              <Label className="text-xs">Proposed selling price</Label>
                              <Input type="number" step="0.01" value={line.newSellingPrice ?? p.proposedSellingPrice ?? ""} onChange={(e) => updateLine(line.key, { newSellingPrice: e.target.value === "" ? undefined : num(e.target.value) })} />
                            </div>
                            <div className="space-y-0.5">
                              <p className="text-xs text-slate-400">Gross profit</p>
                              <p className="font-medium">{formatCurrency(proposed - cost)}</p>
                              <p className="text-[11px] text-slate-500">Margin {Number.isFinite(margin) ? margin.toFixed(1) : "0.0"}% · Markup {Number.isFinite(markup) ? markup.toFixed(1) : "0.0"}%</p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {step === 6 && (
              <div className="space-y-4">
                <div className="grid md:grid-cols-2 gap-3 text-sm">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                    <p className="text-xs text-slate-400">Receiving against</p>
                    <p className="font-medium">{isDirect ? "Direct Receipt (no PO)" : `${poDetail?.poNumber || ""} · ${poDetail?.supplier?.name || ""}`}</p>
                    {shipmentId && <p className="text-xs text-slate-500 mt-1">Shipment: {shipments.find((s) => s.id === shipmentId)?.vesselName || shipmentId.slice(0, 8)}</p>}
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                    <p className="text-xs text-slate-400">Invoice</p>
                    <p className="font-medium">{invoiceNumber} {invoiceDate ? `· ${new Date(invoiceDate).toLocaleDateString()}` : ""}</p>
                    <p className="text-xs text-slate-500 mt-1">GST {formatCurrency(num(gstAmount))} · {taxRecoverable ? "Recoverable" : "Non-recoverable"} · {allocationMethod} allocation</p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-slate-400 border-b dark:border-slate-700">
                        <th className="py-2">Item</th>
                        <th className="py-2 text-right">Accepted</th>
                        <th className="py-2 text-right">Damaged</th>
                        <th className="py-2 text-right">Missing</th>
                        <th className="py-2 text-right">Base qty</th>
                        <th className="py-2 text-right">Landed unit cost</th>
                        <th className="py-2 text-right">New avg cost</th>
                        <th className="py-2 text-right">Selling price</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((line, idx) => {
                        const p = preview?.lines?.[idx];
                        return (
                          <tr key={line.key} className="border-b border-slate-100 dark:border-slate-800">
                            <td className="py-2">{line.createNewProduct ? line.newProduct.name : line.productName} {line.createNewProduct && <span className="text-[10px] text-sales">NEW</span>}</td>
                            <td className="py-2 text-right">{line.acceptedQuantity}</td>
                            <td className="py-2 text-right">{line.damagedQuantity}</td>
                            <td className="py-2 text-right">{line.missingQuantity}</td>
                            <td className="py-2 text-right">{p?.baseUnitQuantity ?? line.acceptedQuantity * line.conversionFactor}</td>
                            <td className="py-2 text-right">{formatCurrency(p?.landedUnitCost || 0)}</td>
                            <td className="py-2 text-right">{formatCurrency(p?.newAvgCost || 0)}</td>
                            <td className="py-2 text-right">{formatCurrency(line.newSellingPrice ?? p?.proposedSellingPrice ?? 0)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {(preview?.lines || []).some((l: any) => (l.overReceiveQty || 0) > 0.0001) && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900 p-3">
                    <Label className="text-sm text-amber-800 dark:text-amber-300">Override reason for extra quantity *</Label>
                    <Input value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} placeholder="Explain why extra goods are accepted" className="mt-1" />
                  </div>
                )}
                <p className="text-xs text-slate-400">Confirming will create the Goods Receipt Note, update stock by accepted quantities only, update weighted average costs and apply any selling prices you changed.</p>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
    <BarcodeScannerModal
      open={!!scannerTarget}
      title={scannerTarget?.field === "sku" ? "Scan Barcode for SKU / ALU" : "Scan Barcode for Product"}
      onClose={() => setScannerTarget(null)}
      onDetected={(rawCode) => {
        const code = rawCode.trim();
        const target = scannerTarget;
        setScannerTarget(null);
        if (!target) return;
        updateNewProduct(target.key, target.field === "sku" ? { sku: code } : { barcode: code });
        toast(target.field === "sku" ? "SKU / ALU filled from scanned barcode" : "Barcode scanned", "success");
      }}
    />
    </>
  );
}
