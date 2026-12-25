"use client";

import { useCallback, useEffect, useState } from "react";
import { Boxes, Download, Flame, PackageX, Snowflake, TriangleAlert, Trash2, Wallet } from "lucide-react";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { StatCard, Card, CardHeader, CardTitle, CardBody, EmptyState, Skeleton, TableContainer, TableScroll, Table, THead, TBody, Tr, Th, Td } from "@/components/ui";
import { DonutChartCard } from "@/components/analytics/charts";
import { exportCsv, type InventoryResponse, type ProductStat } from "./shared";

function ProductTable({ rows, moneyKey }: { rows: ProductStat[]; moneyKey?: string }) {
  return (
    <TableContainer>
      <TableScroll>
        <Table>
          <THead>
            <Tr>
              <Th>Product</Th><Th>Stock</Th><Th>Value</Th><Th>Sold (30d)</Th>{moneyKey ? <Th>Revenue</Th> : null}<Th>Coverage</Th>
            </Tr>
          </THead>
          <TBody>
            {rows.map((p) => (
              <Tr key={p.id}>
                <Td>
                  <p className="font-semibold text-slate-700">{p.name}</p>
                  {p.sku && <p className="text-[11px] text-slate-400">{p.sku}</p>}
                </Td>
                <Td>{p.stock}</Td>
                <Td>{formatCurrency(p.value)}</Td>
                <Td>{p.sold30}</Td>
                {moneyKey ? <Td>{formatCurrency(p.revenue30)}</Td> : null}
                <Td>{p.coverageDays != null ? `${p.coverageDays} days` : "—"}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      </TableScroll>
    </TableContainer>
  );
}

export default function InventoryTab({ outletQuery }: { outletQuery: string }) {
  const [data, setData] = useState<InventoryResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api.get<InventoryResponse>(`/analytics/inventory${outletQuery}`)
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [outletQuery]);

  useEffect(() => { load(); }, [load]);

  if (loading && !data) return <Skeleton className="h-72 w-full" />;
  if (!data) return <EmptyState icon={<Boxes className="w-8 h-8" />} title="No inventory data" />;

  const s = data.summary;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard label="Inventory Value" value={formatCurrency(s.inventoryValue)} icon={<Wallet className="w-5 h-5" />} variant="primary" />
        <StatCard label="Products" value={s.products} icon={<Boxes className="w-5 h-5" />} />
        <StatCard label="Low Stock" value={s.lowStock} icon={<TriangleAlert className="w-5 h-5" />} variant={s.lowStock > 0 ? "danger" : "default"} />
        <StatCard label="Dead Stock" value={s.deadStock} icon={<PackageX className="w-5 h-5" />} variant={s.deadStock > 0 ? "warning" : "default"} />
        <StatCard label="Adjustments" value={s.adjustmentCount} icon={<Flame className="w-5 h-5" />} />
        <StatCard label="Wastage" value={`${s.wastageCount} (${s.wastageQty}u)`} icon={<Trash2 className="w-5 h-5" />} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <DonutChartCard title="Stock Movements (30d)" data={data.movementsByType.map((m) => ({ name: m.type, value: Math.abs(m.quantity) }))} height={280} />
        <Card>
          <CardHeader>
            <CardTitle>Purchase Requests</CardTitle>
          </CardHeader>
          <CardBody>
            <div className="grid grid-cols-5 gap-2 text-center">
              <div className="rounded-xl bg-slate-50 py-4"><p className="text-2xl font-bold text-slate-700">{data.purchaseRequests.total}</p><p className="text-xs text-slate-500">Total</p></div>
              <div className="rounded-xl bg-slate-100 py-4"><p className="text-2xl font-bold text-slate-700">{data.purchaseRequests.draft}</p><p className="text-xs text-slate-500">Draft</p></div>
              <div className="rounded-xl bg-amber-50 py-4"><p className="text-2xl font-bold text-amber-700">{data.purchaseRequests.sent}</p><p className="text-xs text-slate-500">Sent</p></div>
              <div className="rounded-xl bg-emerald-50 py-4"><p className="text-2xl font-bold text-emerald-700">{data.purchaseRequests.converted}</p><p className="text-xs text-slate-500">Converted</p></div>
              <div className="rounded-xl bg-red-50 py-4"><p className="text-2xl font-bold text-red-700">{data.purchaseRequests.cancelled}</p><p className="text-xs text-slate-500">Cancelled</p></div>
            </div>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Fast Moving Items</CardTitle>
          <button
            onClick={() => exportCsv("fast-moving.csv", [
              { key: "name", label: "Product" }, { key: "stock", label: "Stock" }, { key: "sold30", label: "Sold 30d" },
              { key: "value", label: "Value" }, { key: "revenue30", label: "Revenue" },
            ], data.fastMoving)}
            className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center gap-1">
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
        </CardHeader>
        <CardBody>
          {data.fastMoving.length === 0 ? <EmptyState icon={<Flame className="w-8 h-8" />} title="No fast movers" /> : <ProductTable rows={data.fastMoving} moneyKey="revenue30" />}
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Slow Moving Items</CardTitle>
          </CardHeader>
          <CardBody>
            {data.slowMoving.length === 0 ? <EmptyState icon={<Snowflake className="w-8 h-8" />} title="No slow movers" /> : <ProductTable rows={data.slowMoving} moneyKey="revenue30" />}
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Low Stock</CardTitle>
          </CardHeader>
          <CardBody>
            {data.lowStock.length === 0 ? <EmptyState icon={<TriangleAlert className="w-8 h-8" />} title="No low stock" /> : <ProductTable rows={data.lowStock} />}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Dead Stock</CardTitle>
          <p className="text-xs text-slate-400 mt-0.5">Tracked items with stock but zero sales in the last 30 days</p>
        </CardHeader>
        <CardBody>
          {data.deadStock.length === 0 ? <EmptyState icon={<PackageX className="w-8 h-8" />} title="No dead stock" /> : <ProductTable rows={data.deadStock} />}
        </CardBody>
      </Card>
    </div>
  );
}
