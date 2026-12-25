"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {api} from "@/lib/api";
import { Button, Badge, StatCard, Card, CardBody, EmptyState } from "@/components/ui";

interface Batch {
  id: string; batchNumber: string; quantity: number; costPrice: number | null;
  expiryDate: string | null; receivedAt: string;
}

interface RecentSale {
  productName: string; quantity: number; totalPrice: number;
  sale: { id: string; total: number; createdAt: string; customer: { name: string } | null };
}

interface Movement {
  id: string; type: string; quantity: number; reference: string; notes: string; createdAt: string;
}

interface ProductStats {
  product: any;
  batches: Batch[];
  recentSales: RecentSale[];
  recentMovements: Movement[];
  totalSoldQty: number;
  totalSoldValue: number;
}

export default function ProductDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const [data, setData] = useState<ProductStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<ProductStats>("/products/" + id + "/stats").then(setData).catch(() => router.push("/products")).finally(() => setLoading(false));
  }, [id]);

  const generateBarcode = useCallback(async () => {
    try {
      const updated = await api.post("/products/" + id + "/generate-barcode", {});
      setData({ ...data!, product: updated });
    } catch {}
  }, [id, data]);

  if (loading) return <div className="p-8 text-slate-500">Loading product...</div>;
  if (!data) return null;

  const p = data.product;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/products" className="text-sm text-slate-400 hover:text-slate-600">&larr; Products</Link>
        <span className="text-slate-300">/</span>
        <h1 className="page-title">{p.name}</h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Product Info */}
        <Card className="lg:col-span-2">
          <CardBody>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
            <div><span className="text-slate-400">SKU</span><p className="font-medium">{p.sku || "—"}</p></div>
            <div><span className="text-slate-400">Barcode</span><p className="font-medium">{p.barcode || "—"} {!p.barcode && <button onClick={generateBarcode} className="text-xs text-sales hover:text-sales ml-2 font-normal">Generate</button>}</p></div>
            <div><span className="text-slate-400">Category</span><p className="font-medium">{p.category?.name || "—"}</p></div>
            <div><span className="text-slate-400">Brand</span><p className="font-medium">{p.brand?.name || "—"}</p></div>
            <div><span className="text-slate-400">Unit</span><p className="font-medium">{p.unit?.name || "—"}</p></div>
            <div><span className="text-slate-400">Tax Group</span><p className="font-medium">{p.taxGroup?.name || "—"}</p></div>
            <div><span className="text-slate-400">Selling Price</span><p className="font-bold text-green-600">MVR {p.sellingPrice?.toFixed(2)}</p></div>
            <div><span className="text-slate-400">Cost Price</span><p className="font-medium">{p.costPrice ? `MVR ${p.costPrice.toFixed(2)}` : "—"}</p></div>
            <div><span className="text-slate-400">Margin</span><p className="font-medium">{p.costPrice ? `${((p.sellingPrice - p.costPrice) / p.sellingPrice * 100).toFixed(1)}%` : "—"}</p></div>
            <div><span className="text-slate-400">Stock</span><p className={`font-bold ${p.stock <= 0 ? "text-red-600" : p.stock <= (p.lowStockThreshold || 0) ? "text-amber-600" : "text-green-600"}`}>{p.trackStock ? p.stock : "N/A"}</p></div>
            <div><span className="text-slate-400">Low Stock Threshold</span><p className="font-medium">{p.lowStockThreshold ?? "—"}</p></div>
            <div><span className="text-slate-400">Track Stock</span><p className="font-medium">{p.trackStock ? "Yes" : "No"}</p></div>
            <div><span className="text-slate-400">Taxable</span><p className="font-medium">{p.isTaxable ? "Yes" : "No"}</p></div>
            <div><span className="text-slate-400">Status</span><p className={`font-medium ${p.isActive === false ? "text-red-500" : "text-green-600"}`}>{p.isActive === false ? "Archived" : "Active"}</p></div>
            <div><span className="text-slate-400">Type</span><p className="font-medium capitalize">{p.type || "—"}</p></div>
          </div>
          {p.description && <p className="mt-4 text-sm text-slate-500 border-t pt-4">{p.description}</p>}
          <div className="mt-4 pt-4 border-t flex gap-2">
            <Button asChild>
              <Link href={`/products?edit=${p.id}`}>Edit Product</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href={`/inventory/adjust?productId=${p.id}`}>Adjust Stock</Link>
            </Button>
          </div>
          </CardBody>
        </Card>

        {/* Stats Cards */}
        <div className="space-y-4">
          <StatCard
            variant="success"
            label="Total Sold"
            value={
              <>
                <span>{data.totalSoldQty} units</span>
                <span className="block text-xs font-normal text-slate-500 mt-1">MVR {data.totalSoldValue.toFixed(2)}</span>
              </>
            }
          />
          <StatCard label="Stock Batches" value={data.batches.length} />
          <StatCard label="Recent Movements" value={data.recentMovements.length} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Batches */}
        <Card>
          <CardBody>
          <h3 className="font-semibold text-slate-700 mb-4">Stock Batches</h3>
          {data.batches.length > 0 ? (
            <div className="space-y-2">
              {data.batches.map((b) => (
                <div key={b.id} className="flex items-center justify-between text-sm py-2 border-b border-slate-50">
                  <div>
                    <p className="font-medium">{b.batchNumber}</p>
                    <p className="text-xs text-slate-400">Qty: {b.quantity}{b.costPrice ? ` · Cost: MVR ${b.costPrice.toFixed(2)}` : ""}</p>
                  </div>
                  <div className="text-right text-xs">
                    <p>{b.expiryDate ? new Date(b.expiryDate).toLocaleDateString() : "No expiry"}</p>
                    <p className="text-slate-400">Received: {new Date(b.receivedAt).toLocaleDateString()}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="text-slate-400 text-center py-8 text-sm">No batches</p>}
          </CardBody>
        </Card>

        {/* Recent Sales */}
        <Card>
          <CardBody>
          <h3 className="font-semibold text-slate-700 mb-4">Recent Sales</h3>
          {data.recentSales.length > 0 ? (
            <div className="space-y-2">
              {data.recentSales.map((s, i) => (
                <div key={i} className="flex items-center justify-between text-sm py-2 border-b border-slate-50">
                  <div>
                    <p className="font-medium">{s.sale.customer?.name || "Walk-in"}</p>
                    <p className="text-xs text-slate-400">{new Date(s.sale.createdAt).toLocaleString()}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-medium">{s.quantity} units</p>
                    <p className="text-xs text-slate-400">MVR {s.totalPrice.toFixed(2)}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="text-slate-400 text-center py-8 text-sm">No sales yet</p>}
          </CardBody>
        </Card>
      </div>

      {/* Recent Movements */}
      {data.recentMovements.length > 0 && (
        <Card>
          <CardBody>
          <h3 className="font-semibold text-slate-700 mb-4">Stock Movements</h3>
          <div className="divide-y text-sm">
            {data.recentMovements.map((m) => (
              <div key={m.id} className="flex items-center justify-between py-2">
                <div>
                  <Badge variant={
                    m.type === "sold" ? "info"
                    : m.type === "purchase_receipt" ? "success"
                    : m.type === "purchase_return" ? "danger"
                    : m.type === "wastage" ? "danger"
                    : "neutral"
                  }>{m.type.replace("_", " ")}</Badge>
                  <span className="text-slate-400 ml-2 text-xs">{m.reference || ""}</span>
                  {m.notes && <p className="text-xs text-slate-400 mt-0.5">{m.notes}</p>}
                </div>
                <span className={`font-medium ${m.quantity < 0 ? "text-red-600" : "text-green-600"}`}>{m.quantity > 0 ? "+" : ""}{m.quantity}</span>
              </div>
            ))}
          </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
