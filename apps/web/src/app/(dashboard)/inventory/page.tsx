"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Camera, Check, FileSpreadsheet, Sparkles, ArrowLeftRight, Snowflake, Plus, Trash2 } from "lucide-react";

import {api, cachedGet} from "@/lib/api";
import {useToast} from "@/components/Toast";
import {useSocketEvent} from "@/lib/socket";
import BarcodeScannerModal from "@/components/BarcodeScannerModal";
import {barcodeMatchesQuery, barcodesMatch, findProductByCode} from "@/lib/barcode";
import {
  Button,
  Card,
  CardBody,
  Badge,
  Input,
  Select,
  Modal,
  Tabs,
  FilterChip,
  TableContainer,
  TableScroll,
  Table,
  THead,
  TBody,
  Tr,
  Th,
  Td,
  EmptyState,
  StatCard,
  LoadingText,
  PageHeader,
} from "@/components/ui";
import { InsightCard, type Insight } from "@/app/(dashboard)/analytics/_components/AiInsightsTab";

interface StockItem {
  id: string; name: string; sku?: string; barcode?: string; stock: number;
  lowStockThreshold: number; sellingPrice: number; costPrice?: number;
  category?: { name: string } | null;
}

interface Transfer {
  id: string; sourceOutletId?: string; destOutletId?: string;
  productId?: string; quantity?: number; status: string; notes?: string;
  transferNumber?: string; createdAt: string;
  product?: { name: string; sku?: string };
  source?: { name: string }; dest?: { name: string };
  items?: { id: string; productId: string; quantity: number; product?: { name: string; sku?: string } }[];
}

interface Batch {
  id: string; productId: string; batchNumber: string; quantity: number;
  costPrice?: number; expiryDate?: string; notes?: string; receivedAt: string;
  product?: { name: string; sku?: string };
}

interface StockCount {
  id: string; status: string; notes?: string; countedBy?: string;
  createdAt: string; completedAt?: string;
  outlet?: { name: string } | null;
  items: StockCountItem[];
}

interface StockCountItem {
  id: string; productId: string; expectedQty: number; countedQty: number;
  variance: number; notes?: string;
  product?: { name: string; sku?: string };
}

interface Movement {
  id: string; productId: string; type: string; quantity: number;
  reference: string; notes: string; createdAt: string;
  product?: { name: string; sku?: string };
}

type Tab = "stock" | "transfers" | "forecast" | "batches" | "counts" | "wastage" | "movements" | "expiring";

const TABS: { key: Tab; label: string }[] = [
  { key: "stock", label: "Stock" },
  { key: "transfers", label: "Transfers" },
  { key: "forecast", label: "Forecast" },
  { key: "batches", label: "Batches" },
  { key: "counts", label: "Stock Counts" },
  { key: "wastage", label: "Wastage" },
  { key: "movements", label: "Movements" },
  { key: "expiring", label: "Expiring" },
];

export default function InventoryPage() {
  const {toast} = useToast();
  const [tab, setTab] = useState<Tab>("stock");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab");
    if (tabParam && ["expiring"].includes(tabParam)) setTab(tabParam as Tab);
  }, []);

  return (
    <div>
      <PageHeader title="Inventory" subtitle="Stock levels, movements, and adjustments across outlets" />

      <Tabs tabs={TABS} active={tab} onChange={(k) => setTab(k as Tab)} className="mb-6" />

      {tab === "stock" && <StockTab />}
      {tab === "transfers" && <TransfersTab />}
      {tab === "forecast" && <ForecastTab />}
      {tab === "batches" && <BatchesTab />}
      {tab === "counts" && <StockCountsTab />}
      {tab === "wastage" && <WastageTab />}
      {tab === "movements" && <MovementsTab />}
      {tab === "expiring" && <ExpiringTab />}
    </div>
  );
}

function StockTab() {
  const {toast} = useToast();
  const [items, setItems] = useState<StockItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "low" | "out">("all");
  const [showAdjust, setShowAdjust] = useState(false);
  const [selectedItem, setSelectedItem] = useState<StockItem | null>(null);
  const [adjustQty, setAdjustQty] = useState(0);
  const [adjustType, setAdjustType] = useState("increment");
  const [showScanner, setShowScanner] = useState(false);

  const fetch = useCallback(() => {
    api.get<StockItem[]>("/inventory/stock").then(setItems).catch(() => {}).finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetch(); }, [fetch]);

  // Live stock updates from the sale pipeline.
  useSocketEvent("stock:updated", useCallback((u: { productId: string; stock: number }) => {
    setItems((prev) => prev.map((it) => it.id === u.productId ? { ...it, stock: u.stock } : it));
  }, []));

  const getStatus = (item: StockItem) => {
    if (item.stock <= 0) return { label: "Out of Stock", variant: "danger" as const };
    if (item.stock <= item.lowStockThreshold) return { label: "Low Stock", variant: "warning" as const };
    return { label: "In Stock", variant: "success" as const };
  };

  const handleAdjust = async () => {
    if (!selectedItem || adjustQty <= 0) return;
    try {
      const qty = adjustType === "increment" ? adjustQty : -adjustQty;
      await api.post("/inventory/adjust", { productId: selectedItem.id, quantity: qty, type: "manual_add" });
      setItems(items.map((i) => i.id === selectedItem.id ? { ...i, stock: i.stock + qty } : i));
      setShowAdjust(false);
      toast("Stock adjusted!", "success");
    } catch { toast("Failed to adjust stock", "error"); }
  };

  if (loading) return <LoadingText />;

  const lowStockCount = items.filter((i) => i.stock > 0 && i.stock <= i.lowStockThreshold).length;
  const outOfStockCount = items.filter((i) => i.stock <= 0).length;
  const query = search.trim().toLowerCase();
  const matchesStockSearch = (i: StockItem) =>
    !query ||
    i.name.toLowerCase().includes(query) ||
    (i.sku && i.sku.toLowerCase().includes(query)) ||
    barcodeMatchesQuery(i.barcode, search);

  return (
    <div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard label="Total Items" value={items.length} />
        <StatCard label="Low Stock" value={lowStockCount} variant="warning" valueClassName="text-orange-500" />
        <StatCard label="Out of Stock" value={outOfStockCount} variant="danger" valueClassName="text-red-500" />
        <StatCard
          label="Stock Value (Cost)"
          value={<>MVR {items.reduce((s, i) => s + (i.costPrice || 0) * i.stock, 0).toLocaleString()}</>}
          variant="primary"
          valueClassName="text-sales"
        />
      </div>

      <div className="flex gap-2 mb-4">
        {(["all", "low", "out"] as const).map((s) => (
          <FilterChip key={s} active={statusFilter === s} onClick={() => setStatusFilter(s)}>
            {s === "all" ? "All" : s === "low" ? "Low Stock" : "Out of Stock"}
          </FilterChip>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <Input type="text" placeholder="Search products by name, SKU or barcode..." value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 max-w-md" />
        <Button variant="secondary" size="sm" onClick={() => setShowScanner(true)} title="Scan barcode with camera">
          <Camera className="w-4 h-4" /> Scan
        </Button>
        <Button variant="success-soft" onClick={() => {
          const visible = items.filter((i) => statusFilter === "all" || (statusFilter === "low" ? i.stock > 0 && i.stock <= i.lowStockThreshold : i.stock <= 0))
            .filter(matchesStockSearch);
          const csv = "\uFEFFProduct,SKU,Category,Stock,Threshold,Price,Status\n" + visible.map((i) => `${i.name},${i.sku||""},${i.category?.name||""},${i.stock},${i.lowStockThreshold},${i.sellingPrice},"${i.stock <= 0 ? "Out of Stock" : i.stock <= i.lowStockThreshold ? "Low Stock" : "In Stock"}"`).join("\n");
          const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" })); a.download = "inventory-stock.csv"; a.click();
        }}><FileSpreadsheet className="w-4 h-4 inline-block" /> CSV</Button>
      </div>

      <TableContainer className="responsive-table">
        <TableScroll>
          <Table>
            <THead>
              <Tr className="border-b">
                <Th className="p-3 lg:p-5">Product</Th>
                <Th className="p-3 lg:p-5">SKU</Th>
                <Th className="p-3 lg:p-5">Category</Th>
                <Th className="p-3 lg:p-5">Selling Price</Th>
                <Th className="p-3 lg:p-5">Stock</Th>
                <Th className="p-3 lg:p-5">Status</Th>
                <Th className="p-3 lg:p-5">Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {items
                .filter(matchesStockSearch)
                .filter((item) => statusFilter === "all" || (statusFilter === "low" ? (item.stock > 0 && item.stock <= item.lowStockThreshold) : item.stock <= 0))
                .map((item) => {
                const status = getStatus(item);
                return (
                  <Tr key={item.id}>
                    <Td className="p-3 lg:p-5 font-medium">{item.name}</Td>
                    <Td className="p-3 lg:p-5 text-slate-500 dark:text-slate-400">{item.category?.name || "-"}</Td>
                    <Td className="p-3 lg:p-5">MVR {item.sellingPrice}</Td>
                    <Td className="p-3 lg:p-5">{item.stock}</Td>
                    <Td className="p-3 lg:p-5">{item.lowStockThreshold}</Td>
                    <Td className="p-3 lg:p-5"><Badge variant={status.variant}>{status.label}</Badge></Td>
                    <Td className="p-3 lg:p-5">
                      <Button variant="ghost" size="xs" className="text-sales hover:text-sales dark:text-sales" onClick={() => { setSelectedItem(item); setAdjustQty(0); setAdjustType("increment"); setShowAdjust(true); }}>Adjust</Button>
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      {showAdjust && selectedItem && (
        <Modal
          open={showAdjust}
          onClose={() => setShowAdjust(false)}
          title="Adjust Stock"
          description={`${selectedItem.name} — Current: ${selectedItem.stock}`}
          size="sm"
          footer={
            <>
              <Button variant={adjustType === "increment" ? "success" : "danger"} className="flex-1" onClick={handleAdjust} disabled={adjustQty <= 0}>
                {adjustType === "increment" ? "Add" : "Remove"}
              </Button>
              <Button variant="secondary" className="flex-1" onClick={() => setShowAdjust(false)}>Cancel</Button>
            </>
          }
        >
          <div className="flex gap-2 mb-4">
            <Button variant={adjustType === "increment" ? "success" : "secondary"} className="flex-1" onClick={() => setAdjustType("increment")}>Add Stock</Button>
            <Button variant={adjustType === "decrement" ? "danger" : "secondary"} className="flex-1" onClick={() => setAdjustType("decrement")}>Remove Stock</Button>
          </div>
          <Input type="number" placeholder="Quantity" value={adjustQty || ""} onChange={(e) => setAdjustQty(Number(e.target.value))} className="mb-4" />
        </Modal>
      )}

      <BarcodeScannerModal
        open={showScanner}
        title="Scan Barcode to Find Stock Item"
        onClose={() => setShowScanner(false)}
        onDetected={(code) => {
          setShowScanner(false);
          const clean = code.trim();
          setSearch(clean);
          const match = findProductByCode(items, clean);
          if (!match) toast(`No product found for barcode "${clean}"`, "error");
          else setStatusFilter("all");
        }}
      />
    </div>
  );
}

function TransfersTab() {
  const {toast} = useToast();
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [formData, setFormData] = useState({
    sourceOutletId: "", destOutletId: "", notes: "",
    items: [] as { productId: string; quantity: number }[],
  });
  const [products, setProducts] = useState<{ id: string; name: string }[]>([]);
  const [outlets, setOutlets] = useState<{ id: string; name: string }[]>([]);
  const [draft, setDraft] = useState({ productId: "", quantity: 1 });

  const fetch = useCallback(() => {
    Promise.all([
      api.get<Transfer[]>("/inventory/transfers"),
      api.get<{ id: string; name: string }[]>("/products").catch(() => []),
      cachedGet<{ id: string; name: string }[]>("/outlets").catch(() => []),
    ]).then(([t, p, o]) => { setTransfers(t); setProducts(p); setOutlets(o); }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetch(); }, [fetch]);

  const handleAddItem = () => {
    if (!draft.productId || draft.quantity <= 0) return;
    setFormData({ ...formData, items: [...formData.items, { productId: draft.productId, quantity: draft.quantity }] });
    setDraft({ productId: "", quantity: 1 });
  };

  const handleCreate = async () => {
    try {
      await api.post("/inventory/transfers", { ...formData, sourceOutletId: formData.sourceOutletId || undefined, destOutletId: formData.destOutletId || undefined });
      setShowCreate(false);
      setFormData({ sourceOutletId: "", destOutletId: "", notes: "", items: [] });
      fetch();
      toast("Transfer created!", "success");
    } catch (e: any) { toast(e?.response?.data?.message || "Failed to create transfer", "error"); }
  };

  const handleAccept = async (id: string) => {
    try { await api.put(`/inventory/transfers/${id}/accept`, {}); fetch(); toast("Transfer accepted!", "success"); }
    catch (e: any) { toast(e?.response?.data?.message || "Failed to accept", "error"); }
  };

  const handleCancel = async (id: string) => {
    try { await api.put(`/inventory/transfers/${id}/cancel`, {}); fetch(); toast("Transfer cancelled", "success"); }
    catch (e: any) { toast(e?.response?.data?.message || "Failed to cancel", "error"); }
  };

  if (loading) return <LoadingText />;

  const itemSummary = (t: Transfer) => {
    if (t.items && t.items.length > 0) {
      return t.items.map((it) => `${it.product?.name || it.productId} ×${it.quantity}`).join(", ");
    }
    return `${t.product?.name || "—"} ×${t.quantity ?? "—"}`;
  };

  return (
    <div>
      <div className="flex justify-end mb-4">
        <Button onClick={() => setShowCreate(true)}>+ New Transfer</Button>
      </div>

      <TableContainer className="responsive-table">
        <TableScroll>
          <Table>
            <THead>
              <Tr className="border-b">
                <Th className="p-5">Transfer #</Th>
                <Th className="p-5">Items</Th>
                <Th className="p-5">Source</Th>
                <Th className="p-5">Destination</Th>
                <Th className="p-5">Status</Th>
                <Th className="p-5">Date</Th>
                <Th className="p-5">Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {transfers.map((t) => (
                <Tr key={t.id}>
                  <Td className="p-5 font-mono text-sm font-medium">{t.transferNumber || "—"}</Td>
                  <Td className="p-5 max-w-[260px]">
                    <p className="truncate text-slate-700 dark:text-slate-200">{itemSummary(t)}</p>
                    {t.items && t.items.length > 1 && <p className="text-[11px] text-slate-400 mt-0.5">{t.items.length} products</p>}
                  </Td>
                  <Td className="p-5 text-slate-500 dark:text-slate-400">{t.source?.name || "Main"}</Td>
                  <Td className="p-5 text-slate-500 dark:text-slate-400">{t.dest?.name || "—"}</Td>
                  <Td className="p-5">
                    <Badge variant={t.status === "pending" ? "pending" : t.status === "accepted" ? "success" : "neutral"}>
                      {t.status}
                    </Badge>
                  </Td>
                  <Td className="p-5 text-slate-500 dark:text-slate-400">{new Date(t.createdAt).toLocaleDateString()}</Td>
                  <Td className="p-5 flex gap-2">
                    {t.status === "pending" && (
                      <>
                        <Button variant="success-soft" size="xs" onClick={() => handleAccept(t.id)}>Accept</Button>
                        <Button variant="ghost" size="xs" className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-300 dark:hover:bg-slate-600" onClick={() => handleCancel(t.id)}>Cancel</Button>
                      </>
                    )}
                  </Td>
                </Tr>
              ))}
              {transfers.length === 0 && <Tr><Td colSpan={7} className="p-10 text-center text-slate-400 dark:text-slate-500">No transfers yet.</Td></Tr>}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      {showCreate && (
        <Modal
          open={showCreate}
          onClose={() => setShowCreate(false)}
          title="New Transfer"
          size="md"
          footer={
            <>
              <Button className="flex-1" onClick={handleCreate} disabled={formData.items.length === 0}>Create</Button>
              <Button variant="secondary" className="flex-1" onClick={() => setShowCreate(false)}>Cancel</Button>
            </>
          }
        >
          <div className="grid grid-cols-2 gap-3 mb-4">
            <div>
              <p className="text-xs text-slate-500 mb-1">Source outlet</p>
              <Select value={formData.sourceOutletId} onChange={(e) => setFormData({ ...formData, sourceOutletId: e.target.value })}>
                <option value="">Main stock</option>
                {outlets.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
              </Select>
            </div>
            <div>
              <p className="text-xs text-slate-500 mb-1">Destination outlet</p>
              <Select value={formData.destOutletId} onChange={(e) => setFormData({ ...formData, destOutletId: e.target.value })}>
                <option value="">No destination</option>
                {outlets.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
              </Select>
            </div>
          </div>

          <p className="text-xs text-slate-500 mb-2">Items</p>
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 mb-4">
            <div className="flex gap-2 mb-2">
              <Select value={draft.productId} onChange={(e) => setDraft({ ...draft, productId: e.target.value })} className="flex-1">
                <option value="">Select product</option>
                {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
              <Input type="number" placeholder="Qty" className="w-24" value={draft.quantity || ""} onChange={(e) => setDraft({ ...draft, quantity: Number(e.target.value) })} />
              <Button variant="secondary" size="sm" onClick={handleAddItem} disabled={!draft.productId || draft.quantity <= 0}><Plus className="w-4 h-4" /> Add</Button>
            </div>
            {formData.items.length > 0 && (
              <div className="space-y-1.5">
                {formData.items.map((it, idx) => {
                  const p = products.find((x) => x.id === it.productId);
                  return (
                    <div key={idx} className="flex items-center justify-between rounded-lg bg-slate-50 dark:bg-slate-800 px-3 py-2">
                      <p className="text-sm text-slate-700 dark:text-slate-200">{p?.name || it.productId}</p>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold">×{it.quantity}</p>
                        <button onClick={() => setFormData({ ...formData, items: formData.items.filter((_, i) => i !== idx) })} className="text-slate-400 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <Input placeholder="Notes" value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} />
        </Modal>
      )}
    </div>
  );
}

interface ForecastRow {
  productId: string; name: string; sku?: string; category: string | null;
  stock: number; velocity: number; daysRemaining: number | null; confidence: number;
  recommendedOrderQty: number; targetStock: number; reorderLevel: number | null;
  costPrice: number; sellingPrice: number; level: string;
}

interface ForecastResponse {
  generatedAt: string; windowDays: number; outlet: string | null; outlets: number;
  summary: { products: number; atRisk: number; overstock: number; opportunities: number; stockValue: number };
  rows: ForecastRow[];
  overstock: ForecastRow[];
  opportunities: { productId: string; name: string; fromOutletId: string; fromOutletName: string; toOutletId: string; toOutletName: string; qty: number; fromDays: number; toDays: number }[];
}

const LEVEL_TONE: Record<string, string> = {
  CRITICAL: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400",
  HIGH: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
  MEDIUM: "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400",
  OK: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
  OVERSTOCK: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
};

function ConfidenceBar({ value }: { value: number }) {
  const color = value >= 75 ? "bg-emerald-500" : value >= 45 ? "bg-amber-500" : "bg-slate-400";
  return (
    <div className="flex items-center gap-2">
      <div className="w-16 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
        <div className={`h-full ${color}`} style={{ width: `${value}%` }} />
      </div>
      <span className="text-xs text-slate-500">{value}%</span>
    </div>
  );
}

function ForecastTab() {
  const router = useRouter();
  const { toast } = useToast();
  const [data, setData] = useState<ForecastResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "risk" | "overstock">("all");
  const [creatingRequest, setCreatingRequest] = useState<string | null>(null);

  const fetch = useCallback(() => {
    setLoading(true);
    api.get<ForecastResponse>("/inventory/forecast").then(setData).catch(() => {}).finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetch(); }, [fetch]);

  const createRequest = async (o: any) => {
    setCreatingRequest(o.productId);
    try {
      await api.post("/outlet-requests", {
        supplyingOutletId: o.fromOutletId,
        requestingOutletId: o.toOutletId,
        notes: `Suggested transfer: ${o.name} (${o.qty} units)`,
        items: [{ productId: o.productId, quantity: o.qty }],
      });
      toast("Transfer request drafted", "success");
      router.push("/inventory/outlet-requests");
    } catch (e: any) {
      toast(e?.message || "Failed to create request", "error");
    } finally {
      setCreatingRequest(null);
    }
  };

  if (loading && !data) return <LoadingText />;
  if (!data) return <EmptyState icon={<Sparkles className="w-8 h-8" />} title="No forecast data" />;

  const rows = data.rows.filter((r) => filter === "all" ? true : filter === "risk" ? r.level !== "OK" && r.level !== "OVERSTOCK" : r.level === "OVERSTOCK");

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard label="Tracked Products" value={data.summary.products} />
        <StatCard label="At Risk (≤14d)" value={data.summary.atRisk} variant="danger" valueClassName="text-red-500" />
        <StatCard label="Overstock" value={data.summary.overstock} variant="warning" valueClassName="text-orange-500" />
        <StatCard label="Transfer Suggestions" value={data.summary.opportunities} variant="primary" valueClassName="text-sales" />
        <StatCard label="Stock Value" value={<>MVR {data.summary.stockValue.toLocaleString()}</>} />
      </div>

      <div className="flex gap-2">
        {([["all", "All"], ["risk", "At Risk"], ["overstock", "Overstock"]] as const).map(([k, label]) => (
          <FilterChip key={k} active={filter === k} onClick={() => setFilter(k)}>{label}</FilterChip>
        ))}
      </div>

      <TableContainer className="responsive-table">
        <TableScroll>
          <Table>
            <THead>
              <Tr className="border-b">
                <Th className="p-3 lg:p-5">Product</Th>
                <Th className="p-3 lg:p-5">Stock</Th>
                <Th className="p-3 lg:p-5">Velocity (30d)</Th>
                <Th className="p-3 lg:p-5">Days Left</Th>
                <Th className="p-3 lg:p-5">Confidence</Th>
                <Th className="p-3 lg:p-5">Rec. Order</Th>
                <Th className="p-3 lg:p-5">Status</Th>
              </Tr>
            </THead>
            <TBody>
              {rows.map((r) => (
                <Tr key={r.productId}>
                  <Td className="p-3 lg:p-5 font-medium">
                    <p>{r.name}</p>
                    {r.category && <p className="text-[11px] text-slate-400">{r.category}</p>}
                  </Td>
                  <Td className="p-3 lg:p-5">{r.stock}</Td>
                  <Td className="p-3 lg:p-5">{r.velocity > 0 ? `${r.velocity}/day` : "—"}</Td>
                  <Td className="p-3 lg:p-5">{r.daysRemaining != null ? `≈${r.daysRemaining}d` : "—"}</Td>
                  <Td className="p-3 lg:p-5"><ConfidenceBar value={r.confidence} /></Td>
                  <Td className="p-3 lg:p-5">{r.level === "OVERSTOCK" ? "—" : r.recommendedOrderQty}</Td>
                  <Td className="p-3 lg:p-5">
                    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${LEVEL_TONE[r.level] || ""}`}>{r.level}</span>
                  </Td>
                </Tr>
              ))}
              {rows.length === 0 && <Tr><Td colSpan={7} className="p-10 text-center text-slate-400 dark:text-slate-500">Nothing matches this filter.</Td></Tr>}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      {data.opportunities.length > 0 && (
        <Card>
          <CardBody>
            <div className="flex items-center gap-2 mb-3">
              <ArrowLeftRight className="w-4 h-4 text-sales" />
              <h3 className="font-semibold text-slate-800 dark:text-slate-100">Cross-Outlet Transfer Suggestions</h3>
            </div>
            <div className="space-y-2">
              {data.opportunities.slice(0, 8).map((o, idx) => (
                <div key={idx} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{o.name}</p>
                    <p className="text-xs text-slate-400">{o.fromOutletName} ({o.fromDays}d cover) → {o.toOutletName} ({o.toDays}d cover)</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <p className="text-sm font-semibold text-sales">{o.qty} units</p>
                    <Button size="xs" variant="secondary" disabled={creatingRequest === o.productId} onClick={() => createRequest(o)}>
                      {creatingRequest === o.productId ? "Creating..." : "Create Request"}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      {data.overstock.length > 0 && (
        <Card>
          <CardBody>
            <div className="flex items-center gap-2 mb-3">
              <Snowflake className="w-4 h-4 text-slate-400" />
              <h3 className="font-semibold text-slate-800 dark:text-slate-100">Overstocked Items</h3>
            </div>
            <div className="space-y-2">
              {data.overstock.slice(0, 8).map((o, idx) => (
                <div key={idx} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{o.name}</p>
                    <p className="text-xs text-slate-400">{o.stock} units · ≈{o.daysRemaining}d cover</p>
                  </div>
                  <p className="text-sm font-semibold text-slate-600 dark:text-slate-300 shrink-0">MVR {(o.costPrice * o.stock).toLocaleString()}</p>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      <AiInventoryInsights />
    </div>
  );
}

function AiInventoryInsights() {
  const [insights, setInsights] = useState<Insight[] | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api.get<{ insights: Insight[] }>("/ai-insights/inventory")
      .then((r) => setInsights(r.insights))
      .catch(() => setInsights([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading && insights == null) return <LoadingText />;
  if (!insights || insights.length === 0) return null;

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <Sparkles className="w-4 h-4 text-sales" />
        <h3 className="font-semibold text-slate-800 dark:text-slate-100">AI Recommendations</h3>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {insights.map((insight) => (
          <InsightCard key={insight.id} insight={insight} />
        ))}
      </div>
    </div>
  );
}

function BatchesTab() {
  const {toast} = useToast();
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [formData, setFormData] = useState({ productId: "", batchNumber: "", quantity: 0, costPrice: 0, expiryDate: "", notes: "" });
  const [products, setProducts] = useState<{ id: string; name: string }[]>([]);

  const fetch = useCallback(() => {
    Promise.all([
      api.get<Batch[]>("/inventory/batches"),
      api.get<{ id: string; name: string }[]>("/products").catch(() => []),
    ]).then(([b, p]) => { setBatches(b); setProducts(p); }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetch(); }, [fetch]);

  const handleCreate = async () => {
    try {
      await api.post("/inventory/batches", formData);
      setShowCreate(false);
      setFormData({ productId: "", batchNumber: "", quantity: 0, costPrice: 0, expiryDate: "", notes: "" });
      fetch();
      toast("Batch created!", "success");
    } catch { toast("Failed to create batch", "error"); }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this batch?")) return;
    try { await api.delete(`/inventory/batches/${id}`); fetch(); toast("Batch deleted", "success"); }
    catch { toast("Failed to delete batch", "error"); }
  };

  if (loading) return <LoadingText />;

  return (
    <div>
      <div className="flex justify-end mb-4">
        <Button onClick={() => setShowCreate(true)}>+ New Batch</Button>
      </div>

      <TableContainer className="responsive-table">
        <TableScroll>
          <Table>
            <THead>
              <Tr className="border-b">
                <Th className="p-5">Product</Th>
                <Th className="p-5">Batch #</Th>
                <Th className="p-5">Qty</Th>
                <Th className="p-5">Cost Price</Th>
                <Th className="p-5">Expiry</Th>
                <Th className="p-5">Received</Th>
                <Th className="p-5">Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {batches.map((b) => (
                <Tr key={b.id}>
                  <Td className="p-5 font-medium">{b.product?.name || "—"}</Td>
                  <Td className="p-5 font-mono text-sm">{b.batchNumber}</Td>
                  <Td className="p-5">{b.quantity}</Td>
                  <Td className="p-5">{b.costPrice ? `MVR ${b.costPrice}` : "—"}</Td>
                  <Td className="p-5">{b.expiryDate ? new Date(b.expiryDate).toLocaleDateString() : "—"}</Td>
                  <Td className="p-5 text-slate-500 dark:text-slate-400">{new Date(b.receivedAt).toLocaleDateString()}</Td>
                  <Td className="p-5">
                    <Button variant="ghost" size="xs" className="text-red-600 hover:text-red-700 dark:text-red-400" onClick={() => handleDelete(b.id)}>Delete</Button>
                  </Td>
                </Tr>
              ))}
              {batches.length === 0 && <Tr><Td colSpan={7} className="p-10 text-center text-slate-400 dark:text-slate-500">No batches yet.</Td></Tr>}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      {showCreate && (
        <Modal
          open={showCreate}
          onClose={() => setShowCreate(false)}
          title="New Batch"
          size="sm"
          footer={
            <>
              <Button className="flex-1" onClick={handleCreate} disabled={!formData.productId || !formData.batchNumber}>Create</Button>
              <Button variant="secondary" className="flex-1" onClick={() => setShowCreate(false)}>Cancel</Button>
            </>
          }
        >
          <Select value={formData.productId} onChange={(e) => setFormData({ ...formData, productId: e.target.value })} className="mb-3">
            <option value="">Select product</option>
            {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Input placeholder="Batch number" value={formData.batchNumber} onChange={(e) => setFormData({ ...formData, batchNumber: e.target.value })} className="mb-3" />
          <Input type="number" placeholder="Quantity" value={formData.quantity || ""} onChange={(e) => setFormData({ ...formData, quantity: Number(e.target.value) })} className="mb-3" />
          <Input type="number" step="0.01" placeholder="Cost price" value={formData.costPrice || ""} onChange={(e) => setFormData({ ...formData, costPrice: Number(e.target.value) })} className="mb-3" />
          <Input type="date" value={formData.expiryDate} onChange={(e) => setFormData({ ...formData, expiryDate: e.target.value })} className="mb-3" />
        </Modal>
      )}
    </div>
  );
}

function StockCountsTab() {
  const {toast} = useToast();
  const [counts, setCounts] = useState<StockCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [showDetail, setShowDetail] = useState<StockCount | null>(null);
  const [products, setProducts] = useState<StockItem[]>([]);
  const [formItems, setFormItems] = useState<{ productId: string; countedQty: number }[]>([]);
  const [stockSearch, setStockSearch] = useState("");
  const [showScanner, setShowScanner] = useState(false);

  const matchesStockCountSearch = (p: StockItem | undefined) => {
    if (!p) return false;
    if (!stockSearch.trim()) return true;
    const q = stockSearch.trim().toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      !!p.sku?.toLowerCase().includes(q) ||
      barcodeMatchesQuery(p.barcode, stockSearch)
    );
  };

  const fetch = useCallback(() => {
    Promise.all([
      api.get<StockCount[]>("/inventory/stock-counts"),
      api.get<StockItem[]>("/inventory/stock").catch(() => []),
    ]).then(([c, p]) => { setCounts(c); setProducts(p); }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetch(); }, [fetch]);

  const openCreate = () => {
    setFormItems(products.map(p => ({ productId: p.id, countedQty: p.stock })));
    setShowCreate(true);
  };

  const handleCreate = async () => {
    try {
      await api.post("/inventory/stock-counts", { items: formItems.filter(i => i.productId) });
      setShowCreate(false);
      fetch();
      toast("Stock count started!", "success");
    } catch { toast("Failed to create stock count", "error"); }
  };

  const handleComplete = async (id: string) => {
    try { await api.put(`/inventory/stock-counts/${id}/complete`, {}); fetch(); toast("Stock count completed!", "success"); }
    catch { toast("Failed to complete", "error"); }
  };

  const viewDetail = async (id: string) => {
    try {
      const count = await api.get<StockCount>(`/inventory/stock-counts/${id}`);
      setShowDetail(count);
    } catch { toast("Failed to load details", "error"); }
  };

  if (loading) return <LoadingText />;

  return (
    <div>
      <div className="flex justify-end mb-4">
        <Button onClick={openCreate}>+ New Count</Button>
      </div>

      <TableContainer className="responsive-table">
        <TableScroll>
          <Table>
            <THead>
              <Tr className="border-b">
                <Th className="p-5">Status</Th>
                <Th className="p-5">Outlet</Th>
                <Th className="p-5">Items</Th>
                <Th className="p-5">Notes</Th>
                <Th className="p-5">Created</Th>
                <Th className="p-5">Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {counts.map((c) => {
                const variances = c.items.filter(i => i.variance !== 0).length;
                return (
                  <Tr key={c.id}>
                    <Td className="p-5">
                      <Badge variant={c.status === "completed" ? "success" : c.status === "in_progress" ? "info" : "neutral"}>
                        {c.status}
                      </Badge>
                    </Td>
                    <Td className="p-5 text-slate-500 dark:text-slate-400">{c.outlet?.name || "—"}</Td>
                    <Td className="p-5">{c.items.length} items{variances > 0 && <span className="text-orange-500 ml-1 dark:text-orange-400">({variances} variances)</span>}</Td>
                    <Td className="p-5 text-slate-500 dark:text-slate-400 max-w-[150px] truncate">{c.notes || "—"}</Td>
                    <Td className="p-5 text-slate-500 dark:text-slate-400">{new Date(c.createdAt).toLocaleDateString()}</Td>
                    <Td className="p-5 flex gap-2">
                      <Button variant="ghost" size="xs" className="text-sales hover:text-sales dark:text-sales" onClick={() => viewDetail(c.id)}>View</Button>
                      {c.status === "in_progress" && (
                        <Button variant="success-soft" size="xs" onClick={() => handleComplete(c.id)}>Complete</Button>
                      )}
                    </Td>
                  </Tr>
                );
              })}
              {counts.length === 0 && <Tr><Td colSpan={6} className="p-10 text-center text-slate-400 dark:text-slate-500">No stock counts yet.</Td></Tr>}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      {showCreate && (
        <Modal
          open={showCreate}
          onClose={() => setShowCreate(false)}
          title="New Stock Count"
          size="lg"
          footer={
            <>
              <Button className="flex-1" onClick={handleCreate}>Start Count</Button>
              <Button variant="secondary" className="flex-1" onClick={() => setShowCreate(false)}>Cancel</Button>
            </>
          }
        >
          <div className="flex items-center gap-2 mb-3">
            <Input type="text" placeholder="Search by name, SKU or scan barcode..." value={stockSearch} onChange={(e) => setStockSearch(e.target.value)} className="flex-1" />
            <Button type="button" variant="secondary" size="sm" onClick={() => setShowScanner(true)} title="Scan barcode with camera">
              <Camera className="w-4 h-4" /> Scan
            </Button>
          </div>
          <div className="max-h-80 overflow-y-auto space-y-2 mb-4">
            {formItems.filter((fi) => matchesStockCountSearch(products.find(pp => pp.id === fi.productId))).map((fi, idx) => {
              const p = products.find(pp => pp.id === fi.productId);
              const variance = fi.countedQty - (p?.stock || 0);
              return (
                <div key={fi.productId} className="flex items-center gap-2 bg-slate-50 rounded-xl p-3 dark:bg-slate-700/50">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{p?.name || fi.productId}</p>
                    {(p?.barcode || p?.sku) && <p className="text-[11px] font-mono text-slate-400 truncate">{p?.barcode || p?.sku}</p>}
                  </div>
                  <span className="text-xs text-slate-400 shrink-0">sys: {p?.stock || 0}</span>
                  <Input type="number" inputMode="decimal" value={fi.countedQty} onChange={(e) => {
                    const next = [...formItems];
                    next[idx] = { ...next[idx], countedQty: Number(e.target.value) };
                    setFormItems(next);
                  }} className="w-20 text-center shrink-0" />
                  {variance !== 0 && <span className={`text-xs font-medium shrink-0 ${variance > 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>{variance > 0 ? `+${variance}` : variance}</span>}
                </div>
              );
            })}
            {formItems.length > 0 && !formItems.some((fi) => matchesStockCountSearch(products.find(pp => pp.id === fi.productId))) && (
              <p className="text-sm text-slate-400 text-center py-6">No products match &ldquo;{stockSearch}&rdquo;.</p>
            )}
          </div>
        </Modal>
      )}

      {showDetail && (
        <Modal
          open={!!showDetail}
          onClose={() => setShowDetail(null)}
          title="Stock Count Details"
          description={`Status: ${showDetail.status} · ${showDetail.items.length} items`}
          size="lg"
          footer={
            <Button variant="secondary" onClick={() => setShowDetail(null)}>Close</Button>
          }
        >
          <div className="max-h-72 overflow-y-auto space-y-2">
            {showDetail.items.map((item) => (
              <div key={item.id} className="flex items-center justify-between bg-slate-50 rounded-xl p-3 dark:bg-slate-700/50">
                <span className="text-sm font-medium flex-1">{item.product?.name || item.productId}</span>
                <span className="text-xs text-slate-400 mx-2">{item.expectedQty} → {item.countedQty}</span>
                {item.variance !== 0 && (
                  <span className={`text-xs font-medium ${item.variance > 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
                    {item.variance > 0 ? `+${item.variance}` : item.variance}
                  </span>
                )}
              </div>
            ))}
          </div>
        </Modal>
      )}

      <BarcodeScannerModal
        open={showScanner}
        title="Scan Barcode for Stock Count"
        onClose={() => setShowScanner(false)}
        onDetected={(code) => {
          setShowScanner(false);
          const clean = code.trim();
          setStockSearch(clean);
          const match = products.find((p) => barcodesMatch(p.barcode, clean) || (p.sku && p.sku.trim().toLowerCase() === clean.toLowerCase()));
          if (!match) toast(`No product found for barcode "${clean}"`, "error");
        }}
      />
    </div>
  );
}

function WastageTab() {
  const {toast} = useToast();
  const [movements, setMovements] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  const [showLog, setShowLog] = useState(false);
  const [formData, setFormData] = useState({ productId: "", quantity: 1, reason: "" });
  const [products, setProducts] = useState<{ id: string; name: string; sku?: string; barcode?: string }[]>([]);
  const [wProductSearch, setWProductSearch] = useState("");
  const [wShowDropdown, setWShowDropdown] = useState(false);

  const fetch = useCallback(() => {
    Promise.all([
      api.get<Movement[]>("/inventory/movements"),
      api.get<{ id: string; name: string; sku?: string; barcode?: string }[]>("/products").catch(() => []),
    ]).then(([m, p]) => {
      setMovements(m.filter(mv => mv.type === "wastage"));
      setProducts(p);
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetch(); }, [fetch]);

  const handleLog = async () => {
    try {
      await api.post("/inventory/wastage", formData);
      setShowLog(false);
      setFormData({ productId: "", quantity: 1, reason: "" });
      fetch();
      toast("Wastage logged!", "success");
    } catch { toast("Failed to log wastage", "error"); }
  };

  if (loading) return <LoadingText />;

  return (
    <div>
      <div className="flex justify-end mb-4">
        <Button variant="warning" onClick={() => setShowLog(true)}>+ Log Wastage</Button>
      </div>

      <TableContainer className="responsive-table">
        <TableScroll>
          <Table>
            <THead>
              <Tr className="border-b">
                <Th className="p-5">Product</Th>
                <Th className="p-5">Qty</Th>
                <Th className="p-5">Reason</Th>
                <Th className="p-5">Date</Th>
              </Tr>
            </THead>
            <TBody>
              {movements.map((m) => (
                <Tr key={m.id}>
                  <Td className="p-5 font-medium">{m.product?.name || m.productId.slice(0, 12) + "..."}</Td>
                  <Td className="p-5 text-red-600 dark:text-red-400">{m.quantity}</Td>
                  <Td className="p-5 text-slate-500 dark:text-slate-400">{m.notes || "—"}</Td>
                  <Td className="p-5 text-slate-500 dark:text-slate-400">{new Date(m.createdAt).toLocaleString()}</Td>
                </Tr>
              ))}
              {movements.length === 0 && <Tr><Td colSpan={4} className="p-10 text-center text-slate-400 dark:text-slate-500">No wastage recorded.</Td></Tr>}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      {showLog && (
        <Modal
          open={showLog}
          onClose={() => setShowLog(false)}
          title="Log Wastage"
          size="sm"
          footer={
            <>
              <Button variant="warning" className="flex-1" onClick={handleLog} disabled={!formData.productId || formData.quantity <= 0}>Log</Button>
              <Button variant="secondary" className="flex-1" onClick={() => setShowLog(false)}>Cancel</Button>
            </>
          }
        >
          <div className="relative mb-3">
            <Input value={wProductSearch} onChange={(e) => { setWProductSearch(e.target.value); setWShowDropdown(true); if (formData.productId) setFormData({ ...formData, productId: "" }); }}
              onFocus={() => setWShowDropdown(true)} placeholder="Search product by name, SKU, or barcode..." autoComplete="off" />
            {formData.productId && (() => {
              const sel = products.find(p => p.id === formData.productId);
              return sel ? <span className="absolute right-3 top-3 text-xs font-medium text-sales dark:text-sales truncate max-w-[60%] text-right">{sel.name}</span> : null;
            })()}
            {wShowDropdown && (
              <div className="absolute z-10 top-full mt-1 left-0 right-0 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto dark:bg-slate-800 dark:border-slate-700">
                {(() => {
                  const q = wProductSearch.toLowerCase();
                  const matches = products.filter(p => !q || p.name.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q) || barcodeMatchesQuery(p.barcode, wProductSearch));
                  return matches.length > 0 ? matches.slice(0, 50).map(p => (
                    <button key={p.id} type="button" onClick={() => { setFormData({ ...formData, productId: p.id }); setWProductSearch(""); setWShowDropdown(false); }}
                      className="w-full text-left px-4 py-2.5 text-sm hover:bg-orange-50 transition flex items-center gap-2 dark:hover:bg-slate-700/50">
                      <span className="flex-1 truncate">{p.name}</span>
                      <span className="text-xs text-slate-400 shrink-0">{p.sku || p.barcode || ""}</span>
                    </button>
                  )) : <p className="px-4 py-3 text-sm text-slate-400 dark:text-slate-500">No products match</p>;
                })()}
              </div>
            )}
          </div>
          <Input type="number" placeholder="Quantity" value={formData.quantity || ""} onChange={(e) => setFormData({ ...formData, quantity: Number(e.target.value) })} className="mb-3" />
          <Input placeholder="Reason (e.g. expired, damaged)" value={formData.reason} onChange={(e) => setFormData({ ...formData, reason: e.target.value })} className="mb-3" />
        </Modal>
      )}
    </div>
  );
}

function MovementsTab() {
  const [movements, setMovements] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  const [mFrom, setMFrom] = useState("");
  const [mTo, setMTo] = useState("");

  const fetchMovements = () => {
    const params = new URLSearchParams();
    if (mFrom) params.set("from", mFrom);
    if (mTo) params.set("to", mTo);
    api.get<Movement[]>(`/inventory/movements?${params}`).then(setMovements).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { fetchMovements(); }, [mFrom, mTo]);

  if (loading) return <LoadingText />;

  return (
    <div>
      <div className="flex items-center gap-3 mb-4">
        <Input type="date" value={mFrom} onChange={(e) => setMFrom(e.target.value)} className="w-auto px-3 py-2" />
        <span className="text-slate-400 dark:text-slate-500">to</span>
        <Input type="date" value={mTo} onChange={(e) => setMTo(e.target.value)} className="w-auto px-3 py-2" />
        {(mFrom || mTo) && (
          <Button variant="ghost" size="xs" className="text-slate-500 hover:text-slate-700 dark:text-slate-400" onClick={() => { setMFrom(""); setMTo(""); }}>Clear</Button>
        )}
        <span className="text-sm text-slate-400 dark:text-slate-500">{movements.length} movements</span>
        <Button variant="success-soft" onClick={() => {
          const csv = "\uFEFFProduct,Type,Quantity,Reference,Notes,Date\n" + movements.map((m) => `"${m.product?.name || m.productId}","${m.type}",${m.quantity},"${m.reference || ""}","${(m.notes || "").replace(/"/g, '""')}","${new Date(m.createdAt).toISOString()}"`).join("\n");
          const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" })); a.download = "inventory-movements.csv"; a.click();
        }}><FileSpreadsheet className="w-4 h-4 inline-block" /> CSV</Button>
      </div>
    <TableContainer>
      <TableScroll>
        <Table>
          <THead>
            <Tr className="border-b">
              <Th className="p-5">Product</Th>
              <Th className="p-5">Type</Th>
              <Th className="p-5">Qty</Th>
              <Th className="p-5">Reference</Th>
              <Th className="p-5">Notes</Th>
              <Th className="p-5">Date</Th>
            </Tr>
          </THead>
          <TBody>
            {movements.map((m) => (
              <Tr key={m.id}>
                <Td className="p-5 font-medium text-sm">{m.product?.name || m.productId.slice(0, 12) + "..."}</Td>
                <Td className="p-5">
                  <Badge variant={m.type === "sold" ? "info" : m.type === "wastage" ? "danger" : m.type === "transferred" ? "pending" : "neutral"}>
                    {m.type}
                  </Badge>
                </Td>
                <Td className={`p-5 font-medium ${m.quantity < 0 ? "text-red-600 dark:text-red-400" : "text-green-600 dark:text-green-400"}`}>{m.quantity}</Td>
                <Td className="p-5 text-slate-500 dark:text-slate-400 text-sm">{m.reference || "—"}</Td>
                <Td className="p-5 text-slate-500 dark:text-slate-400 max-w-[200px] truncate">{m.notes || "—"}</Td>
                <Td className="p-5 text-slate-500 dark:text-slate-400">{new Date(m.createdAt).toLocaleString()}</Td>
              </Tr>
            ))}
            {movements.length === 0 && <Tr><Td colSpan={6} className="p-10 text-center text-slate-400 dark:text-slate-500">No movements yet.</Td></Tr>}
          </TBody>
        </Table>
      </TableScroll>
    </TableContainer>
    </div>
  );
}

interface ExpiringBatch {
  id: string; batchNumber: string; quantity: number; expiryDate: string; costPrice: number | null;
  daysUntilExpiry: number | null;
  product: { id: string; name: string; sku: string | null };
}

function ExpiringTab() {
  const [data, setData] = useState<{ expired: ExpiringBatch[]; expiringSoon: ExpiringBatch[] }>({ expired: [], expiringSoon: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<{ expired: ExpiringBatch[]; expiringSoon: ExpiringBatch[] }>("/inventory/expiring?days=30").then((r) => setData(r)).catch(() => {}).finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingText />;

  const allBatches = [...data.expired, ...data.expiringSoon];

  return (
    <div className="space-y-5">
      {data.expired.length > 0 && (
        <div>
          <h3 className="text-lg font-bold text-red-700 dark:text-red-400 mb-3 flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-red-500" /> Expired ({data.expired.length})
          </h3>
          <BatchList batches={data.expired} />
        </div>
      )}
      {data.expiringSoon.length > 0 && (
        <div>
          <h3 className="text-lg font-bold text-amber-700 dark:text-amber-400 mb-3 flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-amber-500" /> Expiring Soon ({data.expiringSoon.length})
          </h3>
          <BatchList batches={data.expiringSoon} />
        </div>
      )}
      {allBatches.length === 0 && (
        <EmptyState icon={<Check className="w-8 h-8" />} description="No batches are expiring within 30 days." />
      )}
    </div>
  );
}

function BatchList({batches}: { batches: ExpiringBatch[] }) {
  return (
    <div className="space-y-3">
      {batches.map((b) => (
        <Card key={b.id} className="border-l-4" style={{ borderColor: b.daysUntilExpiry !== null && b.daysUntilExpiry < 0 ? "#ef4444" : b.daysUntilExpiry !== null && b.daysUntilExpiry <= 7 ? "#f59e0b" : "#3b82f6" }}>
          <CardBody className="p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-800 dark:text-slate-100">{b.product.name}</p>
                <div className="flex items-center gap-3 mt-1 text-xs text-slate-400 dark:text-slate-500">
                  <span>Batch: {b.batchNumber}</span>
                  {b.product.sku && <span>SKU: {b.product.sku}</span>}
                  <span>Qty: {b.quantity}</span>
                </div>
                {b.costPrice != null && <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">Cost: MVR {b.costPrice.toFixed(2)}</p>}
              </div>
              <div className="text-right shrink-0">
                <p className={`text-sm font-bold ${b.daysUntilExpiry !== null && b.daysUntilExpiry < 0 ? "text-red-600 dark:text-red-400" : b.daysUntilExpiry !== null && b.daysUntilExpiry <= 7 ? "text-amber-600 dark:text-amber-400" : "text-blue-600 dark:text-blue-400"}`}>
                  {b.daysUntilExpiry !== null ? (b.daysUntilExpiry < 0 ? `${Math.abs(b.daysUntilExpiry)} days ago` : `${b.daysUntilExpiry} days`) : "—"}
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500">{b.expiryDate ? new Date(b.expiryDate).toLocaleDateString() : "No expiry"}</p>
              </div>
            </div>
          </CardBody>
        </Card>
      ))}
    </div>
  );
}
