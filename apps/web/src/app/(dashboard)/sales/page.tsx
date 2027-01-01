"use client";

import { useEffect, useState } from "react";
import { Printer, ReceiptText, User } from "lucide-react";

import Link from "next/link";
import {api, cachedGet} from "@/lib/api";
import {generateModernReceiptHtml} from "@/lib/receipt";
import {formatCurrency} from "@/lib/currency";
import { Badge, Button, Card, CardBody, EmptyState, FilterChip, Input, PageHeader, Select, statusVariant } from "@/components/ui";

interface SaleItem {
  id: string; productName: string; quantity: number; totalPrice: number;
}

interface Sale {
  id: string; total: number; subtotal: number; discount: number; tax: number;
  paymentMethod: string; paymentReference?: string | null; status: string; receiptSlug: string | null;
  note: string | null; createdAt: string;
  customer: { id: string; name: string; phone: string } | null;
  user: { id: string; name: string } | null;
  items: SaleItem[];
}

export default function SalesPage() {
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [methodFilter, setMethodFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("completed");
  const [showFilters, setShowFilters] = useState(false);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const fetchSales = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (statusFilter) params.set("status", statusFilter);
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    const qs = params.toString();
    api.get<Sale[]>(`/sales${qs ? `?${qs}` : ""}`).then(setSales).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { fetchSales(); }, [statusFilter, fromDate, toDate]);

  const filtered = sales.filter((s) => {
    if (methodFilter && s.paymentMethod !== methodFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      const matchCustomer = s.customer?.name.toLowerCase().includes(q) || s.customer?.phone.includes(q);
      const matchNote = s.note?.toLowerCase().includes(q);
      const matchReference = s.paymentReference?.toLowerCase().includes(q);
      const matchId = s.id.includes(q);
      const matchUser = s.user?.name.toLowerCase().includes(q);
      if (!matchCustomer && !matchNote && !matchReference && !matchId && !matchUser) return false;
    }
    return true;
  });

  const printReceipt = async (slug: string) => {
    try {
      const [res, settingsRes] = await Promise.all([
        fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}/public/receipt/${slug}`),
        cachedGet<any>("/settings").catch(() => ({})),
      ]);
      const raw = await res.json();
      const iframe = document.createElement("iframe");
      iframe.style.display = "none";
      document.body.appendChild(iframe);
      const writeHtml = (win: Window) => {
        const settings = {
          businessName: raw.businessName,
          receiptLogo: raw.receiptLogo,
          receiptHeader: raw.receiptHeader,
          receiptFooter: raw.receiptFooter,
          receiptPaperSize: settingsRes.receiptPaperSize,
          gstRegNo: raw.gstRegNo,
          taxName: raw.taxName || settingsRes.taxName,
          taxInclusivePricing: raw.taxInclusivePricing ?? settingsRes.taxInclusivePricing,
          businessAddress: raw.businessAddress,
          businessPhone: raw.businessPhone,
          businessEmail: raw.businessEmail,
          businessRegNo: raw.businessRegNo,
          currency: raw.currency,
        };
        const receiptData = {
          saleId: raw.sale.id,
          customerName: raw.sale.customerName,
          date: new Date(raw.sale.createdAt).toLocaleString(),
          items: raw.sale.items.map((i: any) => ({ name: i.productName, qty: i.quantity, totalPrice: i.totalPrice })),
          subtotal: raw.sale.subtotal,
          discount: raw.sale.discount,
          tax: raw.sale.tax,
          total: raw.sale.total,
          paymentMethod: raw.sale.paymentMethod,
        };
        const html = generateModernReceiptHtml(settings, receiptData);
        win.document.write(html);
        win.document.close();
        setTimeout(() => { win.focus(); win.print(); }, 250);
      };
      iframe.onload = () => writeHtml(iframe.contentWindow!);
      if (iframe.contentDocument?.readyState === "complete") writeHtml(iframe.contentWindow!);
    } catch { alert("Failed to load receipt"); }
  };

  const paymentMethods = [...new Set(sales.map((s) => s.paymentMethod))];

  return (
    <div>
      <PageHeader title="Sales History" subtitle="View, filter, and manage your transactions" />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        {["completed", "pending", "held", "refunded", "pending_verification", ""].map((s) => (
          <FilterChip key={s} active={statusFilter === s} onClick={() => setStatusFilter(s)}>
            {s === "pending_verification" ? "Pending Verification" : s ? s.charAt(0).toUpperCase() + s.slice(1) : "All"}
          </FilterChip>
        ))}
        <Button variant="outline" size="sm" onClick={() => setShowFilters(!showFilters)}>
          {showFilters ? "Hide" : "More"} Filters
        </Button>
      </div>

      {showFilters && (
        <div className="flex flex-wrap items-center gap-3 mb-4 p-4 bg-white rounded-2xl card-shadow">
          <Input type="text" placeholder="Search by customer, user, or note..." value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 min-w-[200px]" />
          <Select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)} className="w-auto">
            <option value="">All Methods</option>
            {paymentMethods.map((m) => <option key={m} value={m}>{m.replace("_", " ")}</option>)}
          </Select>
          <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-auto" />
          <span className="text-slate-400">to</span>
          <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-auto" />
          {(fromDate || toDate) && <Button variant="ghost" size="sm" className="text-xs text-slate-500 hover:text-slate-700" onClick={() => { setFromDate(""); setToDate(""); }}>Clear</Button>}
        </div>
      )}

      {loading ? <p className="text-slate-500">Loading...</p> : filtered.length === 0 ? (
        <EmptyState icon={<ReceiptText className="w-8 h-8" />} title="No sales found" />
      ) : (
        <div className="space-y-3">
          {filtered.map((sale) => (
            <div key={sale.id} className="bg-white rounded-2xl p-5 card-shadow">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-slate-800">
                      {sale.customer?.name || "Walk-in Customer"}
                    </span>
                    <Badge variant={statusVariant(sale.status)}>
                      {sale.status.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-4 mt-1 text-xs text-slate-400">
                    <span>{new Date(sale.createdAt).toLocaleString()}</span>
                    <span>{sale.items.length} item{sale.items.length !== 1 ? "s" : ""}</span>
                    <span className="capitalize">{sale.paymentMethod.replace("_", " ")}</span>
                    {sale.user && <span>by {sale.user.name}</span>}
                  </div>
                  {sale.paymentMethod === "bank_transfer" && sale.paymentReference && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      <span className="font-medium text-slate-600 dark:text-slate-300">Transfer reference:</span>{" "}
                      <span className="font-mono">{sale.paymentReference}</span>
                    </p>
                  )}
                  {sale.note && <p className="text-xs text-slate-400 mt-1 italic">{sale.note}</p>}
                </div>
                <div className="text-right shrink-0">
                  <p className="text-lg font-bold text-slate-800">{formatCurrency(sale.total)}</p>
                  <div className="flex gap-1 mt-1 justify-end">
                    {sale.receiptSlug && (
                      <button onClick={() => printReceipt(sale.receiptSlug!)} title="Print receipt"
                        className="px-3 py-1 rounded-lg text-xs font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200 transition">
                        <Printer className="w-4 h-4 inline-block" /> Receipt
                      </button>
                    )}
                    {sale.customer && (
                      <Link href={`/customers/${sale.customer.id}`} title="View customer"
                        className="px-3 py-1 rounded-lg text-xs font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200 transition">
                        <User className="w-4 h-4 inline-block" /> Customer
                      </Link>
                    )}
                  </div>
                </div>
              </div>

              {sale.items.length > 0 && (
                <details className="mt-3">
                  <summary className="text-xs text-slate-400 cursor-pointer hover:text-slate-600 select-none">Show items ({sale.items.length})</summary>
                  <div className="mt-2 divide-y text-sm border-t">
                    {sale.items.map((item) => (
                      <div key={item.id} className="flex justify-between py-1.5 text-xs">
                        <span className="text-slate-600">{item.productName} x{item.quantity}</span>
                        <span className="text-slate-500">{formatCurrency(item.totalPrice)}</span>
                      </div>
                    ))}
                    {sale.discount > 0 && <div className="flex justify-between py-1.5 text-xs text-red-500"><span>Discount</span><span>-{formatCurrency(sale.discount)}</span></div>}
                    {sale.tax > 0 && <div className="flex justify-between py-1.5 text-xs text-orange-500"><span>Tax</span><span>{formatCurrency(sale.tax)}</span></div>}
                  </div>
                </details>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
