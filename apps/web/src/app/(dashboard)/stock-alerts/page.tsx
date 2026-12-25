"use client";

import { useEffect, useState } from "react";
import { Check, Package } from "lucide-react";

import Link from "next/link";
import {api} from "@/lib/api";
import {formatCurrency} from "@/lib/currency";
import { Button, Badge, Card, EmptyState } from "@/components/ui";

interface StockAlertProduct {
  id: string; name: string; sku: string | null; barcode: string | null;
  stock: number; lowStockThreshold: number | null; sellingPrice: number; costPrice: number | null;
  suggestedOrder: number;
  category: { name: string } | null; unit: { name: string } | null;
}

interface StockAlerts {
  outOfStock: StockAlertProduct[];
  lowStock: StockAlertProduct[];
  alertCount: number;
}

export default function StockAlertsPage() {
  const [data, setData] = useState<StockAlerts | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchAlerts = () => api.get<StockAlerts>("/inventory/stock-alerts").then(setData).catch(() => {}).finally(() => setLoading(false));

  useEffect(() => { fetchAlerts(); }, []);

  if (loading) return <div className="p-8 text-slate-500">Loading stock alerts...</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="page-title">Stock Alerts</h1>
          <p className="text-sm text-slate-500 mt-1">
            {data?.alertCount ?? 0} product{(data?.alertCount ?? 0) !== 1 ? "s" : ""} need attention
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={async () => {
            try { const r = await api.post<{ created: number }>("/purchase-requests/auto-generate", {}); alert(`${r.created} purchase request(s) generated!`); } catch { alert("Failed to generate"); }
          }}>Generate Purchase Requests</Button>
          <Button variant="secondary" asChild><Link href="/purchase-requests">View Requests</Link></Button>
          <Button variant="secondary" asChild><Link href="/inventory">View All Stock</Link></Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Out of Stock */}
        <div>
          <h2 className="text-lg font-bold text-red-700 mb-3 flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-red-500" /> Out of Stock ({data?.outOfStock.length ?? 0})
          </h2>
          {data?.outOfStock && data.outOfStock.length > 0 ? (
            <div className="space-y-3">
              {data.outOfStock.map((p) => <AlertCard key={p.id} product={p} alertType="out" />)}
            </div>
          ) : (
            <Card><EmptyState icon={<Package className="w-8 h-8" />} title="No out-of-stock products" /></Card>
          )}
        </div>

        {/* Low Stock */}
        <div>
          <h2 className="text-lg font-bold text-amber-700 mb-3 flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-amber-500" /> Low Stock ({data?.lowStock.length ?? 0})
          </h2>
          {data?.lowStock && data.lowStock.length > 0 ? (
            <div className="space-y-3">
              {data.lowStock.map((p) => <AlertCard key={p.id} product={p} alertType="low" />)}
            </div>
          ) : (
            <Card><EmptyState icon={<Check className="w-8 h-8" />} title="All tracked products are well stocked" /></Card>
          )}
        </div>
      </div>
    </div>
  );
}

function AlertCard({ product: p, alertType }: { product: StockAlertProduct; alertType: "out" | "low" }) {
  const borderColor = alertType === "out" ? "border-red-200" : "border-amber-200";

  return (
    <Card className={`p-4 border-l-4 ${borderColor}`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <Link href={`/products?id=${p.id}`} className="font-semibold text-slate-800 hover:text-primary truncate block">{p.name}</Link>
          <div className="flex items-center gap-3 mt-1 text-xs text-slate-400">
            {p.sku && <span>SKU: {p.sku}</span>}
            {p.barcode && <span>Barcode: {p.barcode}</span>}
            {p.category && <span>{p.category.name}</span>}
          </div>
          <div className="flex items-center gap-4 mt-2 text-sm">
            <Badge variant={alertType === "out" ? "danger" : "warning"}>
              {alertType === "out" ? "0 in stock" : `${p.stock} / ${p.lowStockThreshold ?? "?"}`}
            </Badge>
            {p.costPrice && <span className="text-slate-500">Cost: {formatCurrency(p.costPrice)}</span>}
            <span className="text-slate-500">Price: {formatCurrency(p.sellingPrice)}</span>
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className="text-xs text-slate-400 mb-1">Suggested order</p>
          <p className="text-lg font-bold text-slate-700">{p.suggestedOrder}</p>
          {p.unit && <p className="text-xs text-slate-400">{p.unit.name}</p>}
        </div>
      </div>
      <div className="flex gap-2 mt-3 pt-3 border-t border-slate-100 dark:border-slate-700">
        <Button size="xs" asChild><Link href={`/purchasing`}>Create PO</Link></Button>
        <Button size="xs" variant="secondary" asChild><Link href={`/products?id=${p.id}`}>Edit</Link></Button>
        <Button size="xs" variant="secondary" asChild><Link href={`/inventory?search=${encodeURIComponent(p.name)}`}>Stock</Link></Button>
      </div>
    </Card>
  );
}
