"use client";

import { useEffect, useMemo, useState } from "react";
import { Package, MessageCircle, Upload, Truck, Wallet, FileText, Plus, RefreshCw, CheckCircle2 } from "lucide-react";
import { api, assetUrl, uploadFile, fetchAuthorizedBlobUrl } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { useToast } from "@/components/Toast";
import ShareTextModal from "@/components/ShareTextModal";
import ReceiveStockWizard from "@/components/purchasing/ReceiveStockWizard";
import {
  Button, Card, CardBody, Badge, statusVariant, Input, Label, Modal,
  Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td, EmptyState, FilterChip,
} from "@/components/ui";

interface Supplier { id: string; name: string; phone?: string }
interface ProductOption { id: string; name: string; sku?: string; barcode?: string; sellingPrice?: number; costPrice?: number; unit?: { name?: string }; units?: { id: string; name: string; scale: number }[] }
interface PaymentRow {
  id: string; paymentNumber?: string; amount: number; currency: string; method: string; reference?: string;
  paymentDate: string; slipUrl?: string | null; slipOriginalName?: string | null; notes?: string | null;
  purchaseOrder?: { id: string; poNumber: string; supplier?: { name: string } }; supplierInvoice?: { invoiceNumber: string } | null;
}
interface ShipmentRow {
  id: string; shipmentRef?: string; status: string; vesselName?: string; loadingDate?: string; deliveryDate?: string;
  actualArrivalDate?: string; arrivedAt?: string; collectedAt?: string; originPort?: string; destinationHarbour?: string;
  contactPerson?: string; contactNumber?: string; packageCount?: number; packageLabel?: string; loadingInstructions?: string;
  note?: string; deliveryNotes?: string; attachmentUrl?: string; inspectionNotes?: string;
  purchaseOrder?: { id: string; poNumber: string; status?: string; outlet?: { name: string } };
  supplier?: { id: string; name: string };
  items?: { id: string; purchaseOrderItemId?: string; productName?: string; product?: { name: string }; quantity: number }[];
}
interface InvoiceRow {
  id: string; invoiceNumber: string; invoiceDate?: string; amount: number; subtotal?: number; gstAmount?: number; currency?: string;
  status: string; rejectionReason?: string; notes?: string; fileUrl?: string; createdAt: string;
  paidAmount?: number; outstandingAmount?: number; paymentStatus?: string;
  supplier?: { name: string }; purchaseOrder?: { id: string; poNumber: string; total?: number; paidAmount?: number; paymentStatus?: string };
  payments?: PaymentRow[];
}
interface OrderRow {
  id: string; poNumber: string; supplierId?: string; supplier: { id: string; name: string }; status: string; receivingStatus?: string;
  subtotal: number; tax: number; total: number; notes?: string; paymentStatus?: string; paidAmount?: number; paymentMethod?: string; paymentReference?: string; paidAt?: string;
  deliveryAddress?: string; boatName?: string; island?: string; islandCode?: string; contactNumber?: string; packageLabel?: string; packageInstructions?: string;
  createdAt: string; items: any[]; receipts?: any[]; deliveries?: any[]; invoices?: any[]; payments?: PaymentRow[]; discrepancies?: any[]; auditLogs?: any[];
}

const PO_RECEIVABLE = ["approved", "sent", "acknowledged", "accepted", "partially_confirmed", "partial"];
const SHIPMENT_STATUSES = ["draft", "loading_arranged", "confirmed", "shipped", "arrived_harbour", "collected", "inspection_pending", "partially_received", "completed", "cancelled", "delivered"];

export default function PurchasingPage() {
  const { toast } = useToast();
  const [view, setView] = useState<"dashboard" | "orders" | "receipts" | "invoices" | "payments" | "shipments" | "discrepancies">("dashboard");
  const [dashboard, setDashboard] = useState<any>(null);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [receipts, setReceipts] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [shipments, setShipments] = useState<ShipmentRow[]>([]);
  const [discrepancies, setDiscrepancies] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedPO, setSelectedPO] = useState<OrderRow | null>(null);
  const [selectedPOReconciliation, setSelectedPOReconciliation] = useState<any>(null);
  const [poMessages, setPoMessages] = useState<any[]>([]);
  const [msgText, setMsgText] = useState("");
  const [shareText, setShareText] = useState<string | null>(null);

  // Receive Stock wizard
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardPoId, setWizardPoId] = useState<string | null>(null);
  const [wizardShipmentId, setWizardShipmentId] = useState<string | null>(null);
  const [wizardLock, setWizardLock] = useState(false);

  // New PO
  const [showCreate, setShowCreate] = useState(false);
  const [poForm, setPoForm] = useState({
    supplierId: "", supplierSearch: "", notes: "", tax: 0, deliveryAddress: "", boatName: "", island: "", islandCode: "", contactNumber: "", packageLabel: "", packageInstructions: "",
    items: [] as { productId: string; productName: string; search: string; quantity: number; unitCost: number; unitName: string; purchaseUnit: string; conversionFactor: number }[],
  });
  const [showSupplierDropdown, setShowSupplierDropdown] = useState(false);
  const [openProductDropdown, setOpenProductDropdown] = useState<Record<number, boolean>>({});
  const [creatingPO, setCreatingPO] = useState(false);

  // Payment modal
  const [paymentTarget, setPaymentTarget] = useState<OrderRow | null>(null);
  const [payForm, setPayForm] = useState({ amount: 0, method: "bank_transfer", reference: "", currency: "MVR", paymentDate: new Date().toISOString().slice(0, 10), supplierInvoiceId: "", notes: "", slipUrl: "", slipOriginalName: "" });
  const [payLoading, setPayLoading] = useState(false);
  const [slipUploading, setSlipUploading] = useState(false);

  // Shipment modal
  const [shipmentModalOpen, setShipmentModalOpen] = useState(false);
  const [shipmentPoId, setShipmentPoId] = useState("");
  const [shipmentForm, setShipmentForm] = useState({
    shipmentRef: "", status: "loading_arranged", vesselName: "", loadingDate: "", expectedArrivalDate: "", actualArrivalDate: "",
    originPort: "", destinationHarbour: "", contactPerson: "", contactNumber: "", packageCount: "", packageLabel: "", loadingInstructions: "", note: "", deliveryNotes: "", attachmentUrl: "",
    items: [] as { purchaseOrderItemId?: string; productId?: string; productName?: string; quantity: number }[],
  });
  const [shipmentSaving, setShipmentSaving] = useState(false);

  // Return modal
  const [showReturn, setShowReturn] = useState(false);
  const [returnReason, setReturnReason] = useState("");
  const [returnItems, setReturnItems] = useState<Record<string, number>>({});

  const fetchAll = () => {
    setLoading(true);
    Promise.all([
      api.get<any>("/purchasing/dashboard").catch(() => null),
      api.get<OrderRow[]>("/purchase-orders").catch(() => []),
      api.get<any[]>("/goods-receipts").catch(() => []),
      api.get<InvoiceRow[]>("/purchasing/supplier-invoices").catch(() => []),
      api.get<PaymentRow[]>("/purchasing/payments").catch(() => []),
      api.get<ShipmentRow[]>("/purchasing/shipments").catch(() => []),
      api.get<any[]>("/purchasing/discrepancies").catch(() => []),
    ]).then(([d, o, r, i, p, s, disc]) => {
      setDashboard(d);
      setOrders(Array.isArray(o) ? o : []);
      setReceipts(Array.isArray(r) ? r : []);
      setInvoices(Array.isArray(i) ? i : []);
      setPayments(Array.isArray(p) ? p : []);
      setShipments(Array.isArray(s) ? s : []);
      setDiscrepancies(Array.isArray(disc) ? disc : []);
    }).finally(() => setLoading(false));
  };

  useEffect(() => { fetchAll(); }, []);
  useEffect(() => {
    if (!showCreate) return;
    if (suppliers.length === 0) api.get<Supplier[]>("/suppliers").then(setSuppliers).catch(() => {});
    if (products.length === 0) api.get<ProductOption[]>("/products/pos").then(setProducts).catch(() => {});
  }, [showCreate, suppliers.length, products.length]);

  const refreshSelectedPO = async (id: string) => {
    try {
      const po = await api.get<OrderRow>(`/purchase-orders/${id}`);
      setSelectedPO(po);
      api.get<any>(`/purchase-orders/${id}/reconciliation`).then(setSelectedPOReconciliation).catch(() => setSelectedPOReconciliation(null));
      api.get<any[]>(`/purchase-orders/${id}/messages`).then(setPoMessages).catch(() => setPoMessages([]));
    } catch { /* ignore */ }
  };

  const openPO = async (po: OrderRow) => {
    setSelectedPO(po);
    setSelectedPOReconciliation(null);
    await refreshSelectedPO(po.id);
  };

  const openWizard = (poId?: string | null, shipmentId?: string | null, lock = false) => {
    setWizardPoId(poId || null);
    setWizardShipmentId(shipmentId || null);
    setWizardLock(lock);
    setWizardOpen(true);
  };

  const refreshAfterWizard = () => {
    fetchAll();
    if (selectedPO) refreshSelectedPO(selectedPO.id).catch(() => {});
  };

  const poAction = async (id: string, action: "submit" | "approve" | "reject" | "send" | "close") => {
    try {
      if (action === "submit") await api.post(`/purchase-orders/${id}/submit`, {});
      else if (action === "approve") await api.post(`/purchase-orders/${id}/approve`, {});
      else if (action === "reject") { const reason = window.prompt("Rejection reason:") || undefined; await api.post(`/purchase-orders/${id}/reject`, { reason }); }
      else if (action === "send") await api.put(`/purchase-orders/${id}/status`, { status: "sent" });
      else if (action === "close") { const reason = window.prompt("Reason for closing with outstanding quantities:"); if (!reason) return; await api.post(`/purchase-orders/${id}/close`, { reason }); }
      toast("Purchase order updated", "success");
      fetchAll();
      if (selectedPO?.id === id) await refreshSelectedPO(id);
    } catch (err: any) { toast(err?.message || "Action failed", "error"); }
  };

  const sharePO = (po: OrderRow) => {
    const lines: string[] = [];
    lines.push(`Purchase Order ${po.poNumber}`);
    lines.push(`Supplier: ${po.supplier?.name || "—"}`);
    lines.push(`Date: ${new Date(po.createdAt).toLocaleDateString()}`);
    lines.push("");
    for (const i of po.items) lines.push(`- ${i.product?.name || i.productName || "Item"} x${i.quantity} @ ${formatCurrency(i.unitCost)} = ${formatCurrency(i.totalCost)}`);
    lines.push("", `Total: ${formatCurrency(po.total)}`);
    if (po.paymentStatus === "paid") lines.push("Payment: PAID in full");
    else if (po.paymentStatus === "partial") lines.push(`Payment due: ${formatCurrency(po.total - (po.paidAmount || 0))}`);
    if (po.deliveryAddress || po.boatName || po.island) {
      lines.push("", `Delivery: ${[po.deliveryAddress, po.boatName, po.island, po.islandCode, po.contactNumber].filter(Boolean).join(", ")}`);
    }
    if (po.notes) lines.push("", `Notes: ${po.notes}`);
    setShareText(lines.join("\n"));
  };

  // ── New PO ──────────────────────────────────────────────
  const addPoItem = () => setPoForm((f) => ({ ...f, items: [...f.items, { productId: "", productName: "", search: "", quantity: 1, unitCost: 0, unitName: "", purchaseUnit: "", conversionFactor: 1 }] }));
  const updatePoItem = (i: number, patch: any) => setPoForm((f) => ({ ...f, items: f.items.map((it, idx) => idx === i ? { ...it, ...patch } : it) }));
  const selectPoProduct = (i: number, p: ProductOption) => {
    updatePoItem(i, { productId: p.id, productName: p.name, search: "", unitName: p.unit?.name || "", purchaseUnit: p.unit?.name || "", conversionFactor: 1 });
    setOpenProductDropdown((prev) => ({ ...prev, [i]: false }));
  };
  const createPO = async () => {
    if (!poForm.supplierId) { toast("Supplier is required", "error"); return; }
    const items = poForm.items.filter((i) => (i.productId || i.productName.trim()) && i.quantity > 0);
    if (items.length === 0) { toast("Add at least one item (select a product or type a free-text name)", "error"); return; }
    setCreatingPO(true);
    try {
      await api.post("/purchase-orders", {
        supplierId: poForm.supplierId,
        notes: poForm.notes || undefined,
        tax: Number(poForm.tax) || 0,
        deliveryAddress: poForm.deliveryAddress || undefined,
        boatName: poForm.boatName || undefined,
        island: poForm.island || undefined,
        islandCode: poForm.islandCode || undefined,
        contactNumber: poForm.contactNumber || undefined,
        packageLabel: poForm.packageLabel || undefined,
        packageInstructions: poForm.packageInstructions || undefined,
        items: items.map((i) => ({
          ...(i.productId ? { productId: i.productId } : {}),
          ...(!i.productId ? { productName: i.productName.trim() } : {}),
          quantity: Number(i.quantity),
          unitCost: Number(i.unitCost),
          ...(i.unitName ? { unitName: i.unitName } : {}),
          ...(i.purchaseUnit ? { purchaseUnit: i.purchaseUnit } : {}),
          conversionFactor: Number(i.conversionFactor) || 1,
        })),
      });
      toast("Purchase order created", "success");
      setShowCreate(false);
      setPoForm({ supplierId: "", supplierSearch: "", notes: "", tax: 0, deliveryAddress: "", boatName: "", island: "", islandCode: "", contactNumber: "", packageLabel: "", packageInstructions: "", items: [] });
      fetchAll();
    } catch (err: any) { toast(err?.message || "Failed to create PO", "error"); }
    setCreatingPO(false);
  };

  // ── Payments ────────────────────────────────────────────
  const openPayment = (po: OrderRow, invoiceId?: string) => {
    setPaymentTarget(po);
    setPayForm({
      amount: Math.max(0, Math.round(((invoiceId ? (po.invoices || []).find((i: any) => i.id === invoiceId)?.amount : po.total) - (po.paidAmount || 0)) * 100) / 100 || 0),
      method: "bank_transfer", reference: "", currency: "MVR", paymentDate: new Date().toISOString().slice(0, 10),
      supplierInvoiceId: invoiceId || "", notes: "", slipUrl: "", slipOriginalName: "",
    });
  };
  const uploadSlip = async (file: File) => {
    setSlipUploading(true);
    try {
      const res = await uploadFile<{ url: string; originalName: string }>("/purchasing/upload?type=payment-slip", file);
      setPayForm((f) => ({ ...f, slipUrl: res.url, slipOriginalName: res.originalName }));
      toast("Payment slip attached", "success");
    } catch (err: any) { toast(err?.message || "Slip upload failed", "error"); }
    setSlipUploading(false);
  };
  const recordPayment = async () => {
    if (!paymentTarget || payForm.amount <= 0) return;
    setPayLoading(true);
    try {
      const payRes = await api.post<any>(`/purchase-orders/${paymentTarget.id}/payment`, {
        amount: Number(payForm.amount),
        method: payForm.method,
        reference: payForm.reference || undefined,
        currency: payForm.currency || undefined,
        paymentDate: payForm.paymentDate || undefined,
        supplierInvoiceId: payForm.supplierInvoiceId || undefined,
        notes: payForm.notes || undefined,
        slipUrl: payForm.slipUrl || undefined,
        slipOriginalName: payForm.slipOriginalName || undefined,
      });
      if (payRes?.overpaidAmount > 0) toast(`Payment recorded — purchase order is overpaid by ${formatCurrency(payRes.overpaidAmount)}`, "warning");
      else toast("Payment recorded", "success");
      setPaymentTarget(null);
      fetchAll();
      if (selectedPO) refreshSelectedPO(selectedPO.id);
    } catch (err: any) { toast(err?.message || "Failed to record payment", "error"); }
    setPayLoading(false);
  };
  const viewSlip = async (paymentId: string) => {
    try {
      const url = await fetchAuthorizedBlobUrl(`/purchasing/payments/${paymentId}/slip`);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (err: any) { toast(err?.message || "Unable to open slip", "error"); }
  };

  // ── Shipments ───────────────────────────────────────────
  const openShipmentModal = (po?: OrderRow) => {
    const target = po || orders.find((o) => o.id === shipmentPoId);
    setShipmentPoId(po?.id || shipmentPoId || "");
    const items = (po?.items || target?.items || []).map((i: any) => ({
      purchaseOrderItemId: i.id, productId: i.productId || undefined,
      productName: i.product?.name || i.productName || "Item",
      quantity: Math.max(0, (i.quantity || 0) - (i.receivedQuantity || 0)),
    }));
    setShipmentForm((f) => ({ ...f, items }));
    setShipmentModalOpen(true);
  };
  const createShipment = async () => {
    if (!shipmentPoId) { toast("Select a purchase order", "error"); return; }
    setShipmentSaving(true);
    try {
      await api.post("/purchasing/shipments", {
        purchaseOrderId: shipmentPoId,
        shipmentRef: shipmentForm.shipmentRef || undefined,
        status: shipmentForm.status,
        vesselName: shipmentForm.vesselName || undefined,
        loadingDate: shipmentForm.loadingDate || undefined,
        expectedArrivalDate: shipmentForm.expectedArrivalDate || undefined,
        actualArrivalDate: shipmentForm.actualArrivalDate || undefined,
        originPort: shipmentForm.originPort || undefined,
        destinationHarbour: shipmentForm.destinationHarbour || undefined,
        contactPerson: shipmentForm.contactPerson || undefined,
        contactNumber: shipmentForm.contactNumber || undefined,
        packageCount: shipmentForm.packageCount !== "" ? Number(shipmentForm.packageCount) : undefined,
        packageLabel: shipmentForm.packageLabel || undefined,
        loadingInstructions: shipmentForm.loadingInstructions || undefined,
        note: shipmentForm.note || undefined,
        deliveryNotes: shipmentForm.deliveryNotes || undefined,
        attachmentUrl: shipmentForm.attachmentUrl || undefined,
        items: shipmentForm.items.filter((i) => Number(i.quantity) > 0),
      });
      toast("Shipment created", "success");
      setShipmentModalOpen(false);
      fetchAll();
      if (selectedPO) refreshSelectedPO(selectedPO.id);
    } catch (err: any) { toast(err?.message || "Failed to create shipment", "error"); }
    setShipmentSaving(false);
  };
  const shipmentAction = async (id: string, action: "arrived" | "collect" | "status", status?: string) => {
    try {
      if (action === "arrived") await api.post(`/purchasing/shipments/${id}/arrived`, {});
      else if (action === "collect") {
        const notes = window.prompt("Collection notes (optional):") || undefined;
        await api.post(`/purchasing/shipments/${id}/collect`, { notes });
      } else if (action === "status" && status) await api.put(`/purchasing/shipments/${id}`, { status });
      toast("Shipment updated", "success");
      fetchAll();
      if (selectedPO) refreshSelectedPO(selectedPO.id);
    } catch (err: any) { toast(err?.message || "Failed", "error"); }
  };

  // ── Invoices ────────────────────────────────────────────
  const invoiceAction = async (id: string, action: "approve" | "reject", poId?: string) => {
    try {
      if (action === "approve") await api.put(`/purchasing/supplier-invoices/${id}/approve`, {});
      else { const reason = window.prompt("Reason for rejecting invoice:"); if (!reason) return; await api.put(`/purchasing/supplier-invoices/${id}/reject`, { reason }); }
      toast("Invoice updated", "success");
      fetchAll();
      if (poId) refreshSelectedPO(poId);
    } catch (err: any) { toast(err?.message || "Action failed", "error"); }
  };

  // ── Returns ─────────────────────────────────────────────
  const openReturn = (po: OrderRow) => {
    setSelectedPO(po);
    setShowReturn(true);
    setReturnReason("");
    const r: Record<string, number> = {};
    (po.items || []).forEach((i: any) => { if (i.id) r[i.id] = 0; });
    setReturnItems(r);
  };
  const submitReturn = async () => {
    if (!selectedPO) return;
    const items = Object.entries(returnItems).filter(([, qty]) => qty > 0).map(([id, qty]) => ({ purchaseOrderItemId: id, quantity: qty }));
    if (items.length === 0 || !returnReason.trim()) { toast("Enter quantities and a reason", "error"); return; }
    try {
      await api.post(`/purchase-orders/${selectedPO.id}/return`, { items, reason: returnReason.trim() });
      toast("Return recorded and stock adjusted", "success");
      setShowReturn(false);
      fetchAll();
      refreshSelectedPO(selectedPO.id);
    } catch (err: any) { toast(err?.message || "Failed to return", "error"); }
  };

  const filteredOrders = useMemo(() => statusFilter ? orders.filter((o) => o.status === statusFilter) : orders, [orders, statusFilter]);
  const counts = dashboard?.counts || {};

  return (
    <div className="space-y-4">
      <div className="page-header">
        <div>
          <h2 className="page-title">Purchasing, Shipments & Receiving</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Purchase requests → RFQs → POs → invoices, payments, shipments, landed costing and stock receiving.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={fetchAll} disabled={loading}><RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Refresh</Button>
          <Button variant="success-soft" onClick={() => openWizard(null, null, false)}><Package className="w-4 h-4" /> Receive Stock</Button>
          <Button onClick={() => { setShowCreate(true); if (poForm.items.length === 0) setPoForm((f) => ({ ...f, items: [{ productId: "", productName: "", search: "", quantity: 1, unitCost: 0, unitName: "", purchaseUnit: "", conversionFactor: 1 }] })); }}><Plus className="w-4 h-4" /> New Purchase Order</Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { key: "dashboard", label: "Dashboard" },
          { key: "orders", label: "Purchase Orders" },
          { key: "receipts", label: "Goods Receiving" },
          { key: "invoices", label: "Supplier Invoices" },
          { key: "payments", label: "Payments" },
          { key: "shipments", label: "Shipments" },
          { key: "discrepancies", label: "Discrepancies" },
        ].map((t) => (
          <FilterChip key={t.key} active={view === t.key} onClick={() => setView(t.key as any)}>{t.label}</FilterChip>
        ))}
      </div>

      {view === "dashboard" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-5 gap-3">
            {[
              { label: "Pending quotations", value: counts.pendingQuotations ?? 0, view: "orders" },
              { label: "Awaiting supplier ack.", value: counts.awaitingAcknowledgement ?? 0, view: "orders" },
              { label: "Unpaid supplier invoices", value: counts.unpaidInvoices ?? 0, sub: formatCurrency(counts.unpaidInvoicesValue || 0), view: "invoices" },
              { label: "Pending payments (POs)", value: counts.pendingPayments ?? 0, view: "payments" },
              { label: "Shipments in transit", value: counts.shipmentsInTransit ?? 0, view: "shipments" },
              { label: "Awaiting harbour collection", value: counts.awaitingHarbourCollection ?? 0, view: "shipments" },
              { label: "Awaiting inspection / receiving", value: counts.awaitingInspection ?? 0, view: "shipments" },
              { label: "Partially received POs", value: counts.partiallyReceivedOrders ?? 0, view: "orders" },
              { label: "Open discrepancies", value: counts.openDiscrepancies ?? 0, view: "discrepancies" },
              { label: "Goods receipts", value: counts.receipts ?? 0, view: "receipts" },
            ].map((c) => (
              <button key={c.label} type="button" onClick={() => setView(c.view as any)} className="text-left rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 hover:border-sales transition">
                <p className="text-xs text-slate-400">{c.label}</p>
                <p className="text-2xl font-bold text-slate-800 dark:text-slate-100 mt-1">{c.value}</p>
                {c.sub && <p className="text-xs text-amber-600 mt-1">{c.sub}</p>}
              </button>
            ))}
          </div>
          <Card><CardBody>
            <h3 className="font-semibold mb-3">Recent purchase orders</h3>
            <div className="space-y-2">
              {(dashboard?.orders || []).slice(0, 10).map((o: any) => (
                <button key={o.id} type="button" onClick={() => { const full = orders.find((x) => x.id === o.id); if (full) openPO(full); }} className="w-full flex flex-wrap items-center gap-3 justify-between text-sm rounded-xl bg-slate-50 dark:bg-slate-700/40 px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-700">
                  <span className="font-mono font-semibold">{o.poNumber}</span>
                  <span className="flex-1 truncate text-slate-500">{o.supplier}</span>
                  <Badge variant={statusVariant(o.status)}>{o.receivingStatus || o.status}</Badge>
                  <span className="font-medium">{formatCurrency(o.total)}</span>
                </button>
              ))}
              {(dashboard?.orders || []).length === 0 && <p className="text-sm text-slate-400">No purchase orders yet.</p>}
            </div>
          </CardBody></Card>
        </div>
      )}

      {view === "orders" && (
        <>
          <div className="flex flex-wrap gap-2">
            {["", "draft", "pending_approval", "approved", "sent", "acknowledged", "accepted", "partial", "received", "cancelled"].map((s) => (
              <FilterChip key={s} active={statusFilter === s} onClick={() => setStatusFilter(s)}>{s ? s.replace(/_/g, " ") : "All"}</FilterChip>
            ))}
          </div>
          <TableContainer>
            <TableScroll>
              <Table>
                <THead>
                  <Tr>
                    <Th className="p-4">PO #</Th>
                    <Th className="p-4">Supplier</Th>
                    <Th className="p-4">Workflow</Th>
                    <Th className="p-4">Receiving</Th>
                    <Th className="p-4">Payment</Th>
                    <Th className="p-4">Total</Th>
                    <Th className="p-4">Date</Th>
                    <Th className="p-4">Actions</Th>
                  </Tr>
                </THead>
                <TBody>
                  {filteredOrders.map((po) => {
                    const receivable = PO_RECEIVABLE.includes(po.status) && po.receivingStatus !== "closed";
                    return (
                      <Tr key={po.id}>
                        <Td className="p-4 font-medium">{po.poNumber}</Td>
                        <Td className="p-4">{po.supplier?.name}</Td>
                        <Td className="p-4"><Badge variant={statusVariant(po.status)} className="capitalize">{po.status.replace(/_/g, " ")}</Badge></Td>
                        <Td className="p-4"><Badge variant={po.receivingStatus === "received" ? "success" : po.receivingStatus === "partial" ? "warning" : "neutral"}>{(po.receivingStatus || "not_received").replace(/_/g, " ")}</Badge></Td>
                        <Td className="p-4">
                          <Badge variant={po.paymentStatus === "paid" ? "success" : po.paymentStatus === "partial" ? "warning" : po.paymentStatus === "overpaid" ? "danger" : "neutral"}>{po.paymentStatus || "unpaid"}</Badge>
                          {po.paidAmount ? <p className="text-[11px] text-slate-500 mt-0.5">{formatCurrency(po.paidAmount)} paid</p> : null}
                        </Td>
                        <Td className="p-4">{formatCurrency(po.total)}</Td>
                        <Td className="p-4 text-slate-500 text-sm">{new Date(po.createdAt).toLocaleDateString()}</Td>
                        <Td className="p-4 space-x-1.5 whitespace-nowrap">
                          <Button variant="ghost" size="xs" className="text-sales" onClick={() => openPO(po)}>View</Button>
                          {po.status === "draft" && <Button variant="ghost" size="xs" className="text-blue-600" onClick={() => poAction(po.id, "submit")}>Submit</Button>}
                          {po.status === "pending_approval" && <Button variant="ghost" size="xs" className="text-green-600" onClick={() => poAction(po.id, "approve")}>Approve</Button>}
                          {po.status === "pending_approval" && <Button variant="ghost" size="xs" className="text-red-600" onClick={() => poAction(po.id, "reject")}>Reject</Button>}
                          {po.status === "approved" && <Button variant="ghost" size="xs" className="text-blue-600" onClick={() => poAction(po.id, "send")}>Send</Button>}
                          {receivable && <Button variant="ghost" size="xs" className="text-green-600" onClick={() => openWizard(po.id, null, true)}>Receive</Button>}
                          {!["cancelled", "received"].includes(po.status) && <Button variant="ghost" size="xs" className="text-purple-600" onClick={() => openPayment(po)}>Pay</Button>}
                          <Button variant="ghost" size="xs" className="text-indigo-600" onClick={() => { setShipmentPoId(po.id); openShipmentModal(po); }}>Ship</Button>
                          <Button variant="ghost" size="xs" className="text-emerald-600" onClick={() => sharePO(po)}><MessageCircle className="w-4 h-4" /></Button>
                        </Td>
                      </Tr>
                    );
                  })}
                  {filteredOrders.length === 0 && <Tr><Td colSpan={8}><EmptyState icon={<Package className="w-8 h-8" />} title="No purchase orders found" /></Td></Tr>}
                </TBody>
              </Table>
            </TableScroll>
          </TableContainer>
        </>
      )}

      {view === "receipts" && (
        <TableContainer>
          <TableScroll>
            <Table>
              <THead><Tr><Th className="p-4">Receipt #</Th><Th className="p-4">PO / Supplier</Th><Th className="p-4">Invoice</Th><Th className="p-4">Lines received / accepted</Th><Th className="p-4">Inventory value</Th><Th className="p-4">Date</Th></Tr></THead>
              <TBody>
                {receipts.map((r) => (
                  <Tr key={r.id}>
                    <Td className="p-4 font-medium">{r.receiptNumber}</Td>
                    <Td className="p-4 text-sm">{r.purchaseOrder?.poNumber || "Direct"} · {r.supplier?.name || r.purchaseOrder?.supplier?.name || "—"}</Td>
                    <Td className="p-4 text-sm">{r.invoiceNumber || "—"}</Td>
                    <Td className="p-4 text-sm">
                      {r.items?.map((i: any) => `${i.product?.name || i.productName} ×${i.acceptedQuantity ?? i.quantityReceived}${i.damagedQuantity ? ` (${i.damagedQuantity} damaged)` : ""}${i.rejectedQuantity ? ` (${i.rejectedQuantity} rejected)` : ""}${i.missingQuantity ? ` (${i.missingQuantity} missing)` : ""}`).join(", ")}
                    </Td>
                    <Td className="p-4 text-sm">{formatCurrency(r.items?.reduce((s: number, i: any) => s + (i.landedUnitCost || i.unitCost || 0) * (i.baseUnitQuantity || i.acceptedQuantity || i.quantityReceived || 0), 0) || 0)}</Td>
                    <Td className="p-4 text-sm text-slate-500">{new Date(r.createdAt).toLocaleString()}</Td>
                  </Tr>
                ))}
                {receipts.length === 0 && <Tr><Td colSpan={6}><EmptyState icon={<Package className="w-8 h-8" />} title="No goods receipts yet" /></Td></Tr>}
              </TBody>
            </Table>
          </TableScroll>
        </TableContainer>
      )}

      {view === "invoices" && (
        <TableContainer>
          <TableScroll>
            <Table>
              <THead><Tr><Th className="p-4">Invoice</Th><Th className="p-4">Supplier / PO</Th><Th className="p-4">Total</Th><Th className="p-4">GST</Th><Th className="p-4">Approval</Th><Th className="p-4">Payment</Th><Th className="p-4">File</Th><Th className="p-4">Actions</Th></Tr></THead>
              <TBody>
                {invoices.map((inv) => (
                  <Tr key={inv.id}>
                    <Td className="p-4"><p className="font-medium">{inv.invoiceNumber}</p><p className="text-xs text-slate-500">{inv.invoiceDate ? new Date(inv.invoiceDate).toLocaleDateString() : new Date(inv.createdAt).toLocaleDateString()}</p></Td>
                    <Td className="p-4 text-sm">{inv.supplier?.name} · {inv.purchaseOrder?.poNumber}</Td>
                    <Td className="p-4">{formatCurrency(inv.amount)}</Td>
                    <Td className="p-4 text-sm">{formatCurrency(inv.gstAmount || 0)}{inv.paidAmount ? <p className="text-[11px] text-emerald-600">{formatCurrency(inv.paidAmount)} paid</p> : null}</Td>
                    <Td className="p-4"><Badge variant={inv.status === "approved" ? "success" : inv.status === "rejected" ? "danger" : "warning"}>{inv.status}</Badge>{inv.rejectionReason && <p className="text-[11px] text-red-500 mt-1">{inv.rejectionReason}</p>}</Td>
                    <Td className="p-4"><Badge variant={inv.paymentStatus === "paid" ? "success" : inv.paymentStatus === "partial" ? "warning" : inv.paymentStatus === "overpaid" ? "danger" : "neutral"}>{inv.paymentStatus || "unpaid"}</Badge></Td>
                    <Td className="p-4">{inv.fileUrl ? <a href={assetUrl(inv.fileUrl)} target="_blank" rel="noreferrer" className="text-sales hover:underline text-sm">View</a> : "—"}</Td>
                    <Td className="p-4 space-x-1.5 whitespace-nowrap">
                      {inv.status === "submitted" && <Button size="xs" variant="success" onClick={() => invoiceAction(inv.id, "approve", inv.purchaseOrder?.id)}>Approve</Button>}
                      {inv.status === "submitted" && <Button size="xs" variant="danger-soft" onClick={() => invoiceAction(inv.id, "reject", inv.purchaseOrder?.id)}>Reject</Button>}
                      {inv.status === "approved" && inv.paymentStatus !== "paid" && inv.purchaseOrder && <Button size="xs" variant="secondary" onClick={() => { const po = orders.find((o) => o.id === inv.purchaseOrder!.id); if (po) openPayment(po, inv.id); }}>Pay invoice</Button>}
                    </Td>
                  </Tr>
                ))}
                {invoices.length === 0 && <Tr><Td colSpan={9}><EmptyState icon={<FileText className="w-8 h-8" />} title="No supplier invoices yet" /></Td></Tr>}
              </TBody>
            </Table>
          </TableScroll>
        </TableContainer>
      )}

      {view === "payments" && (
        <TableContainer>
          <TableScroll>
            <Table>
              <THead><Tr><Th className="p-4">Payment #</Th><Th className="p-4">PO / Supplier</Th><Th className="p-4">Invoice</Th><Th className="p-4">Amount</Th><Th className="p-4">Method / Ref</Th><Th className="p-4">Date</Th><Th className="p-4">Slip</Th></Tr></THead>
              <TBody>
                {payments.map((p) => (
                  <Tr key={p.id}>
                    <Td className="p-4 font-mono text-xs">{p.paymentNumber || p.id.slice(0, 8)}</Td>
                    <Td className="p-4 text-sm">{p.purchaseOrder?.poNumber} · {p.purchaseOrder?.supplier?.name}</Td>
                    <Td className="p-4 text-sm">{p.supplierInvoice?.invoiceNumber || "—"}</Td>
                    <Td className="p-4 font-medium">{formatCurrency(p.amount)} {p.currency}</Td>
                    <Td className="p-4 text-sm">{p.method}{p.reference ? ` · ${p.reference}` : ""}</Td>
                    <Td className="p-4 text-sm text-slate-500">{new Date(p.paymentDate).toLocaleDateString()}</Td>
                    <Td className="p-4">{p.slipUrl ? <Button size="xs" variant="secondary" onClick={() => viewSlip(p.id)}><Upload className="w-3.5 h-3.5" /> View slip</Button> : "—"}</Td>
                  </Tr>
                ))}
                {payments.length === 0 && <Tr><Td colSpan={7}><EmptyState icon={<Wallet className="w-8 h-8" />} title="No payments recorded yet" /></Td></Tr>}
              </TBody>
            </Table>
          </TableScroll>
        </TableContainer>
      )}

      {view === "shipments" && (
        <div className="space-y-3">
          <div className="flex justify-end"><Button size="sm" variant="secondary" onClick={() => openShipmentModal()}><Truck className="w-4 h-4" /> New shipment</Button></div>
          <div className="grid gap-3">
            {shipments.map((s) => (
              <Card key={s.id}><CardBody className="p-4 space-y-2">
                <div className="flex flex-wrap items-center gap-3 justify-between">
                  <div>
                    <p className="font-semibold">{s.shipmentRef || s.id.slice(0, 8)} <span className="text-sm font-normal text-slate-500">· {s.purchaseOrder?.poNumber} · {s.supplier?.name}</span></p>
                    <p className="text-xs text-slate-500 mt-1">
                      Vessel: {s.vesselName || "—"} · Loading: {s.loadingDate ? new Date(s.loadingDate).toLocaleDateString() : "—"} · ETA: {s.deliveryDate ? new Date(s.deliveryDate).toLocaleDateString() : "—"} · Arrived: {s.arrivedAt ? new Date(s.arrivedAt).toLocaleString() : "—"} · Collected: {s.collectedAt ? new Date(s.collectedAt).toLocaleString() : "—"}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Route: {s.originPort || "—"} → {s.destinationHarbour || "—"} · Packages: {s.packageCount ?? "—"} · Contact: {s.contactPerson || "—"} {s.contactNumber || ""}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Items: {(s.items || []).map((i) => `${i.product?.name || i.productName} ×${i.quantity}`).join(", ") || "Not itemised"}
                    </p>
                    {s.loadingInstructions && <p className="text-xs text-slate-500 mt-1">Loading instructions: {s.loadingInstructions}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2 items-center">
                    <Badge variant={s.status === "completed" || s.status === "delivered" ? "success" : s.status === "arrived_harbour" || s.status === "collected" ? "warning" : "primary"}>{s.status.replace(/_/g, " ")}</Badge>
                    {["loading_arranged", "confirmed", "shipped", "draft"].includes(s.status) && <Button size="xs" variant="secondary" onClick={() => shipmentAction(s.id, "arrived")}>Arrived at harbour</Button>}
                    {s.status === "arrived_harbour" && <Button size="xs" variant="success" onClick={() => shipmentAction(s.id, "collect")}>Confirm collection</Button>}
                    {s.status === "collected" && <Button size="xs" variant="success" onClick={() => openWizard(s.purchaseOrder?.id || null, s.id, true)}>Receive Stock</Button>}
                    {s.attachmentUrl && <a href={assetUrl(s.attachmentUrl)} target="_blank" rel="noreferrer" className="text-xs text-sales underline">Delivery note</a>}
                  </div>
                </div>
              </CardBody></Card>
            ))}
            {shipments.length === 0 && <EmptyState icon={<Truck className="w-8 h-8" />} title="No shipments yet" description="Create a shipment for a purchase order to arrange vessel transport and harbour collection." />}
          </div>
        </div>
      )}

      {view === "discrepancies" && (
        <TableContainer>
          <TableScroll>
            <Table>
              <THead><Tr><Th className="p-4">Type</Th><Th className="p-4">Description</Th><Th className="p-4">Expected → Actual</Th><Th className="p-4">Qty</Th><Th className="p-4">Status</Th><Th className="p-4">Actions</Th></Tr></THead>
              <TBody>
                {discrepancies.map((d) => (
                  <Tr key={d.id}>
                    <Td className="p-4 capitalize">{d.type.replace(/_/g, " ")}</Td>
                    <Td className="p-4 text-sm">{d.description || "—"}{d.resolutionNotes && <p className="text-xs text-slate-400 mt-1">{d.resolutionNotes}</p>}</Td>
                    <Td className="p-4 text-sm">{d.expectedValue != null ? `${formatCurrency(d.expectedValue)} → ${formatCurrency(d.actualValue || 0)}` : "—"}</Td>
                    <Td className="p-4">{d.quantity ?? "—"}</Td>
                    <Td className="p-4"><Badge variant={d.status === "resolved" || d.status === "accepted" ? "success" : d.status === "rejected" ? "danger" : "warning"}>{d.status.replace(/_/g, " ")}</Badge></Td>
                    <Td className="p-4 space-x-1.5">
                      {["accepted", "rejected", "replacement_requested", "claim_recorded", "resolved"].map((st) => (
                        <Button key={st} size="xs" variant="secondary" onClick={async () => {
                          try { await api.put(`/purchasing/discrepancies/${d.id}`, { status: st }); toast("Discrepancy updated", "success"); fetchAll(); }
                          catch (err: any) { toast(err?.message || "Failed", "error"); }
                        }}>{st.replace(/_/g, " ")}</Button>
                      ))}
                    </Td>
                  </Tr>
                ))}
                {discrepancies.length === 0 && <Tr><Td colSpan={6}><EmptyState title="No discrepancies recorded" /></Td></Tr>}
              </TBody>
            </Table>
          </TableScroll>
        </TableContainer>
      )}

      {/* ── New Purchase Order ─────────────────────────── */}
      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="New Purchase Order" size="xl" footer={
        <div className="flex gap-2 w-full">
          <Button className="flex-1" onClick={createPO} loading={creatingPO} disabled={creatingPO}>Create Purchase Order</Button>
          <Button variant="secondary" onClick={() => setShowCreate(false)}>Cancel</Button>
        </div>
      }>
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="relative">
              <Label>Supplier *</Label>
              <Input value={poForm.supplierId ? (suppliers.find((s) => s.id === poForm.supplierId)?.name || "") : poForm.supplierSearch}
                onChange={(e) => { setPoForm((f) => ({ ...f, supplierSearch: e.target.value, supplierId: "" })); setShowSupplierDropdown(true); }}
                onFocus={() => setShowSupplierDropdown(true)} placeholder="Search supplier..." />
              {showSupplierDropdown && (
                <div className="absolute z-20 top-full mt-1 left-0 right-0 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                  {suppliers.filter((s) => !poForm.supplierSearch || s.name.toLowerCase().includes(poForm.supplierSearch.toLowerCase())).map((s) => (
                    <button key={s.id} type="button" className="w-full text-left px-3 py-2 text-sm hover:bg-sales-light dark:hover:bg-sales/20"
                      onClick={() => { setPoForm((f) => ({ ...f, supplierId: s.id, supplierSearch: "", boatName: f.boatName || "" })); setShowSupplierDropdown(false); }}>{s.name}</button>
                  ))}
                </div>
              )}
            </div>
            <div><Label>Tax</Label><Input type="number" step="0.01" value={poForm.tax || ""} onChange={(e) => setPoForm((f) => ({ ...f, tax: Number(e.target.value) }))} /></div>
            <div><Label>Notes</Label><Input value={poForm.notes} onChange={(e) => setPoForm((f) => ({ ...f, notes: e.target.value }))} /></div>
            <div><Label>Delivery address</Label><Input value={poForm.deliveryAddress} onChange={(e) => setPoForm((f) => ({ ...f, deliveryAddress: e.target.value }))} /></div>
            <div><Label>Boat / vessel</Label><Input value={poForm.boatName} onChange={(e) => setPoForm((f) => ({ ...f, boatName: e.target.value }))} /></div>
            <div><Label>Island / destination harbour</Label><Input value={poForm.island} onChange={(e) => setPoForm((f) => ({ ...f, island: e.target.value }))} /></div>
            <div><Label>Island code</Label><Input value={poForm.islandCode} onChange={(e) => setPoForm((f) => ({ ...f, islandCode: e.target.value }))} /></div>
            <div><Label>Contact number</Label><Input value={poForm.contactNumber} onChange={(e) => setPoForm((f) => ({ ...f, contactNumber: e.target.value }))} /></div>
            <div><Label>Package label / instructions</Label><Input value={poForm.packageLabel} onChange={(e) => setPoForm((f) => ({ ...f, packageLabel: e.target.value }))} placeholder="e.g. FRAGILE" /></div>
          </div>
          <div>
            <div className="flex items-center justify-between mb-2">
              <Label>Items</Label>
              <Button type="button" size="sm" variant="secondary" onClick={addPoItem}>+ Add item</Button>
            </div>
            <div className="space-y-2">
              {poForm.items.map((item, i) => (
                <div key={i} className="grid grid-cols-12 gap-2 items-end">
                  <div className="col-span-4 relative">
                    <Input value={item.productId ? item.productName : item.search}
                      placeholder="Search product or type free-text item name"
                      onChange={(e) => {
                        const v = e.target.value;
                        updatePoItem(i, { search: v, productId: "", productName: v });
                        setOpenProductDropdown((prev) => ({ ...prev, [i]: true }));
                      }}
                      onFocus={() => setOpenProductDropdown((prev) => ({ ...prev, [i]: true }))} />
                    {openProductDropdown[i] && (item.search || !item.productId) && (
                      <div className="absolute z-20 top-full mt-1 left-0 right-0 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg max-h-40 overflow-y-auto">
                        {products.filter((p) => !item.search || p.name.toLowerCase().includes(item.search.toLowerCase()) || (p.sku || "").toLowerCase().includes(item.search.toLowerCase()) || (p.barcode || "").toLowerCase().includes(item.search.toLowerCase())).slice(0, 20).map((p) => (
                          <button key={p.id} type="button" className="w-full text-left px-3 py-2 text-sm hover:bg-sales-light dark:hover:bg-sales/20 flex justify-between" onClick={() => selectPoProduct(i, p)}>
                            <span className="truncate">{p.name}</span><span className="text-xs text-slate-400">{p.sku || p.barcode || ""}</span>
                          </button>
                        ))}
                        {item.search && <p className="px-3 py-1.5 text-xs text-slate-400">No match — will be saved as free-text item “{item.search}”</p>}
                      </div>
                    )}
                  </div>
                  <div className="col-span-2"><Input type="number" step="0.0001" placeholder="Qty" value={item.quantity || ""} onChange={(e) => updatePoItem(i, { quantity: Number(e.target.value) })} /></div>
                  <div className="col-span-2"><Input type="number" step="0.01" placeholder="Unit cost" value={item.unitCost || ""} onChange={(e) => updatePoItem(i, { unitCost: Number(e.target.value) })} /></div>
                  <div className="col-span-1"><Input placeholder="Unit" value={item.purchaseUnit} onChange={(e) => updatePoItem(i, { purchaseUnit: e.target.value, unitName: e.target.value })} /></div>
                  <div className="col-span-1"><Input type="number" step="0.0001" title="Base units per purchase unit" value={item.conversionFactor} onChange={(e) => updatePoItem(i, { conversionFactor: Number(e.target.value) || 1 })} /></div>
                  <div className="col-span-1 text-right text-sm font-medium">{formatCurrency((item.quantity || 0) * (item.unitCost || 0))}</div>
                  <div className="col-span-1 text-right"><button type="button" className="text-red-500" onClick={() => setPoForm((f) => ({ ...f, items: f.items.filter((_, idx) => idx !== i) }))}>✕</button></div>
                </div>
              ))}
              {poForm.items.length === 0 && <p className="text-sm text-slate-400">Add at least one item.</p>}
            </div>
          </div>
        </div>
      </Modal>

      {/* ── PO Detail ─────────────────────────────────── */}
      <Modal open={!!selectedPO && !showReturn} onClose={() => setSelectedPO(null)} title={selectedPO ? `${selectedPO.poNumber} · ${selectedPO.supplier?.name}` : ""} size="xl" footer={
        selectedPO ? (
          <div className="flex flex-wrap gap-2 w-full">
            {selectedPO.status === "draft" && <Button onClick={() => poAction(selectedPO.id, "submit")}>Submit for approval</Button>}
            {selectedPO.status === "pending_approval" && <>
              <Button variant="success" onClick={() => poAction(selectedPO.id, "approve")}>Approve</Button>
              <Button variant="danger" onClick={() => poAction(selectedPO.id, "reject")}>Reject</Button>
            </>}
            {selectedPO.status === "approved" && <Button variant="success" onClick={() => poAction(selectedPO.id, "send")}>Send to supplier</Button>}
            {PO_RECEIVABLE.includes(selectedPO.status) && selectedPO.receivingStatus !== "closed" && <Button variant="success" onClick={() => openWizard(selectedPO.id, null, true)}>Receive goods</Button>}
            {!["cancelled", "received"].includes(selectedPO.status) && <Button variant="warning" onClick={() => openPayment(selectedPO)}>Record payment</Button>}
            {!["cancelled", "received"].includes(selectedPO.status) && <Button variant="secondary" onClick={() => openShipmentModal(selectedPO)}>Create shipment</Button>}
            {["partial", "received"].includes(selectedPO.status) && <Button variant="warning" onClick={() => openReturn(selectedPO)}>Return</Button>}
            {!["cancelled", "received"].includes(selectedPO.status) && selectedPO.receivingStatus !== "closed" && <Button variant="secondary" onClick={() => poAction(selectedPO.id, "close")}>Close with outstanding</Button>}
            <Button variant="ghost" onClick={() => setSelectedPO(null)}>Close</Button>
          </div>
        ) : <Button variant="secondary" onClick={() => setSelectedPO(null)}>Close</Button>
      }>
        {selectedPO && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
              <div><span className="text-slate-400">Workflow</span><p><Badge variant={statusVariant(selectedPO.status)}>{selectedPO.status.replace(/_/g, " ")}</Badge></p></div>
              <div><span className="text-slate-400">Receiving</span><p><Badge variant={selectedPO.receivingStatus === "received" || selectedPO.receivingStatus === "closed" ? "success" : selectedPO.receivingStatus === "partial" ? "warning" : "neutral"}>{selectedPO.receivingStatus || "not_received"}</Badge></p></div>
              <div><span className="text-slate-400">Payment</span><p><Badge variant={selectedPO.paymentStatus === "paid" ? "success" : selectedPO.paymentStatus === "partial" ? "warning" : selectedPO.paymentStatus === "overpaid" ? "danger" : "neutral"}>{selectedPO.paymentStatus || "unpaid"}</Badge> <span className="text-xs text-slate-500">{formatCurrency(selectedPO.paidAmount || 0)} / {formatCurrency(selectedPO.total)}</span></p></div>
              <div><span className="text-slate-400">Total</span><p className="font-bold text-lg">{formatCurrency(selectedPO.total)}</p></div>
              {(selectedPO.deliveryAddress || selectedPO.boatName || selectedPO.island) && (
                <div className="col-span-2 md:col-span-4"><span className="text-slate-400">Delivery / vessel:</span> <span>{[selectedPO.deliveryAddress, selectedPO.boatName, selectedPO.island, selectedPO.islandCode, selectedPO.contactNumber, selectedPO.packageLabel].filter(Boolean).join(" · ")}</span></div>
              )}
              {selectedPO.notes && <div className="col-span-2 md:col-span-4"><span className="text-slate-400">Notes:</span> {selectedPO.notes}</div>}
            </div>

            <div>
              <h4 className="font-semibold mb-2">Items</h4>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs text-slate-400 border-b dark:border-slate-700"><th className="py-2">Product</th><th className="py-2 text-right">Ordered</th><th className="py-2 text-right">Received</th><th className="py-2 text-right">Returned</th><th className="py-2 text-right">Unit cost</th><th className="py-2">Unit / conversion</th></tr></thead>
                  <tbody>
                    {selectedPO.items.map((i: any) => (
                      <tr key={i.id} className="border-b border-slate-100 dark:border-slate-800">
                        <td className="py-2">{i.product?.name || i.productName || "Item"}</td>
                        <td className="py-2 text-right">{i.quantity}</td>
                        <td className="py-2 text-right">{i.receivedQuantity || 0}</td>
                        <td className="py-2 text-right">{i.returnedQuantity || 0}</td>
                        <td className="py-2 text-right">{formatCurrency(i.unitCost)}</td>
                        <td className="py-2 text-xs text-slate-500">{[i.purchaseUnit || i.unitName, i.conversionFactor > 1 ? `× ${i.conversionFactor} base units` : null].filter(Boolean).join(" · ") || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {selectedPO.deliveries && selectedPO.deliveries.length > 0 && (
              <div>
                <h4 className="font-semibold mb-2">Shipments</h4>
                {selectedPO.deliveries.map((s: any) => (
                  <div key={s.id} className="text-sm bg-slate-50 dark:bg-slate-800/60 rounded-xl px-3 py-2 mb-1">
                    <span className="font-medium">{s.shipmentRef || s.id.slice(0, 8)}</span> · {s.status} · vessel {s.vesselName || "—"} · arrived {s.arrivedAt ? new Date(s.arrivedAt).toLocaleDateString() : "—"} · collected {s.collectedAt ? new Date(s.collectedAt).toLocaleDateString() : "—"}
                  </div>
                ))}
              </div>
            )}

            {selectedPO.invoices && selectedPO.invoices.length > 0 && (
              <div>
                <h4 className="font-semibold mb-2">Supplier invoices</h4>
                {selectedPO.invoices.map((inv: any) => (
                  <div key={inv.id} className="text-sm bg-slate-50 dark:bg-slate-800/60 rounded-xl px-3 py-2 mb-1 flex flex-wrap items-center justify-between gap-2">
                    <span><b>{inv.invoiceNumber}</b> · {formatCurrency(inv.amount)} · {inv.status}</span>
                    <span className="flex items-center gap-2">
                      <Badge variant={inv.paymentStatus === "paid" ? "success" : inv.paymentStatus === "partial" ? "warning" : "neutral"}>{inv.paymentStatus || "unpaid"}</Badge>
                      {inv.status === "submitted" && <Button size="xs" variant="success" onClick={() => invoiceAction(inv.id, "approve", selectedPO.id)}>Approve</Button>}
                      {inv.status === "approved" && inv.paymentStatus !== "paid" && <Button size="xs" variant="secondary" onClick={() => openPayment(selectedPO, inv.id)}>Pay</Button>}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {selectedPO.payments && selectedPO.payments.length > 0 && (
              <div>
                <h4 className="font-semibold mb-2">Payments</h4>
                {selectedPO.payments.map((p: any) => (
                  <div key={p.id} className="text-sm bg-slate-50 dark:bg-slate-800/60 rounded-xl px-3 py-2 mb-1 flex items-center justify-between gap-2">
                    <span>{p.paymentNumber} · {formatCurrency(p.amount)} {p.currency} · {p.method}{p.reference ? ` · ${p.reference}` : ""} · {new Date(p.paymentDate).toLocaleDateString()}</span>
                    {p.slipUrl && <Button size="xs" variant="secondary" onClick={() => viewSlip(p.id)}>View slip</Button>}
                  </div>
                ))}
              </div>
            )}

            {selectedPO.receipts && selectedPO.receipts.length > 0 && (
              <div>
                <h4 className="font-semibold mb-2">Goods receipts</h4>
                {selectedPO.receipts.map((r: any) => (
                  <div key={r.id} className="text-sm bg-slate-50 dark:bg-slate-800/60 rounded-xl px-3 py-2 mb-1">
                    <b>{r.receiptNumber}</b> · {new Date(r.createdAt).toLocaleString()} · {r.items.map((i: any) => `${i.product?.name || i.productName} accepted ${i.acceptedQuantity ?? i.quantityReceived}${i.damagedQuantity ? ` / damaged ${i.damagedQuantity}` : ""}`).join(", ")}
                  </div>
                ))}
              </div>
            )}

            {selectedPOReconciliation && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-sm">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="font-semibold flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> Three-way reconciliation</h4>
                  <Badge variant={selectedPOReconciliation.hasMaterialDiscrepancy ? "warning" : "success"}>{selectedPOReconciliation.hasMaterialDiscrepancy ? "Discrepancy highlighted" : "Matched"}</Badge>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                  <div><span className="text-slate-400">PO total</span><p className="font-medium">{formatCurrency(selectedPOReconciliation.purchaseOrder?.total || 0)}</p></div>
                  <div><span className="text-slate-400">Invoiced</span><p className="font-medium">{formatCurrency(selectedPOReconciliation.invoicedTotal || 0)}</p></div>
                  <div><span className="text-slate-400">Invoice variance</span><p className="font-medium">{formatCurrency(selectedPOReconciliation.invoiceVariance || 0)}</p></div>
                  <div><span className="text-slate-400">Accepted base qty</span><p className="font-medium">{selectedPOReconciliation.acceptedBase ?? 0}</p></div>
                </div>
              </div>
            )}

            {["sent", "partial", "received", "acknowledged", "accepted"].includes(selectedPO.status) && (
              <div>
                <h4 className="font-semibold mb-2">Messages with supplier</h4>
                <div className="max-h-32 overflow-y-auto space-y-1.5 mb-2">
                  {poMessages.length === 0 && <p className="text-sm text-slate-400">No messages yet.</p>}
                  {poMessages.map((m) => (
                    <div key={m.id} className={`text-sm rounded-xl px-3 py-2 ${m.senderRole === "buyer" ? "bg-sales-light text-sales ml-8" : "bg-slate-100 dark:bg-slate-700/60 mr-8"}`}>
                      <p>{m.body}</p><p className="text-[11px] opacity-70 mt-0.5">{m.senderName} · {new Date(m.createdAt).toLocaleString()}</p>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Input value={msgText} onChange={(e) => setMsgText(e.target.value)} placeholder="Reply to supplier..." />
                  <Button size="sm" disabled={!msgText.trim()} onClick={async () => {
                    try { await api.post(`/purchase-orders/${selectedPO.id}/messages`, { body: msgText.trim() }); setMsgText(""); refreshSelectedPO(selectedPO.id); } catch { toast("Failed to send message", "error"); }
                  }}>Send</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ── Payment Modal ─────────────────────────────── */}
      <Modal open={!!paymentTarget} onClose={() => setPaymentTarget(null)} title={paymentTarget ? `Record Payment — ${paymentTarget.poNumber}` : ""} size="md" footer={
        <div className="flex gap-2 w-full">
          <Button variant="secondary" className="flex-1" onClick={() => setPaymentTarget(null)}>Cancel</Button>
          <Button variant="success" className="flex-1" onClick={recordPayment} loading={payLoading} disabled={payLoading || payForm.amount <= 0}>Record Payment</Button>
        </div>
      }>
        {paymentTarget && (
          <div className="space-y-3">
            <p className="text-sm text-slate-500">Total {formatCurrency(paymentTarget.total)} · Paid {formatCurrency(paymentTarget.paidAmount || 0)} · Outstanding {formatCurrency(Math.max(0, paymentTarget.total - (paymentTarget.paidAmount || 0)))}</p>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Amount *</Label><Input type="number" step="0.01" value={payForm.amount || ""} onChange={(e) => setPayForm((f) => ({ ...f, amount: Number(e.target.value) }))} /></div>
              <div><Label>Payment date</Label><Input type="date" value={payForm.paymentDate} onChange={(e) => setPayForm((f) => ({ ...f, paymentDate: e.target.value }))} /></div>
              <div>
                <Label>Method</Label>
                <select value={payForm.method} onChange={(e) => setPayForm((f) => ({ ...f, method: e.target.value }))} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm">
                  <option value="bank_transfer">Bank Transfer</option><option value="cash">Cash</option><option value="mobile">Mobile Wallet</option><option value="cheque">Cheque</option><option value="other">Other</option>
                </select>
              </div>
              <div><Label>Currency</Label><Input value={payForm.currency} onChange={(e) => setPayForm((f) => ({ ...f, currency: e.target.value }))} /></div>
              <div><Label>Reference / transaction no.</Label><Input value={payForm.reference} onChange={(e) => setPayForm((f) => ({ ...f, reference: e.target.value }))} placeholder="e.g. MIB-TRF-123456" /></div>
              <div>
                <Label>Apply to invoice (optional)</Label>
                <select value={payForm.supplierInvoiceId} onChange={(e) => setPayForm((f) => ({ ...f, supplierInvoiceId: e.target.value }))} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm">
                  <option value="">No specific invoice</option>
                  {(paymentTarget.invoices || []).map((inv: any) => <option key={inv.id} value={inv.id}>{inv.invoiceNumber} · {formatCurrency(inv.amount)} · {inv.status}</option>)}
                </select>
              </div>
              <div className="col-span-2"><Label>Notes</Label><Input value={payForm.notes} onChange={(e) => setPayForm((f) => ({ ...f, notes: e.target.value }))} /></div>
              <div className="col-span-2">
                <Label>Payment slip</Label>
                <div className="flex items-center gap-2 mt-1">
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer text-sm">
                    <Upload className="w-4 h-4" /> {slipUploading ? "Uploading..." : payForm.slipUrl ? "Replace slip" : "Upload slip"}
                    <input type="file" accept="image/*,application/pdf" className="hidden" disabled={slipUploading} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadSlip(f); }} />
                  </label>
                  {payForm.slipUrl && <span className="text-xs text-emerald-600">Attached: {payForm.slipOriginalName || "payment slip"}</span>}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">Payment slips are stored privately and only visible to the buyer and the relevant supplier.</p>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Shipment Modal ────────────────────────────── */}
      <Modal open={shipmentModalOpen} onClose={() => setShipmentModalOpen(false)} title="Create Shipment" description="Multiple shipments can be arranged against one purchase order." size="lg" footer={
        <div className="flex gap-2 w-full">
          <Button className="flex-1" onClick={createShipment} loading={shipmentSaving} disabled={shipmentSaving || !shipmentPoId}>Create Shipment</Button>
          <Button variant="secondary" onClick={() => setShipmentModalOpen(false)}>Cancel</Button>
        </div>
      }>
        <div className="space-y-3">
          <div>
            <Label>Purchase order *</Label>
            <select value={shipmentPoId} onChange={(e) => {
              const id = e.target.value; setShipmentPoId(id);
              const po = orders.find((o) => o.id === id);
              setShipmentForm((f) => ({ ...f, items: (po?.items || []).map((i: any) => ({ purchaseOrderItemId: i.id, productId: i.productId || undefined, productName: i.product?.name || i.productName || "Item", quantity: Math.max(0, (i.quantity || 0) - (i.receivedQuantity || 0)) })) }));
            }} className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
              <option value="">Select purchase order...</option>
              {orders.filter((o) => o.status !== "cancelled").map((o) => <option key={o.id} value={o.id}>{o.poNumber} · {o.supplier?.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <div><Label>Shipment reference</Label><Input value={shipmentForm.shipmentRef} onChange={(e) => setShipmentForm((f) => ({ ...f, shipmentRef: e.target.value }))} placeholder="Auto if blank" /></div>
            <div>
              <Label>Status</Label>
              <select value={shipmentForm.status} onChange={(e) => setShipmentForm((f) => ({ ...f, status: e.target.value }))} className="w-full h-10 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                {SHIPMENT_STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
              </select>
            </div>
            <div><Label>Vessel / boat name</Label><Input value={shipmentForm.vesselName} onChange={(e) => setShipmentForm((f) => ({ ...f, vesselName: e.target.value }))} /></div>
            <div><Label>Loading date</Label><Input type="date" value={shipmentForm.loadingDate} onChange={(e) => setShipmentForm((f) => ({ ...f, loadingDate: e.target.value }))} /></div>
            <div><Label>Expected arrival</Label><Input type="date" value={shipmentForm.expectedArrivalDate} onChange={(e) => setShipmentForm((f) => ({ ...f, expectedArrivalDate: e.target.value }))} /></div>
            <div><Label>Actual arrival</Label><Input type="date" value={shipmentForm.actualArrivalDate} onChange={(e) => setShipmentForm((f) => ({ ...f, actualArrivalDate: e.target.value }))} /></div>
            <div><Label>Origin port / harbour</Label><Input value={shipmentForm.originPort} onChange={(e) => setShipmentForm((f) => ({ ...f, originPort: e.target.value }))} /></div>
            <div><Label>Destination harbour / island</Label><Input value={shipmentForm.destinationHarbour} onChange={(e) => setShipmentForm((f) => ({ ...f, destinationHarbour: e.target.value }))} /></div>
            <div><Label>Contact person</Label><Input value={shipmentForm.contactPerson} onChange={(e) => setShipmentForm((f) => ({ ...f, contactPerson: e.target.value }))} /></div>
            <div><Label>Contact number</Label><Input value={shipmentForm.contactNumber} onChange={(e) => setShipmentForm((f) => ({ ...f, contactNumber: e.target.value }))} /></div>
            <div><Label>Package count</Label><Input type="number" value={shipmentForm.packageCount} onChange={(e) => setShipmentForm((f) => ({ ...f, packageCount: e.target.value }))} /></div>
            <div><Label>Package label</Label><Input value={shipmentForm.packageLabel} onChange={(e) => setShipmentForm((f) => ({ ...f, packageLabel: e.target.value }))} /></div>
          </div>
          <div><Label>Loading instructions</Label><Input value={shipmentForm.loadingInstructions} onChange={(e) => setShipmentForm((f) => ({ ...f, loadingInstructions: e.target.value }))} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Note</Label><Input value={shipmentForm.note} onChange={(e) => setShipmentForm((f) => ({ ...f, note: e.target.value }))} /></div>
            <div><Label>Delivery notes</Label><Input value={shipmentForm.deliveryNotes} onChange={(e) => setShipmentForm((f) => ({ ...f, deliveryNotes: e.target.value }))} /></div>
          </div>
          {shipmentForm.items.length > 0 && (
            <div>
              <Label>Shipment contents (partial shipments supported)</Label>
              <div className="space-y-1.5 mt-1">
                {shipmentForm.items.map((it, i) => (
                  <div key={i} className="flex items-center gap-3 text-sm bg-slate-50 dark:bg-slate-800/60 rounded-lg px-3 py-2">
                    <span className="flex-1 truncate">{it.productName}</span>
                    <Input type="number" step="0.0001" className="!w-28" value={it.quantity} onChange={(e) => setShipmentForm((f) => ({ ...f, items: f.items.map((x, ix) => ix === i ? { ...x, quantity: Number(e.target.value) } : x) }))} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* ── Return Modal ──────────────────────────────── */}
      {showReturn && selectedPO && (
        <Modal open onClose={() => setShowReturn(false)} title={`Return Goods — ${selectedPO.poNumber}`} size="md" footer={
          <div className="flex gap-2 w-full">
            <Button variant="secondary" className="flex-1" onClick={() => setShowReturn(false)}>Cancel</Button>
            <Button variant="warning" className="flex-1" onClick={submitReturn}>Return Items</Button>
          </div>
        }>
          <div className="space-y-3">
            {selectedPO.items.map((item: any) => {
              const remaining = (item.receivedQuantity || 0) - (item.returnedQuantity || 0);
              return (
                <div key={item.id} className="flex items-center gap-3 text-sm">
                  <div className="flex-1"><p className="font-medium">{item.product?.name || item.productName}</p><p className="text-xs text-slate-400">Received {item.receivedQuantity || 0} · Returnable {remaining}</p></div>
                  <Input type="number" step="0.0001" min={0} max={remaining} className="!w-24" value={returnItems[item.id] || 0} onChange={(e) => setReturnItems((prev) => ({ ...prev, [item.id]: Math.min(remaining, Math.max(0, Number(e.target.value))) }))} />
                </div>
              );
            })}
            <div><Label>Reason for return *</Label><Input value={returnReason} onChange={(e) => setReturnReason(e.target.value)} /></div>
          </div>
        </Modal>
      )}

      <ReceiveStockWizard
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onCompleted={refreshAfterWizard}
        initialPurchaseOrderId={wizardPoId}
        initialShipmentId={wizardShipmentId}
        lockPurchaseOrder={wizardLock}
      />

      <ShareTextModal open={shareText !== null} title="Share Purchase Order" text={shareText || ""} onClose={() => setShareText(null)} />
    </div>
  );
}
