"use client";

import { useEffect, useState } from "react";
import {Package, MessageCircle} from "lucide-react";

import { useForm, useFieldArray } from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {z} from "zod";
import {api, assetUrl} from "@/lib/api";
import {formatCurrency} from "@/lib/currency";
import {useToast} from "@/components/Toast";
import ShareTextModal from "@/components/ShareTextModal";
import {
  Button, Card, CardBody, Badge, statusVariant, Input, Label, Modal,
  Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td, EmptyState, FilterChip,
} from "@/components/ui";

interface Supplier { id: string; name: string; phone?: string }
interface Product { id: string; name: string; sku: string; barcode?: string }
interface POItem { id?: string; productId: string; product?: Product; quantity: number; unitCost: number; totalCost: number; receivedQuantity?: number; returnedQuantity?: number }
interface PurchaseOrder {
  id: string; poNumber: string; supplier: { id: string; name: string }; status: string;
  subtotal: number; tax: number; total: number; notes: string; items: POItem[]; receipts: GoodsReceipt[]; createdAt: string;
  approvedBy?: string; approvedAt?: string; rejectionReason?: string;
  paymentStatus?: string; paidAmount?: number; paymentMethod?: string; paymentReference?: string; paidAt?: string;
}
interface GoodsReceipt {
  id: string; receiptNumber: string; notes: string; invoiceNumber?: string; invoiceDate?: string;
  subtotalExclGst?: number; gstAmount?: number; freightCost?: number;
  items: { product: { name: string }; quantityReceived: number; unitCost: number }[]; createdAt: string;
}
interface GoodsReceiptRow extends GoodsReceipt {
  purchaseOrder?: { poNumber: string; supplier?: { name: string } } | null;
}
interface DeliveryRow {
  id: string; status: string; deliveryDate?: string | null; note?: string | null; shippedAt?: string | null;
  supplier?: { name: string } | null; purchaseOrder?: { poNumber: string } | null; createdAt: string;
}
interface SupInvoiceRow {
  id: string; invoiceNumber: string; invoiceDate?: string | null; amount: number; status: string;
  notes?: string | null; fileUrl?: string | null;
  supplier?: { name: string } | null; purchaseOrder?: { poNumber: string } | null; createdAt: string;
}
interface PoMessage {
  id: string; senderRole: string; senderName: string; body: string; createdAt: string;
}

const statusColors: Record<string, string> = {
  draft: "bg-slate-100 text-slate-700",
  pending_approval: "bg-amber-100 text-amber-700",
  approved: "bg-green-100 text-green-700",
  sent: "bg-sales-light text-sales",
  partial: "bg-pending-light text-pending",
  received: "bg-success-light text-success",
  cancelled: "bg-alert-light text-alert",
};

const poSchema = z.object({
  supplierId: z.string().min(1, "Supplier is required"),
  notes: z.string().optional(),
  tax: z.coerce.number().optional(),
  items: z.array(z.object({
    productId: z.string().min(1, "Product is required"),
    quantity: z.coerce.number().min(1, "Min 1"),
    unitCost: z.coerce.number().min(0, "Min 0"),
  })).min(1, "At least one item"),
});

const receiptSchema = z.object({
  invoiceNumber: z.string().optional(),
  invoiceDate: z.string().optional(),
  subtotalExclGst: z.coerce.number().optional(),
  gstAmount: z.coerce.number().optional(),
  freightCost: z.coerce.number().optional(),
  unitPriceIncludesTax: z.coerce.boolean().optional(),
  allocateCosts: z.coerce.boolean().optional(),
  items: z.array(z.object({
    purchaseOrderItemId: z.string(),
    productId: z.string(),
    quantityReceived: z.coerce.number().min(0),
    unitCost: z.coerce.number(),
  })),
});

type POForm = z.infer<typeof poSchema>;
type ReceiptForm = z.infer<typeof receiptSchema>;

export default function PurchasingPage() {
  const {toast} = useToast();
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [selectedPO, setSelectedPO] = useState<PurchaseOrder | null>(null);
  const [showReceipt, setShowReceipt] = useState(false);
  const [showDirectReceipt, setShowDirectReceipt] = useState(false);
  const [drForm, setDrForm] = useState({
    invoiceNumber: "",
    invoiceDate: "",
    subtotalExclGst: 0,
    gstAmount: 0,
    freightCost: 0,
    notes: "",
    unitPriceIncludesTax: false,
    allocateCosts: false,
    items: [] as { productId: string; productName: string; quantityReceived: number; unitCost: number }[],
  });
  const [drProductSearch, setDrProductSearch] = useState<Record<number, string>>({});
  const [drShowDropdown, setDrShowDropdown] = useState<Record<number, boolean>>({});
  const [drSubmitting, setDrSubmitting] = useState(false);
  const [showReturn, setShowReturn] = useState(false);
  const [returnReason, setReturnReason] = useState("");
  const [returnItems, setReturnItems] = useState<Record<string, number>>({});
  const [returnLoading, setReturnLoading] = useState(false);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [supplierSearch, setSupplierSearch] = useState("");
  const [showSupplierDropdown, setShowSupplierDropdown] = useState(false);
  const [productSearch, setProductSearch] = useState<Record<number, string>>({});
  const [showProductDropdown, setShowProductDropdown] = useState<Record<number, boolean>>({});
  const [paymentTarget, setPaymentTarget] = useState<PurchaseOrder | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState("bank_transfer");
  const [payReference, setPayReference] = useState("");
  const [payLoading, setPayLoading] = useState(false);
  const [shareText, setShareText] = useState<string | null>(null);
  const [view, setView] = useState<"orders" | "receipts" | "deliveries" | "supInvoices">("orders");
  const [receipts, setReceipts] = useState<GoodsReceiptRow[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRow[]>([]);
  const [supInvoices, setSupInvoices] = useState<SupInvoiceRow[]>([]);
  const [poMessages, setPoMessages] = useState<PoMessage[]>([]);
  const [msgText, setMsgText] = useState("");
  const [msgSending, setMsgSending] = useState(false);

  const poForm = useForm<POForm>({ resolver: zodResolver(poSchema), defaultValues: { supplierId: "", notes: "", tax: 0, items: [{ productId: "", quantity: 1, unitCost: 0 }] } });
  const { fields: poItemFields, append: appendPoItem, remove: removePoItem } = useFieldArray({ control: poForm.control, name: "items" });
  const poItems = poForm.watch("items");
  const poSubtotal = poItems.reduce((s, i) => s + (i.quantity || 0) * (i.unitCost || 0), 0);

  const receiptForm = useForm<ReceiptForm>({ resolver: zodResolver(receiptSchema), defaultValues: { invoiceNumber: "", invoiceDate: "", subtotalExclGst: 0, gstAmount: 0, freightCost: 0, unitPriceIncludesTax: false, allocateCosts: false, items: [] } });
  const { fields: receiptFields, replace: replaceReceiptItems } = useFieldArray({ control: receiptForm.control, name: "items" });

  const fetchOrders = () => {
    const url = statusFilter ? `/purchase-orders?status=${statusFilter}` : "/purchase-orders";
    api.get<PurchaseOrder[]>(url).then(setOrders).finally(() => setLoading(false));
  };

  useEffect(() => { fetchOrders(); api.get<Supplier[]>("/suppliers").then(setSuppliers); api.get<Product[]>("/products").then(setProducts); }, []);
  useEffect(() => { fetchOrders(); }, [statusFilter]);

  // Secondary views load lazily when first opened.
  useEffect(() => {
    if (view === "receipts" && receipts.length === 0) api.get<GoodsReceiptRow[]>("/goods-receipts").then(setReceipts).catch(() => {});
    if (view === "deliveries" && deliveries.length === 0) api.get<DeliveryRow[]>("/purchasing/expected-deliveries").then(setDeliveries).catch(() => {});
    if (view === "supInvoices" && supInvoices.length === 0) api.get<SupInvoiceRow[]>("/purchasing/supplier-invoices").then(setSupInvoices).catch(() => {});
  }, [view, receipts.length, deliveries.length, supInvoices.length]);

  // PO message thread.
  useEffect(() => {
    if (selectedPO?.id) {
      api.get<PoMessage[]>(`/purchase-orders/${selectedPO.id}/messages`).then(setPoMessages).catch(() => setPoMessages([]));
    } else {
      setPoMessages([]); setMsgText("");
    }
  }, [selectedPO?.id]);

  const sendPoMessage = async () => {
    if (!selectedPO || !msgText.trim() || msgSending) return;
    setMsgSending(true);
    try {
      const created = await api.post<PoMessage>(`/purchase-orders/${selectedPO.id}/messages`, { body: msgText.trim() });
      setPoMessages((prev) => [...prev, created]);
      setMsgText("");
    } catch { toast("Failed to send message", "error"); }
    setMsgSending(false);
  };

  const handleCreatePO = poForm.handleSubmit(async (data) => {
    try {
      await api.post("/purchase-orders", data);
      setShowCreate(false);
      poForm.reset();
      fetchOrders();
      toast("Purchase order created!", "success");
    } catch { toast("Failed to create PO", "error"); }
  });

  const handleUpdateStatus = async (id: string, status: string) => {
    try {
      await api.put(`/purchase-orders/${id}/status`, {status});
      fetchOrders();
      if (selectedPO?.id === id) setSelectedPO({ ...selectedPO, status });
    } catch { toast("Failed to update status", "error"); }
  };

  const handleSubmitPO = async (id: string) => {
    try {
      const po = await api.post<PurchaseOrder>(`/purchase-orders/${id}/submit`, {});
      fetchOrders();
      if (selectedPO?.id === id) setSelectedPO(po);
      toast(po.status === "approved" ? "PO auto-approved (below threshold)!" : "PO submitted for approval!", "success");
    } catch { toast("Failed to submit PO", "error"); }
  };

  const handleApprovePO = async (id: string) => {
    try {
      const po = await api.post<PurchaseOrder>(`/purchase-orders/${id}/approve`, {});
      fetchOrders();
      if (selectedPO?.id === id) setSelectedPO(po);
      toast("PO approved!", "success");
    } catch { toast("Failed to approve PO", "error"); }
  };

  const handleRejectPO = async (id: string) => {
    const reason = window.prompt("Rejection reason:");
    try {
      await api.post(`/purchase-orders/${id}/reject`, { reason });
      fetchOrders();
      if (selectedPO?.id === id) setSelectedPO(null);
      toast("PO rejected", "success");
    } catch { toast("Failed to reject PO", "error"); }
  };

  const openPayment = (po: PurchaseOrder) => {
    setPaymentTarget(po);
    setPayAmount(Math.max(0, Math.round((po.total - (po.paidAmount || 0)) * 100) / 100));
    setPayMethod("bank_transfer");
    setPayReference("");
  };

  const handleRecordPayment = async () => {
    if (!paymentTarget || payAmount <= 0) return;
    setPayLoading(true);
    try {
      await api.post(`/purchase-orders/${paymentTarget.id}/payment`, { amount: payAmount, method: payMethod, reference: payReference });
      setPaymentTarget(null);
      toast("Payment recorded!", "success");
      fetchOrders();
    } catch { toast("Failed to record payment", "error"); }
    setPayLoading(false);
  };

  const sharePO = (po: PurchaseOrder) => {
    const lines: string[] = [];
    lines.push(`Purchase Order ${po.poNumber}`);
    lines.push(`Supplier: ${po.supplier?.name || "—"}`);
    lines.push(`Date: ${new Date(po.createdAt).toLocaleDateString()}`);
    lines.push("");
    lines.push("Items:");
    for (const i of po.items) {
      lines.push(`- ${i.product?.name || "Item"} x${i.quantity} @ ${formatCurrency(i.unitCost)} = ${formatCurrency(i.totalCost)}`);
    }
    lines.push("");
    lines.push(`Total: ${formatCurrency(po.total)}`);
    if (po.paymentStatus === "unpaid" || po.paymentStatus === "partial") {
      lines.push(`Payment due: ${formatCurrency(Math.max(0, po.total - (po.paidAmount || 0)))}`);
    } else if (po.paymentStatus === "paid") {
      lines.push("Payment: PAID in full");
    }
    if (po.notes) { lines.push(""); lines.push(`Notes: ${po.notes}`); }
    setShareText(lines.join("\n"));
  };

  const openReceiptForm = async (po: PurchaseOrder) => {
    const order = await api.get<PurchaseOrder>(`/purchase-orders/${po.id}`);
    setSelectedPO(order);
    receiptForm.reset({
      invoiceNumber: "", invoiceDate: "", subtotalExclGst: 0, gstAmount: 0, freightCost: 0,
      unitPriceIncludesTax: false, allocateCosts: false,
      items: order.items.map((item) => ({
        purchaseOrderItemId: item.id!, productId: item.productId,
        quantityReceived: item.quantity - (item.receivedQuantity || 0), unitCost: item.unitCost,
      })),
    });
    setShowReceipt(true);
  };

  const handleCreateReceipt = receiptForm.handleSubmit(async (data) => {
    if (!selectedPO) return;
    try {
      await api.post("/goods-receipts", {
        purchaseOrderId: selectedPO.id, notes: "", ...data,
        items: data.items.filter((i) => i.quantityReceived > 0),
      });
      setShowReceipt(false);
      setSelectedPO(null);
      fetchOrders();
      toast("Goods received!", "success");
    } catch { toast("Failed to create receipt", "error"); }
  });

  if (loading) return <p className="text-slate-500 dark:text-slate-400">Loading purchase orders...</p>;

  return (
    <div>
      <div className="page-header">
        <h2 className="page-title">Purchasing</h2>
        <div className="flex gap-2">
          <Button variant="success-soft" onClick={() => setShowDirectReceipt(true)}>+ Direct Receipt</Button>
          <Button onClick={() => setShowCreate(true)}>+ New Purchase Order</Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        <FilterChip active={view === "orders"} onClick={() => setView("orders")}>Purchase Orders</FilterChip>
        <FilterChip active={view === "receipts"} onClick={() => setView("receipts")}>Goods Receipts</FilterChip>
        <FilterChip active={view === "deliveries"} onClick={() => setView("deliveries")}>Expected Deliveries</FilterChip>
        <FilterChip active={view === "supInvoices"} onClick={() => setView("supInvoices")}>Supplier Invoices</FilterChip>
      </div>

      {view === "orders" && (<>
      <div className="flex gap-2 mb-6">
        {["", "draft", "pending_approval", "approved", "sent", "partial", "received", "cancelled"].map((s) => (
          <FilterChip key={s} active={statusFilter === s} onClick={() => setStatusFilter(s)}>
            {s ? s.split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ") : "All"}
          </FilterChip>
        ))}
      </div>

      {showCreate && (
        <Card className="mb-6">
          <CardBody>
            <form onSubmit={handleCreatePO}>
              <h3 className="font-bold mb-4">New Purchase Order</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                <div className="relative">
                  <Input value={supplierSearch} onChange={(e) => { setSupplierSearch(e.target.value); setShowSupplierDropdown(true); poForm.setValue("supplierId", ""); }}
                    onFocus={() => setShowSupplierDropdown(true)} placeholder="Search supplier..." autoComplete="off" />
                  {poForm.watch("supplierId") && (() => {
                    const sel = suppliers.find((s) => s.id === poForm.watch("supplierId"));
                    return sel ? <span className="absolute right-3 top-2.5 text-sm font-medium text-sales dark:text-sales">{sel.name}</span> : null;
                  })()}
                  {showSupplierDropdown && (
                    <div className="absolute z-10 top-full mt-1 left-0 right-0 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto dark:bg-slate-800 dark:border-slate-700">
                      {suppliers.filter((s) => !supplierSearch || s.name.toLowerCase().includes(supplierSearch.toLowerCase()) || s.phone?.includes(supplierSearch)).map((s) => (
                        <button key={s.id} type="button" onClick={() => { poForm.setValue("supplierId", s.id); setSupplierSearch(""); setShowSupplierDropdown(false); }}
                          className="w-full text-left px-4 py-2.5 text-sm hover:bg-sales-light transition dark:text-slate-200 dark:hover:bg-sales/20">{s.name}</button>
                      ))}
                      {suppliers.filter((s) => !supplierSearch || s.name.toLowerCase().includes(supplierSearch.toLowerCase())).length === 0 && (
                        <p className="px-4 py-3 text-sm text-slate-400 dark:text-slate-500">No suppliers match</p>
                      )}
                    </div>
                  )}
                  {poForm.formState.errors.supplierId && <p className="text-red-500 text-sm">{poForm.formState.errors.supplierId.message}</p>}
                </div>
                <Input type="number" placeholder="Tax" {...poForm.register("tax")} />
                <Input placeholder="Notes" {...poForm.register("notes")} />
              </div>

              <h4 className="font-semibold mb-2">Items</h4>
              <div className="space-y-2 mb-4">
                {poItemFields.map((field, i) => (
                  <div key={field.id} className="flex gap-3 items-end">
                    <div className="flex-1 relative">
                      <Input value={productSearch[i] ?? ""} onChange={(e) => { setProductSearch((prev) => ({ ...prev, [i]: e.target.value })); setShowProductDropdown((prev) => ({ ...prev, [i]: true })); poForm.setValue(`items.${i}.productId`, ""); }}
                        onFocus={() => setShowProductDropdown((prev) => ({ ...prev, [i]: true }))} placeholder="Search by name, SKU, or barcode..." autoComplete="off" />
                      {poForm.watch(`items.${i}.productId`) && (() => {
                        const sel = products.find((p) => p.id === poForm.watch(`items.${i}.productId`));
                        return sel ? <span className="absolute right-3 top-2.5 text-xs font-medium text-sales dark:text-sales truncate max-w-[60%] text-right">{sel.name} ({sel.sku || sel.barcode || "N/A"})</span> : null;
                      })()}
                      {showProductDropdown[i] && (
                        <div className="absolute z-10 top-full mt-1 left-0 right-0 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto dark:bg-slate-800 dark:border-slate-700">
                          {(() => {
                            const q = (productSearch[i] || "").toLowerCase();
                            const matches = products.filter((p) => !q || p.name.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q) || p.barcode?.toLowerCase().includes(q));
                            return matches.length > 0 ? matches.map((p) => (
                              <button key={p.id} type="button" onClick={() => { poForm.setValue(`items.${i}.productId`, p.id); setProductSearch((prev) => ({ ...prev, [i]: "" })); setShowProductDropdown((prev) => ({ ...prev, [i]: false })); }}
                                className="w-full text-left px-4 py-2.5 text-sm hover:bg-sales-light transition flex items-center gap-2 dark:text-slate-200 dark:hover:bg-sales/20">
                                <span className="flex-1 truncate">{p.name}</span>
                                <span className="text-xs text-slate-400 dark:text-slate-500 shrink-0">{p.sku || p.barcode || "N/A"}</span>
                              </button>
                            )) : <p className="px-4 py-3 text-sm text-slate-400 dark:text-slate-500">No products match</p>;
                          })()}
                        </div>
                      )}
                    </div>
                    <Input type="number" placeholder="Qty" {...poForm.register(`items.${i}.quantity`)} className="w-20" />
                    <Input type="number" placeholder="Cost" {...poForm.register(`items.${i}.unitCost`)} className="w-28" />
                    <span className="text-slate-600 dark:text-slate-400 w-24 text-right">{formatCurrency(((poItems[i]?.quantity || 0) * (poItems[i]?.unitCost || 0)))}</span>
                    <Button type="button" variant="ghost" size="sm" onClick={() => removePoItem(i)} className="text-red-500 hover:text-red-700">✕</Button>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between mb-4">
                <Button type="button" variant="ghost" size="sm" className="text-sales hover:text-sales" onClick={() => appendPoItem({ productId: "", quantity: 1, unitCost: 0 })}>+ Add Item</Button>
                <span className="font-bold">Subtotal: {formatCurrency(poSubtotal)} | Total: {formatCurrency((poSubtotal + (Number(poForm.watch("tax")) || 0)))}</span>
              </div>

              <div className="flex gap-2">
                <Button type="submit" disabled={!poForm.formState.isValid}>Create PO</Button>
                <Button type="button" variant="secondary" onClick={() => setShowCreate(false)}>Cancel</Button>
              </div>
            </form>
          </CardBody>
        </Card>
      )}

      <TableContainer>
        <TableScroll>
          <Table>
            <THead>
              <Tr>
                <Th className="p-5">PO #</Th>
                <Th className="p-5">Supplier</Th>
                <Th className="p-5">Status</Th>
                <Th className="p-5">Items</Th>
                <Th className="p-5">Total</Th>
                <Th className="p-5">Date</Th>
                <Th className="p-5">Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {orders.map((po) => (
                <Tr key={po.id}>
                  <Td className="p-5 font-medium">{po.poNumber}</Td>
                  <Td className="p-5">{po.supplier.name}</Td>
                  <Td className="p-5"><Badge variant={statusVariant(po.status)} className="capitalize">{po.status.replace(/_/g, " ")}</Badge></Td>
                  <Td className="p-5">{po.items?.length || 0}</Td>
                  <Td className="p-5">
                    {formatCurrency(po.total)}
                    {(po.paymentStatus === "unpaid" || po.paymentStatus === "partial") && (
                      <p className="text-[11px] mt-0.5">
                        <span className={po.paymentStatus === "partial" ? "text-amber-600" : "text-red-600"}>
                          {po.paymentStatus === "partial" ? "Partial" : "Unpaid"}
                          {po.paidAmount ? ` (${formatCurrency(po.total - po.paidAmount)} due)` : ""}
                        </span>
                      </p>
                    )}
                    {po.paymentStatus === "paid" && <p className="text-[11px] mt-0.5 text-emerald-600">Paid</p>}
                  </Td>
                  <Td className="p-5 text-slate-500 dark:text-slate-400">{new Date(po.createdAt).toLocaleDateString()}</Td>
                  <Td className="p-5 space-x-2 whitespace-nowrap">
                    <Button variant="ghost" size="xs" className="text-sales hover:text-sales" onClick={() => { api.get<PurchaseOrder>(`/purchase-orders/${po.id}`).then(setSelectedPO); }}>View</Button>
                    {po.status === "draft" && <Button variant="ghost" size="xs" className="text-blue-600 hover:text-blue-800" onClick={() => handleSubmitPO(po.id)}>Submit</Button>}
                    {po.status === "pending_approval" && <Button variant="ghost" size="xs" className="text-green-600 hover:text-green-800" onClick={() => handleApprovePO(po.id)}>Approve</Button>}
                    {po.status === "pending_approval" && <Button variant="ghost" size="xs" className="text-red-600 hover:text-red-800" onClick={() => handleRejectPO(po.id)}>Reject</Button>}
                    {po.status === "approved" && <Button variant="ghost" size="xs" className="text-blue-600 hover:text-blue-800" onClick={() => handleUpdateStatus(po.id, "sent")}>Send</Button>}
                    {(po.status === "sent" || po.status === "partial") && <Button variant="ghost" size="xs" className="text-green-600 hover:text-green-800" onClick={() => openReceiptForm(po)}>Receive</Button>}
                    {["draft", "pending_approval", "approved", "sent", "partial"].includes(po.status) && <Button variant="ghost" size="xs" className="text-red-600 hover:text-red-800" onClick={() => handleUpdateStatus(po.id, "cancelled")}>Cancel</Button>}
                    {po.paymentStatus !== "paid" && !["cancelled", "received"].includes(po.status) && <Button variant="ghost" size="xs" className="text-purple-600 hover:text-purple-800" onClick={() => openPayment(po)}>Payment</Button>}
                    <Button variant="ghost" size="xs" className="text-emerald-600 hover:text-emerald-800" onClick={() => sharePO(po)} title="Share via WhatsApp / copy"><MessageCircle className="w-4 h-4 inline-block" /></Button>
                  </Td>
                </Tr>
              ))}
              {orders.length === 0 && (
                <Tr><Td colSpan={7}><EmptyState icon={<Package className="w-8 h-8" />} title="No purchase orders found." /></Td></Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>
      </>)}

      {view === "receipts" && (
        <TableContainer>
          <TableScroll>
            <Table>
              <THead>
                <Tr>
                  <Th className="p-5">Receipt #</Th>
                  <Th className="p-5">PO #</Th>
                  <Th className="p-5">Supplier</Th>
                  <Th className="p-5">Invoice</Th>
                  <Th className="p-5">Items received</Th>
                  <Th className="p-5">Date</Th>
                </Tr>
              </THead>
              <TBody>
                {receipts.map((r) => (
                  <Tr key={r.id}>
                    <Td className="p-5 font-medium">{r.receiptNumber}</Td>
                    <Td className="p-5">{r.purchaseOrder?.poNumber || "—"}</Td>
                    <Td className="p-5">{r.purchaseOrder?.supplier?.name || "—"}</Td>
                    <Td className="p-5 text-slate-500 dark:text-slate-400">{r.invoiceNumber || "—"}</Td>
                    <Td className="p-5">{r.items.map((i) => `${i.product.name} ×${i.quantityReceived}`).join(", ")}</Td>
                    <Td className="p-5 text-slate-500 dark:text-slate-400">{new Date(r.createdAt).toLocaleString()}</Td>
                  </Tr>
                ))}
                {receipts.length === 0 && (
                  <Tr><Td colSpan={6}><EmptyState icon={<Package className="w-8 h-8" />} title="No goods receipts yet." /></Td></Tr>
                )}
              </TBody>
            </Table>
          </TableScroll>
        </TableContainer>
      )}

      {view === "deliveries" && (
        <TableContainer>
          <TableScroll>
            <Table>
              <THead>
                <Tr>
                  <Th className="p-5">PO #</Th>
                  <Th className="p-5">Supplier</Th>
                  <Th className="p-5">Status</Th>
                  <Th className="p-5">Expected</Th>
                  <Th className="p-5">Shipped</Th>
                  <Th className="p-5">Note</Th>
                </Tr>
              </THead>
              <TBody>
                {deliveries.map((d) => (
                  <Tr key={d.id}>
                    <Td className="p-5 font-medium">{d.purchaseOrder?.poNumber || "—"}</Td>
                    <Td className="p-5">{d.supplier?.name || "—"}</Td>
                    <Td className="p-5"><Badge variant={d.status === "shipped" ? "primary" : "pending"} className="capitalize">{d.status}</Badge></Td>
                    <Td className="p-5 text-slate-500 dark:text-slate-400">{d.deliveryDate ? new Date(d.deliveryDate).toLocaleDateString() : "—"}</Td>
                    <Td className="p-5 text-slate-500 dark:text-slate-400">{d.shippedAt ? new Date(d.shippedAt).toLocaleString() : "—"}</Td>
                    <Td className="p-5 text-slate-500 dark:text-slate-400">{d.note || "—"}</Td>
                  </Tr>
                ))}
                {deliveries.length === 0 && (
                  <Tr><Td colSpan={6}><EmptyState icon={<Package className="w-8 h-8" />} title="No expected deliveries — suppliers haven't confirmed any." /></Td></Tr>
                )}
              </TBody>
            </Table>
          </TableScroll>
        </TableContainer>
      )}

      {view === "supInvoices" && (
        <TableContainer>
          <TableScroll>
            <Table>
              <THead>
                <Tr>
                  <Th className="p-5">Invoice #</Th>
                  <Th className="p-5">PO #</Th>
                  <Th className="p-5">Supplier</Th>
                  <Th className="p-5">Amount</Th>
                  <Th className="p-5">Date</Th>
                  <Th className="p-5">File</Th>
                </Tr>
              </THead>
              <TBody>
                {supInvoices.map((inv) => (
                  <Tr key={inv.id}>
                    <Td className="p-5 font-medium">{inv.invoiceNumber}</Td>
                    <Td className="p-5">{inv.purchaseOrder?.poNumber || "—"}</Td>
                    <Td className="p-5">{inv.supplier?.name || "—"}</Td>
                    <Td className="p-5">{formatCurrency(inv.amount)}</Td>
                    <Td className="p-5 text-slate-500 dark:text-slate-400">{inv.invoiceDate ? new Date(inv.invoiceDate).toLocaleDateString() : new Date(inv.createdAt).toLocaleDateString()}</Td>
                    <Td className="p-5">{inv.fileUrl ? <a href={assetUrl(inv.fileUrl)} target="_blank" rel="noreferrer" className="text-sales hover:underline">View</a> : "—"}</Td>
                  </Tr>
                ))}
                {supInvoices.length === 0 && (
                  <Tr><Td colSpan={6}><EmptyState icon={<Package className="w-8 h-8" />} title="No supplier invoices submitted." /></Td></Tr>
                )}
              </TBody>
            </Table>
          </TableScroll>
        </TableContainer>
      )}

      <Modal
        open={!!selectedPO && !showReceipt}
        onClose={() => setSelectedPO(null)}
        title={selectedPO?.poNumber}
        size="lg"
        footer={
          <>
            {selectedPO?.status === "draft" && <Button onClick={() => { handleSubmitPO(selectedPO.id); setSelectedPO(null); }}>Submit for Approval</Button>}
            {selectedPO?.status === "pending_approval" && <>
              <Button variant="success" onClick={() => { handleApprovePO(selectedPO.id); setSelectedPO(null); }}>Approve</Button>
              <Button variant="danger" onClick={() => { handleRejectPO(selectedPO.id); setSelectedPO(null); }}>Reject</Button>
            </>}
            {selectedPO?.status === "approved" && <Button variant="success" onClick={() => { handleUpdateStatus(selectedPO.id, "sent"); setSelectedPO(null); }}>Send to Supplier</Button>}
            {(selectedPO?.status === "sent" || selectedPO?.status === "partial") && <Button variant="success" onClick={() => openReceiptForm(selectedPO)}>Receive Goods</Button>}
            {(selectedPO?.status === "partial" || selectedPO?.status === "received") && (
              <Button variant="warning" onClick={() => { setShowReturn(true); setReturnReason(""); const r: Record<string, number> = {}; selectedPO.items.forEach((i) => { if (i.id) r[i.id] = 0; }); setReturnItems(r); }}>
                Return
              </Button>
            )}
            <Button variant="secondary" onClick={() => setSelectedPO(null)}>Close</Button>
          </>
        }
      >
        {selectedPO && (
          <>
            <div className="grid grid-cols-2 gap-4 mb-4 text-sm">
              <div><span className="text-slate-500 dark:text-slate-400">Supplier:</span><p className="font-medium">{selectedPO.supplier.name}</p></div>
              <div><span className="text-slate-500 dark:text-slate-400">Status:</span><p><Badge variant={statusVariant(selectedPO.status)}>{selectedPO.status}</Badge></p></div>
              {selectedPO.approvedAt && <div><span className="text-slate-500 dark:text-slate-400">Approved:</span><p className="font-medium">{selectedPO.approvedBy || "—"} · {new Date(selectedPO.approvedAt).toLocaleString()}</p></div>}
              {selectedPO.rejectionReason && <div><span className="text-slate-500 dark:text-slate-400">Rejection:</span><p className="font-medium">{selectedPO.rejectionReason}</p></div>}
              <div><span className="text-slate-500 dark:text-slate-400">Subtotal:</span><p className="font-medium">{formatCurrency(selectedPO.subtotal)}</p></div>
              <div><span className="text-slate-500 dark:text-slate-400">Tax:</span><p className="font-medium">{formatCurrency(selectedPO.tax)}</p></div>
              <div><span className="text-slate-500 dark:text-slate-400">Total:</span><p className="font-bold text-lg">{formatCurrency(selectedPO.total)}</p></div>
              <div><span className="text-slate-500 dark:text-slate-400">Date:</span><p>{new Date(selectedPO.createdAt).toLocaleString()}</p></div>
            </div>
            {selectedPO.notes && <p className="text-sm text-slate-600 mb-4 dark:text-slate-300"><span className="text-slate-500 dark:text-slate-400">Notes:</span> {selectedPO.notes}</p>}
            <h4 className="font-semibold mb-2">Items</h4>
            <table className="w-full text-sm mb-6">
              <thead><tr className="text-left text-slate-500 border-b dark:border-slate-700 dark:text-slate-400"><th className="pb-2">Product</th><th className="pb-2">Qty</th><th className="pb-2">Unit Cost</th><th className="pb-2">Total</th><th className="pb-2">Received</th><th className="pb-2">Returned</th></tr></thead>
              <tbody className="divide-y dark:divide-slate-700">
                {selectedPO.items.map((item, i) => (
                    <tr key={item.id || i}>
                      <td className="py-2">{item.product?.name || "Unknown"}</td>
                      <td className="py-2">{item.quantity}</td>
                      <td className="py-2">{formatCurrency(item.unitCost)}</td>
                      <td className="py-2">{formatCurrency(item.totalCost)}</td>
                      <td className="py-2">{item.receivedQuantity || 0} / {item.quantity}</td>
                      <td className="py-2">{(item.returnedQuantity || 0) > 0 ? item.returnedQuantity : "-"}</td>
                    </tr>
                ))}
              </tbody>
            </table>
            {selectedPO.receipts?.length > 0 && (
              <>
                <h4 className="font-semibold mb-2">Goods Receipts</h4>
                {selectedPO.receipts.map((r) => (
                  <div key={r.id} className="bg-slate-50 rounded-xl p-3 mb-2 text-sm dark:bg-slate-700/40">
                    <p className="font-medium">{r.receiptNumber}</p>
                    {r.invoiceNumber && <p className="text-slate-600 dark:text-slate-300">Invoice: {r.invoiceNumber}{r.invoiceDate && <> — {new Date(r.invoiceDate).toLocaleDateString()}</>}</p>}
                    <p className="text-slate-500 dark:text-slate-400">{new Date(r.createdAt).toLocaleString()} — {r.items.map((i) => `${i.product.name} x${i.quantityReceived}`).join(", ")}</p>
                    {(r.subtotalExclGst || r.gstAmount || r.freightCost) && (
                      <p className="text-slate-500 text-xs mt-1 dark:text-slate-400">
                        Subtotal: {formatCurrency((r.subtotalExclGst || 0))}
                        {(r.gstAmount ?? 0) > 0 && <> | GST: {formatCurrency((r.gstAmount ?? 0))}</>}
                        {(r.freightCost ?? 0) > 0 && <> | Freight: {formatCurrency((r.freightCost ?? 0))}</>}
                      </p>
                    )}
                  </div>
                ))}
              </>
            )}

            {["sent", "partial", "received"].includes(selectedPO.status) && (
              <>
                <h4 className="font-semibold mt-4 mb-2">Messages with supplier</h4>
                <div className="max-h-40 overflow-y-auto space-y-2 mb-2">
                  {poMessages.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">No messages yet — the supplier portal conversation appears here.</p>}
                  {poMessages.map((m) => (
                    <div key={m.id} className={`text-sm rounded-xl px-3 py-2 ${m.senderRole === "buyer" ? "bg-sales-light text-sales ml-8" : "bg-slate-100 dark:bg-slate-700/60 mr-8"}`}>
                      <p>{m.body}</p>
                      <p className="text-[11px] opacity-70 mt-0.5">{m.senderName} · {new Date(m.createdAt).toLocaleString()}</p>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Input value={msgText} onChange={(e) => setMsgText(e.target.value)} placeholder="Reply to supplier…" onKeyDown={(e) => { if (e.key === "Enter") sendPoMessage(); }} />
                  <Button onClick={sendPoMessage} disabled={msgSending || !msgText.trim()}>Send</Button>
                </div>
              </>
            )}
          </>
        )}
      </Modal>

      {showReturn && selectedPO && (() => {
        const handleReturn = async () => {
          const items = Object.entries(returnItems).filter(([, qty]) => qty > 0).map(([id, qty]) => ({ purchaseOrderItemId: id, quantity: qty }));
          if (items.length === 0 || !returnReason.trim()) return;
          setReturnLoading(true);
          try {
            await api.post(`/purchase-orders/${selectedPO.id}/return`, { items, reason: returnReason });
            setShowReturn(false);
            setSelectedPO(null);
            toast("Return processed — stock adjusted", "success");
            fetchOrders();
          } catch { toast("Failed to process return", "error"); }
          setReturnLoading(false);
        };
        return (
          <Modal
            open
            onClose={() => setShowReturn(false)}
            title={`Return Goods — ${selectedPO.poNumber}`}
            description="Enter quantities to return to supplier."
            size="md"
            footer={
              <>
                <Button variant="secondary" className="flex-1" onClick={() => setShowReturn(false)}>Cancel</Button>
                <Button variant="warning" className="flex-1" onClick={handleReturn} disabled={returnLoading || Object.values(returnItems).every((q) => q === 0) || !returnReason.trim()}>
                  {returnLoading ? "Processing..." : "Return Items"}
                </Button>
              </>
            }
          >
            <div className="space-y-2 mb-4">
              {selectedPO.items.map((item) => {
                const remaining = (item.receivedQuantity || 0) - (item.returnedQuantity || 0);
                return (
                  <div key={item.id} className="flex items-center gap-3">
                    <span className="flex-1 text-sm">{item.product?.name || "Unknown"}</span>
                    <span className="text-xs text-slate-400 dark:text-slate-500">Received: {item.receivedQuantity || 0} | Available: {remaining}</span>
                    <Input type="number" min={0} max={remaining} value={returnItems[item.id || ""] || 0}
                      onChange={(e) => setReturnItems((prev) => ({ ...prev, [item.id || ""]: Math.min(remaining, Math.max(0, Number(e.target.value))) }))}
                      className="w-20 focus:ring-amber-500" />
                  </div>
                );
              })}
            </div>
            <div className="mb-4">
              <Label className="text-sm">Reason for return</Label>
              <Input type="text" value={returnReason} onChange={(e) => setReturnReason(e.target.value)}
                placeholder="e.g. Damaged, wrong item..." className="focus:ring-amber-500" />
            </div>
          </Modal>
        );
      })()}

      {/* Direct Receipt Modal */}
      <Modal
        open={showDirectReceipt}
        onClose={() => setShowDirectReceipt(false)}
        title="Direct Receipt (no PO)"
        size="lg"
      >
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4 p-4 bg-slate-50 rounded-xl dark:bg-slate-700/40">
          <Input placeholder="Invoice Number *" value={drForm.invoiceNumber} onChange={(e) => setDrForm({ ...drForm, invoiceNumber: e.target.value })}
            className="focus:ring-green-600" />
          <Input type="date" value={drForm.invoiceDate} onChange={(e) => setDrForm({ ...drForm, invoiceDate: e.target.value })}
            className="focus:ring-green-600" />
          <Input placeholder="Notes" value={drForm.notes} onChange={(e) => setDrForm({ ...drForm, notes: e.target.value })}
            className="focus:ring-green-600" />
          <Input type="number" step="0.01" placeholder="Subtotal (excl. GST)" value={drForm.subtotalExclGst || ""} onChange={(e) => setDrForm({ ...drForm, subtotalExclGst: Number(e.target.value) })}
            className="focus:ring-green-600" />
          <Input type="number" step="0.01" placeholder="GST Amount" value={drForm.gstAmount || ""} onChange={(e) => setDrForm({ ...drForm, gstAmount: Number(e.target.value) })}
            className="focus:ring-green-600" />
          <Input type="number" step="0.01" placeholder="Freight / Transport Cost" value={drForm.freightCost || ""} onChange={(e) => setDrForm({ ...drForm, freightCost: Number(e.target.value) })}
            className="focus:ring-green-600" />
        </div>

        <div className="flex gap-6 mb-4 text-sm">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={drForm.unitPriceIncludesTax} onChange={(e) => setDrForm({ ...drForm, unitPriceIncludesTax: e.target.checked })}
              className="w-4 h-4 accent-green-600" />
            Unit prices include tax
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={drForm.allocateCosts} onChange={(e) => setDrForm({ ...drForm, allocateCosts: e.target.checked })}
              className="w-4 h-4 accent-green-600" />
            Divide costs across items
          </label>
        </div>

        <h4 className="font-semibold mb-2">Items</h4>
        <div className="space-y-2 mb-4">
          {drForm.items.map((item, i) => (
            <div key={i} className="flex gap-2 items-end">
              <div className="flex-1 relative">
                <Input value={drProductSearch[i] ?? ""} onChange={(e) => {
                  setDrProductSearch((prev) => ({ ...prev, [i]: e.target.value }));
                  setDrShowDropdown((prev) => ({ ...prev, [i]: true }));
                  // Clear previously selected product when typing a new search
                  const newItems = [...drForm.items];
                  newItems[i] = { ...newItems[i], productId: "", productName: "" };
                  setDrForm({ ...drForm, items: newItems });
                }}
                  placeholder="Search product..." autoComplete="off"
                  className="focus:ring-green-600" />
                {drForm.items[i].productName && !drShowDropdown[i] && (
                  <span className="absolute right-3 top-2.5 text-xs font-medium text-green-700 truncate max-w-[60%] text-right dark:text-green-400">
                    {drForm.items[i].productName}
                  </span>
                )}
                {drShowDropdown[i] && (
                  <div className="absolute z-10 top-full mt-1 left-0 right-0 bg-white border border-slate-200 rounded-xl shadow-lg max-h-40 overflow-y-auto dark:bg-slate-800 dark:border-slate-700">
                    {(() => {
                      const q = (drProductSearch[i] || "").toLowerCase();
                      const matches = products.filter((p) => !q || p.name.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q) || p.barcode?.toLowerCase().includes(q));
                      return matches.length > 0 ? matches.map((p) => (
                        <button key={p.id} type="button" onClick={() => {
                          const newItems = [...drForm.items];
                          newItems[i] = { ...newItems[i], productId: p.id, productName: p.name };
                          setDrForm({ ...drForm, items: newItems });
                          setDrProductSearch((prev) => ({ ...prev, [i]: "" }));
                          setDrShowDropdown((prev) => ({ ...prev, [i]: false }));
                        }}
                          className="w-full text-left px-3 py-2 text-sm hover:bg-green-50 transition flex items-center gap-2 dark:text-slate-200 dark:hover:bg-green-950/40">
                          <span className="flex-1 truncate">{p.name}</span>
                          <span className="text-xs text-slate-400 dark:text-slate-500">{p.sku || p.barcode || ""}</span>
                        </button>
                      )) : <p className="px-3 py-2 text-sm text-slate-400 dark:text-slate-500">No match</p>;
                    })()}
                  </div>
                )}
              </div>
              <Input type="number" placeholder="Qty" value={item.quantityReceived || ""} onChange={(e) => {
                const newItems = [...drForm.items]; newItems[i] = { ...newItems[i], quantityReceived: Number(e.target.value) }; setDrForm({ ...drForm, items: newItems });
              }} className="w-20 focus:ring-green-600" />
              <Input type="number" placeholder="Unit Cost" value={item.unitCost || ""} onChange={(e) => {
                const newItems = [...drForm.items]; newItems[i] = { ...newItems[i], unitCost: Number(e.target.value) }; setDrForm({ ...drForm, items: newItems });
              }} className="w-28 focus:ring-green-600" />
              <span className="text-sm text-slate-600 dark:text-slate-400 w-20 text-right">{formatCurrency((item.quantityReceived * item.unitCost))}</span>
              <Button type="button" variant="ghost" size="sm" onClick={() => {
                const newItems = drForm.items.filter((_, idx) => idx !== i);
                setDrForm({ ...drForm, items: newItems });
              }} className="text-red-500 hover:text-red-700">✕</Button>
            </div>
          ))}
          <Button type="button" variant="ghost" size="sm" className="text-green-600 hover:text-green-800 font-medium" onClick={() => setDrForm({ ...drForm, items: [...drForm.items, { productId: "", productName: "", quantityReceived: 0, unitCost: 0 }] })}>+ Add Item</Button>
        </div>

        <div className="flex justify-end mb-4 text-sm font-bold">
          Total: {formatCurrency(drForm.items.reduce((s, i) => s + i.quantityReceived * i.unitCost, 0))}
        </div>

        <div className="flex gap-2">
          <Button variant="success" onClick={async () => {
            if (!drForm.invoiceNumber.trim() || drForm.items.length === 0) return;
            setDrSubmitting(true);
            try {
              await api.post("/goods-receipts/direct", {
                ...drForm,
                items: drForm.items.filter((i) => i.productId && i.quantityReceived > 0).map((i) => ({
                  productId: i.productId, quantityReceived: i.quantityReceived, unitCost: i.unitCost,
                })),
              });
              setShowDirectReceipt(false);
              setDrForm({ invoiceNumber: "", invoiceDate: "", subtotalExclGst: 0, gstAmount: 0, freightCost: 0, notes: "", unitPriceIncludesTax: false, allocateCosts: false, items: [] });
              fetchOrders();
              toast("Goods received!", "success");
            } catch { toast("Failed to create receipt", "error"); }
            setDrSubmitting(false);
          }} disabled={drSubmitting || !drForm.invoiceNumber.trim() || drForm.items.filter((i) => i.productId && i.quantityReceived > 0).length === 0}>
            {drSubmitting ? "Saving..." : "Save Receipt"}
          </Button>
          <Button variant="secondary" onClick={() => setShowDirectReceipt(false)}>Cancel</Button>
        </div>
      </Modal>

      {showReceipt && selectedPO && (
        <Modal
          open
          onClose={() => setShowReceipt(false)}
          title={`Receive Goods — ${selectedPO.poNumber}`}
          size="lg"
        >
          <form onSubmit={handleCreateReceipt}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4 p-4 bg-slate-50 rounded-xl dark:bg-slate-700/40">
              <Input placeholder="Invoice Number" {...receiptForm.register("invoiceNumber")} />
              <Input type="date" placeholder="Invoice Date" {...receiptForm.register("invoiceDate")} />
              <Input type="number" step="0.01" placeholder="Subtotal (excl. GST)" {...receiptForm.register("subtotalExclGst")} />
              <Input type="number" step="0.01" placeholder="GST Amount" {...receiptForm.register("gstAmount")} />
              <Input type="number" step="0.01" placeholder="Freight / Transport Cost" {...receiptForm.register("freightCost")} />
            </div>

            <div className="flex gap-6 mb-4 text-sm">
              <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" {...receiptForm.register("unitPriceIncludesTax")} className="w-4 h-4 accent-sales" /> Unit prices include tax</label>
              <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" {...receiptForm.register("allocateCosts")} className="w-4 h-4 accent-sales" /> Divide costs across items</label>
            </div>

            <div className="space-y-3 mb-6">
              {receiptFields.map((field, i) => (
                <div key={field.id} className="flex items-center gap-3">
                  <span className="flex-1 text-sm">{products.find((p) => p.id === field.productId)?.name || "Product"}</span>
                  <Input type="number" {...receiptForm.register(`items.${i}.quantityReceived`)} className="w-24" />
                  <span className="text-sm text-slate-500 dark:text-slate-400 w-20 text-right">@ {formatCurrency(field.unitCost)}</span>
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <Button type="submit" variant="success" disabled={receiptFields.every((f) => f.quantityReceived <= 0)}>Receive Goods</Button>
              <Button type="button" variant="secondary" onClick={() => { setShowReceipt(false); setSelectedPO(null); }}>Cancel</Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Record Payment Modal */}
      <Modal
        open={!!paymentTarget}
        onClose={() => setPaymentTarget(null)}
        title={paymentTarget ? `Record Payment — ${paymentTarget.poNumber}` : ""}
        size="md"
        footer={
          <>
            <Button variant="secondary" className="flex-1" onClick={() => setPaymentTarget(null)}>Cancel</Button>
            <Button variant="success" className="flex-1" onClick={handleRecordPayment} disabled={payLoading || payAmount <= 0}>{payLoading ? "Saving..." : "Record Payment"}</Button>
          </>
        }
      >
        {paymentTarget && (
          <div className="space-y-3">
            <p className="text-sm text-slate-500 dark:text-slate-400">Total {formatCurrency(paymentTarget.total)} · already paid {formatCurrency(paymentTarget.paidAmount || 0)}</p>
            <div><Label>Amount</Label><Input type="number" step="0.01" value={payAmount || ""} onChange={(e) => setPayAmount(Number(e.target.value))} /></div>
            <div><Label>Payment method</Label>
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm">
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cash">Cash</option>
                <option value="mobile">Mobile Wallet</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div><Label>Reference (optional)</Label><Input value={payReference} onChange={(e) => setPayReference(e.target.value)} placeholder="e.g. MIB-TRF-123456" /></div>
          </div>
        )}
      </Modal>

      <ShareTextModal
        open={shareText !== null}
        title="Share Purchase Order"
        text={shareText || ""}
        onClose={() => setShareText(null)}
      />
    </div>
  );
}
