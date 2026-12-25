"use client";

import { useEffect, useState } from "react";
import { BarChart3, FileSpreadsheet, Printer } from "lucide-react";

import Link from "next/link";
import {api} from "@/lib/api";
import { Button, Badge, statusVariant, StatCard, EmptyState, Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td } from "@/components/ui";

interface Asset {
  id: string; assetCode: string; name: string;
  category?: { name: string } | null;
  purchaseDate: string; cost: number;
  accountingAccumulatedDepreciation?: number;
  accountingNetBookValue: number;
  taxWrittenDownValue?: number;
  status: string;
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export default function AssetRegisterReport() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");

  useEffect(() => {
    const params = statusFilter ? `?status=${statusFilter}` : "";
    api.get<Asset[]>(`/fixed-assets${params}`).then(setAssets).catch(() => {}).finally(() => setLoading(false));
  }, [statusFilter]);

  const totalCost = assets.reduce((s, a) => s + a.cost, 0);
  const totalAccumDep = assets.reduce((s, a) => s + (a.accountingAccumulatedDepreciation || 0), 0);
  const totalNBV = assets.reduce((s, a) => s + a.accountingNetBookValue, 0);

  if (loading) return <p className="text-slate-500 dark:text-slate-400">Loading...</p>;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Asset Register Report</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Complete asset listing for MIRA compliance and audit purposes</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" asChild><Link href="/fixed-assets">&larr; Back</Link></Button>
          <Button variant="outline" asChild className="text-sales border-sales hover:bg-sales-light dark:border-sales dark:text-sales dark:hover:bg-sales/20">
            <a href={`${API_BASE}/fixed-assets/export/xlsx${statusFilter ? `?status=${statusFilter}` : ""}`}><FileSpreadsheet className="w-4 h-4 inline-block" /> XLSX</a>
          </Button>
          <Button variant="outline" asChild className="text-green-600 border-green-600 hover:bg-green-50 dark:border-green-500 dark:text-green-400 dark:hover:bg-green-950/40">
            <a href={`${API_BASE}/fixed-assets/export/csv${statusFilter ? `?status=${statusFilter}` : ""}`}><FileSpreadsheet className="w-4 h-4 inline-block" /> CSV</a>
          </Button>
          <Button variant="outline" onClick={() => window.print()}><Printer className="w-4 h-4 inline-block" /> Print</Button>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <StatCard label="Total Assets" value={assets.length} />
        <StatCard label="Total Cost" value={`MVR ${totalCost.toFixed(2)}`} />
        <StatCard label="Accumulated Depreciation" value={`MVR ${totalAccumDep.toFixed(2)}`} valueClassName="text-red-600 dark:text-red-400" />
        <StatCard label="Net Book Value" value={`MVR ${totalNBV.toFixed(2)}`} valueClassName="text-sales dark:text-sales" variant="primary" />
      </div>

      {/* Filter */}
      <div className="flex gap-2 mb-4">
        {["", "active", "disposed", "fully_expensed"].map((s) => (
          <button key={s} onClick={() => setStatusFilter(s)}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition ${statusFilter === s ? "bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900" : "bg-white border border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700"}`}>
            {s ? s.replace("_", " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "All"}
          </button>
        ))}
      </div>

      {/* Table */}
      <TableContainer>
        <TableScroll>
          <Table>
            <THead>
              <Tr>
                <Th>Code</Th>
                <Th>Name</Th>
                <Th>Category</Th>
                <Th>Purchase Date</Th>
                <Th className="text-right">Cost</Th>
                <Th className="text-right">Accum Dep</Th>
                <Th className="text-right">NBV</Th>
                <Th className="text-right">Tax WDV</Th>
                <Th>Status</Th>
              </Tr>
            </THead>
            <TBody>
              {assets.map((a) => (
                <Tr key={a.id}>
                  <Td className="font-mono text-xs">{a.assetCode}</Td>
                  <Td className="font-medium">{a.name}</Td>
                  <Td className="text-slate-500 dark:text-slate-400 text-sm">{a.category?.name || "—"}</Td>
                  <Td className="text-sm">{a.purchaseDate ? new Date(a.purchaseDate).toLocaleDateString() : "—"}</Td>
                  <Td className="text-right">MVR {a.cost.toFixed(2)}</Td>
                  <Td className="text-right text-red-600 dark:text-red-400">MVR {(a.accountingAccumulatedDepreciation || 0).toFixed(2)}</Td>
                  <Td className="text-right font-medium">MVR {a.accountingNetBookValue.toFixed(2)}</Td>
                  <Td className="text-right">MVR {(a.taxWrittenDownValue || 0).toFixed(2)}</Td>
                  <Td><Badge variant={statusVariant(a.status)}>{a.status.replace("_", " ")}</Badge></Td>
                </Tr>
              ))}
              {assets.length === 0 && (
                <Tr><Td colSpan={9}><EmptyState icon={<BarChart3 className="w-8 h-8" />} title="No assets found" /></Td></Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      <style jsx>{`
        @media print {
          .no-print { display: none !important; }
          body { background: white; }
        }
      `}</style>
    </div>
  );
}
