"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import {useParams} from "next/navigation";
import Link from "next/link";
import {api, cachedGet} from "@/lib/api";
import {formatCurrency} from "@/lib/currency";
import {generateModernReceiptHtml} from "@/lib/receipt";
import {
  Button, Badge, statusVariant, Input, Select, Modal, EmptyState, FilterChip,
  Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td,
} from "@/components/ui";

interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  gstTin?: string;
  creditLimit: number;
  outstandingBalance: number;
  loyaltyPoints: number;
  notes: string;
}

interface TransactionItem {
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

interface Transaction {
  id: string;
  date: string;
  type: "charge" | "payment";
  total: number;
  note: string | null;
  items: TransactionItem[];
  runningBalance: number;
}

type PrintContent =
  | { type: "receipt"; tx: Transaction; customerName: string }
  | { type: "statement"; customer: Customer; transactions: Transaction[]; fromDate: string; toDate: string; totalInPeriod: number };

function formatDate(d: string) {
  return new Date(d).toLocaleDateString("en-MV", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatTime(d: string) {
  return new Date(d).toLocaleTimeString("en-MV", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function buildModernReceipt(tx: Transaction, customerName: string, settings: Record<string, any>): string {
  const receiptData = {
    saleId: tx.id,
    customerName,
    date: new Date(tx.date).toLocaleString(),
    items: tx.items.map((i) => ({ name: i.name, qty: i.quantity, totalPrice: i.totalPrice })),
    subtotal: tx.total,
    discount: 0,
    tax: 0,
    total: tx.total,
    paymentMethod: "",
  };
  return generateModernReceiptHtml(settings, receiptData);
}

function statementHtml(
  customer: Customer,
  transactions: Transaction[],
  fromDate: string,
  toDate: string,
  totalInPeriod: number
) {
  const dateRange = fromDate || toDate
    ? `${fromDate ? new Date(fromDate).toLocaleDateString() : "earliest"} – ${toDate ? new Date(toDate).toLocaleDateString() : "today"}`
    : "All time";

  let chargeIndex = 0;
  const rows = transactions.map(tx => {
    const isCharge = tx.type === "charge";
    const label = isCharge ? `Charge #${++chargeIndex}` : "Payment";
    const saleId = tx.id.slice(0, 8).toUpperCase();

    if (isCharge && tx.items.length > 0) {
      const itemRows = tx.items.map(item => `
        <tr style="font-size:12px;color:#64748B">
          <td style="padding-left:32px">${new Date(tx.date).toLocaleDateString()}</td>
          <td></td>
          <td>${item.name}</td>
          <td style="text-align:center">${item.quantity}</td>
          <td style="text-align:right">MVR ${item.unitPrice.toFixed(2)}</td>
          <td style="text-align:right">MVR ${item.totalPrice.toFixed(2)}</td>
          <td></td>
        </tr>`).join("");
      return `
        <tr style="font-weight:600;background:#F8FAFC">
          <td>${new Date(tx.date).toLocaleDateString()}</td>
          <td style="color:var(--muted)">${saleId}</td>
          <td>${label}</td>
          <td></td>
          <td></td>
          <td style="text-align:right">MVR ${tx.total.toFixed(2)}</td>
          <td style="text-align:right">MVR ${tx.runningBalance.toFixed(2)}</td>
        </tr>${itemRows}`;
    }

    return `
    <tr>
      <td>${new Date(tx.date).toLocaleDateString()}</td>
      <td style="color:var(--muted)">${tx.type === "charge" ? saleId : ""}</td>
      <td>${label}</td>
      <td></td>
      <td></td>
      <td style="text-align:right">MVR ${Math.abs(tx.total).toFixed(2)}</td>
      <td style="text-align:right">MVR ${tx.runningBalance.toFixed(2)}</td>
    </tr>`;
  }).join("");

  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>Credit Statement – ${customer.name}</title>
<style>
:root{--primary:#4F46E5;--text:#0F172A;--muted:#64748B;--border:#E2E8F0;--bg:#F8FAFC}
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:'Inter',sans-serif;background:var(--bg);color:var(--text);padding:30px}
.statement{max-width:900px;margin:auto;background:#fff;border-radius:16px;padding:40px;box-shadow:0 1px 3px rgba(0,0,0,.08)}
h2{font-size:28px;font-weight:800;color:var(--primary);text-align:center;margin-bottom:4px}
.sub{text-align:center;color:var(--muted);margin-bottom:20px}
.info{display:flex;justify-content:space-between;gap:20px;margin-bottom:24px;padding:16px;background:var(--bg);border-radius:12px;font-size:13px}
.info strong{color:var(--text)}.info span{color:var(--muted)}
h3{font-size:12px;text-transform:uppercase;letter-spacing:1px;color:var(--primary);margin-bottom:16px;font-weight:700}
table{width:100%;border-collapse:collapse;font-size:13px}
thead{background:#F8FAFC}th{text-align:left;padding:12px;font-size:11px;font-weight:600;color:var(--muted);text-transform:uppercase}
td{padding:10px 12px;border-bottom:1px solid var(--border)}
.total-row{font-weight:700;border-top:2px solid var(--primary);color:var(--primary)}
.footer{text-align:center;margin-top:24px;color:var(--muted);font-size:12px}
@media print{@page{size:A4 portrait;margin:8mm}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}body{background:white;padding:0;font-size:9px}.statement{box-shadow:none;border-radius:0;max-width:100%;padding:12px}h2{font-size:20px;margin-bottom:2px}.sub{font-size:10px;margin-bottom:8px}.info{padding:8px 12px;margin-bottom:10px;font-size:10px}th{padding:6px 8px;font-size:8px}td{padding:4px 6px;font-size:9px}.total-row{font-size:10px}}
</style></head><body>
<div class="statement">
<h2>Credit Statement</h2>
<p class="sub">${customer.name} · ${dateRange}</p>
<div class="info"><div><span>Phone:</span> <strong>${customer.phone || "-"}</strong></div><div><span>Credit Limit:</span> <strong>MVR ${customer.creditLimit.toFixed(2)}</strong></div><div><span>Outstanding:</span> <strong>MVR ${customer.outstandingBalance.toFixed(2)}</strong></div></div>
<h3>Transactions</h3>
<table><thead><tr><th>Date</th><th>ID</th><th>Type / Item</th><th style="text-align:center">Qty</th><th style="text-align:right">Unit Price</th><th style="text-align:right">Amount</th><th style="text-align:right">Balance</th></tr></thead>
<tbody>${rows}</tbody>
<tfoot><tr class="total-row"><td colspan="5">Total credit sales in period</td><td style="text-align:right">MVR ${totalInPeriod.toFixed(2)}</td><td></td></tr></tfoot></table>
<p class="footer">Generated on ${new Date().toLocaleString()}</p>
</div></body></html>`;
}

export default function CustomerDetailPage() {
  const params = useParams();
  const id = params.id as string;

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [expandedTx, setExpandedTx] = useState<string | null>(null);
  const [printContent, setPrintContent] = useState<PrintContent | null>(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [paymentNote, setPaymentNote] = useState("");
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [receiptSettings, setReceiptSettings] = useState<Record<string, any>>({});
  const [viewTab, setViewTab] = useState<"credit" | "sales">("credit");
  const [salesHistory, setSalesHistory] = useState<any[]>([]);
  const [salesLoading, setSalesLoading] = useState(false);
  const frameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!id) return;
    Promise.all([
      api.get<Customer>(`/customers/${id}`),
      api.get<Transaction[]>(`/customers/${id}/credit-transactions`),
      cachedGet<any>("/settings").catch(() => ({})),
    ]).then(([c, txns, s]) => {
      setCustomer(c);
      setTransactions(txns);
      setReceiptSettings(s || {});
      setLoading(false);
    }).catch(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    if (!printContent || !frameRef.current) return;

    const frame = frameRef.current;
    const doc = frame.contentDocument || frame.contentWindow!.document;
    const html =
      printContent.type === "receipt"
        ? buildModernReceipt(printContent.tx, printContent.customerName, receiptSettings)
        : statementHtml(
            printContent.customer,
            printContent.transactions,
            printContent.fromDate,
            printContent.toDate,
            printContent.totalInPeriod
          );

    doc.open();
    doc.write(html);
    doc.close();

    setTimeout(() => {
      frame.contentWindow!.focus();
      frame.contentWindow!.print();
    }, 250);

    const afterPrint = () => setPrintContent(null);
    window.addEventListener("afterprint", afterPrint);
    return () => window.removeEventListener("afterprint", afterPrint);
  }, [printContent]);

  const handleFilter = useCallback(async (from?: string, to?: string) => {
    setLoading(true);
    const p = new URLSearchParams();
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    const qs = p.toString();
    try {
      const txns = await api.get<Transaction[]>(
        `/customers/${id}/credit-transactions${qs ? `?${qs}` : ""}`
      );
      setTransactions(txns);
    } catch {
      // ignore
    }
    setLoading(false);
  }, [id]);

  const handleReceivePayment = async () => {
    if (!customer || paymentAmount <= 0) return;
    setPaymentLoading(true);
    try {
      await api.post(`/customers/${customer.id}/receive-payment`, {
        amount: paymentAmount,
        paymentMethod,
        note: paymentNote || undefined,
      });
      // Refresh data
      const [updatedCustomer, txns] = await Promise.all([
        api.get<Customer>(`/customers/${customer.id}`),
        api.get<Transaction[]>(`/customers/${customer.id}/credit-transactions`),
      ]);
      setCustomer(updatedCustomer);
      setTransactions(txns);
      setShowPaymentModal(false);
      setPaymentAmount(0);
      setPaymentNote("");
    } catch {
      // error silently
    }
    setPaymentLoading(false);
  };

  const fetchSalesHistory = async () => {
    setSalesLoading(true);
    try {
      const p = new URLSearchParams();
      if (fromDate) p.set("from", fromDate);
      if (toDate) p.set("to", toDate);
      const qs = p.toString();
      const data = await api.get<any[]>(`/customers/${id}/sales${qs ? `?${qs}` : ""}`);
      setSalesHistory(data);
    } catch {}
    setSalesLoading(false);
  };

  const totalInPeriod = transactions.reduce((sum, t) => sum + t.total, 0);

  if (loading && !customer) {
    return <p className="text-slate-500">Loading customer...</p>;
  }

  if (!customer) {
    return <p className="text-slate-500">Customer not found.</p>;
  }

  const remainingCredit = customer.creditLimit - customer.outstandingBalance;

  return (
    <div className="space-y-6">
      {/* Hidden iframe for printing */}
      <iframe ref={frameRef} style={{ position: "absolute", width: 0, height: 0, border: "none" }} title="print-frame" />

      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-slate-400">
        <Link href="/customers" className="hover:text-slate-600">Customers</Link>
        <span>/</span>
        <span className="text-slate-800 font-medium">{customer.name}</span>
      </div>

      {/* Customer Info Card */}
      <div className="bg-white rounded-3xl p-6 card-shadow">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="page-title">{customer.name}</h2>
            <p className="text-slate-500 text-sm mt-1">
              {customer.phone || "No phone"} {customer.email ? `· ${customer.email}` : ""}
            </p>
            {customer.address && (
              <p className="text-slate-400 text-xs mt-0.5">{customer.address}</p>
            )}
          </div>
          <div className="text-right">
            <p className="text-sm text-slate-500">Outstanding Balance</p>
            <p className={`text-2xl font-bold ${customer.outstandingBalance > 0 ? "text-kitchen" : "text-success"}`}>
              {formatCurrency(customer.outstandingBalance)}
            </p>
            {customer.outstandingBalance > 0 && (
              <Button
                variant="success"
                size="sm"
                onClick={() => setShowPaymentModal(true)}
                className="mt-2"
              >
                Receive Payment
              </Button>
            )}
          </div>
        </div>
          {customer.gstTin && (
            <p className="text-xs text-slate-400 mt-2">GST TIN: {customer.gstTin}</p>
          )}
          <div className="flex gap-6 mt-4 pt-4 border-t border-slate-100">
            <div>
              <p className="text-xs text-slate-400">Credit Limit</p>
              <p className="font-semibold">{formatCurrency(customer.creditLimit)}</p>
            </div>
          <div>
            <p className="text-xs text-slate-400">Remaining Credit</p>
            <p className={`font-semibold ${remainingCredit > 0 ? "text-success" : "text-kitchen"}`}>
              {formatCurrency(remainingCredit)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Loyalty Points</p>
            <p className="font-semibold text-sales">{customer.loyaltyPoints}</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-4">
        <FilterChip active={viewTab === "credit"} onClick={() => setViewTab("credit")}>Credit Statement</FilterChip>
        <FilterChip active={viewTab === "sales"} onClick={() => { setViewTab("sales"); fetchSalesHistory(); }}>Sales History</FilterChip>
      </div>

      {viewTab === "credit" && (
      <div className="bg-white rounded-3xl p-6 card-shadow">
        <h3 className="font-bold text-lg mb-4">Credit Statement</h3>

        {/* Date Range Filter */}
        <div className="flex items-end gap-3 mb-6">
          <div>
            <label className="text-xs text-slate-500">From</label>
            <Input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="mt-1 w-auto"
            />
          </div>
          <div>
            <label className="text-xs text-slate-500">To</label>
            <Input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="mt-1 w-auto"
            />
          </div>
          <Button
            size="sm"
            onClick={() => handleFilter(fromDate, toDate)}
          >
            Filter
          </Button>
          {(fromDate || toDate) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setFromDate("");
                setToDate("");
                handleFilter("", "");
              }}
              className="text-slate-500 hover:text-slate-700"
            >
              Clear
            </Button>
          )}
          <div className="flex-1" />
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPrintContent({ type: "statement", customer, transactions, fromDate, toDate, totalInPeriod })}
            disabled={transactions.length === 0}
          >
            Print Statement
          </Button>
        </div>

        {/* Transactions Table */}
        <TableContainer>
          <TableScroll>
            <Table>
              <THead>
                <Tr>
                  <Th>Date</Th>
                  <Th>Type</Th>
                  <Th>Reference</Th>
                  <Th>Items</Th>
                  <Th className="text-right">Total</Th>
                  <Th className="text-right">Running Balance</Th>
                  <Th className="text-center">Receipt</Th>
                </Tr>
              </THead>
              <TBody>
                {transactions.map((tx) => (
                  <Tr key={tx.id} className="group">
                    <Td>
                      <div>{formatDate(tx.date)}</div>
                      <div className="text-xs text-slate-400">{formatTime(tx.date)}</div>
                    </Td>
                    <Td>
                      {tx.type === "payment" ? (
                        <span className="text-success font-medium">Payment</span>
                      ) : (
                        <span className="text-kitchen font-medium">Charge</span>
                      )}
                    </Td>
                    <Td className="font-mono text-slate-500">
                      {tx.id.slice(0, 8).toUpperCase()}
                    </Td>
                    <Td>
                      {tx.type === "charge" ? (
                        <>
                          <button
                            onClick={() => setExpandedTx(expandedTx === tx.id ? null : tx.id)}
                            className="text-sales hover:text-sales text-xs font-medium"
                          >
                            {expandedTx === tx.id ? "Hide" : "View"} items ({tx.items.length})
                          </button>
                          {expandedTx === tx.id && (
                            <div className="mt-2 bg-slate-50 rounded-xl p-3 space-y-1">
                              {tx.items.map((item, i) => (
                                <div key={i} className="flex justify-between text-xs">
                                  <span>
                                    {item.name} x{item.quantity}
                                  </span>
                                  <span className="font-medium">
                                    {formatCurrency(item.totalPrice)}
                                  </span>
                                </div>
                              ))}
                              {tx.note && (
                                <p className="text-xs text-slate-400 pt-1 border-t border-slate-200 mt-1">
                                  Note: {tx.note}
                                </p>
                              )}
                            </div>
                          )}
                        </>
                      ) : (
                        <span className="text-xs text-slate-400">
                          {tx.note}
                        </span>
                      )}
                    </Td>
                    <Td className="font-medium text-right">
                      <span className={tx.type === "payment" ? "text-success" : ""}>
                        {tx.type === "payment" ? "" : ""}{formatCurrency(Math.abs(tx.total))}
                      </span>
                    </Td>
                    <Td className="text-right">
                      <span className={`font-semibold ${tx.runningBalance > 0 ? "text-kitchen" : "text-success"}`}>
                        {formatCurrency(tx.runningBalance)}
                      </span>
                    </Td>
                    <Td className="text-center">
                      {tx.type === "charge" ? (
                        <button
                          onClick={() => setPrintContent({ type: "receipt", tx, customerName: customer.name })}
                          className="text-xs text-sales hover:text-sales font-medium"
                        >
                          Print
                        </button>
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </Td>
                  </Tr>
                ))}
                {transactions.length === 0 && (
                  <Tr>
                    <Td colSpan={7}>
                      <EmptyState title="No credit transactions found." />
                    </Td>
                  </Tr>
                )}
              </TBody>
            </Table>
          </TableScroll>
        </TableContainer>

        {/* Summary */}
        {transactions.length > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-200 flex justify-between text-sm">
            <span className="text-slate-500">
              Total credit sales in period
            </span>
            <span className="font-bold text-lg">
              {formatCurrency(totalInPeriod)}
            </span>
          </div>
        )}
      </div>
      )}

      {viewTab === "sales" && (
      <div className="bg-white rounded-3xl p-6 card-shadow">
        <h3 className="font-bold text-lg mb-4">Sales History</h3>

        {/* Date Range Filter */}
        <div className="flex items-end gap-3 mb-6">
          <div>
            <label className="text-xs text-slate-500">From</label>
            <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="mt-1 w-auto" />
          </div>
          <div>
            <label className="text-xs text-slate-500">To</label>
            <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="mt-1 w-auto" />
          </div>
          <Button size="sm" onClick={fetchSalesHistory}>Filter</Button>
          {(fromDate || toDate) && (
            <Button variant="ghost" size="sm" className="text-slate-500 hover:text-slate-700" onClick={() => { setFromDate(""); setToDate(""); fetchSalesHistory(); }}>Clear</Button>
          )}
        </div>

        {salesLoading ? (
          <p className="text-slate-400 text-center py-8">Loading...</p>
        ) : salesHistory.length === 0 ? (
          <p className="text-slate-400 text-center py-8">No sales found.</p>
        ) : (
          <TableContainer>
            <TableScroll>
              <Table>
                <THead>
                  <Tr>
                    <Th>Date</Th>
                    <Th>ID</Th>
                    <Th>Items</Th>
                    <Th>Method</Th>
                    <Th className="text-right">Total</Th>
                    <Th>Status</Th>
                  </Tr>
                </THead>
                <TBody>
                  {salesHistory.map((s) => (
                    <Tr key={s.id} className="group">
                      <Td>{new Date(s.createdAt).toLocaleDateString()}</Td>
                      <Td className="font-mono text-slate-500">{s.id.slice(0, 8).toUpperCase()}</Td>
                      <Td className="text-slate-500">{s.items?.length || 0} items</Td>
                      <Td><Badge variant="neutral" className="capitalize">{s.paymentMethod.replace("_", " ")}</Badge></Td>
                      <Td className="font-bold text-right">{formatCurrency(s.total)}</Td>
                      <Td><Badge variant={statusVariant(s.status)}>{s.status}</Badge></Td>
                    </Tr>
                  ))}
                </TBody>
                <tfoot>
                  <Tr className="font-bold border-t-2 border-slate-200">
                    <Td colSpan={4}>Total</Td>
                    <Td className="text-right">{formatCurrency(salesHistory.reduce((s, r) => s + r.total, 0))}</Td>
                    <Td></Td>
                  </Tr>
                </tfoot>
              </Table>
            </TableScroll>
          </TableContainer>
        )}
      </div>
      )}

      {/* Receive Payment Modal */}
      <Modal
        open={showPaymentModal}
        onClose={() => setShowPaymentModal(false)}
        title="Receive Payment"
        description={`${customer.name} · Outstanding: ${formatCurrency(customer.outstandingBalance)}`}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => { setShowPaymentModal(false); setPaymentAmount(0); setPaymentNote(""); }}>
              Cancel
            </Button>
            <Button
              variant="success"
              onClick={handleReceivePayment}
              disabled={paymentLoading || paymentAmount <= 0}
              loading={paymentLoading}
            >
              {paymentLoading ? "Processing..." : "Confirm Payment"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="text-sm text-slate-500">Amount</label>
            <Input
              type="number"
              value={paymentAmount || ""}
              onChange={(e) => setPaymentAmount(Number(e.target.value))}
              max={customer.outstandingBalance}
              className="text-lg font-bold mt-1"
              autoFocus
            />
          </div>

          <div>
            <label className="text-sm text-slate-500">Payment Method</label>
            <Select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="mt-1"
            >
              <option value="cash">Cash</option>
              <option value="card">Card</option>
              <option value="bank_transfer">Bank Transfer</option>
            </Select>
          </div>

          <div>
            <label className="text-sm text-slate-500">Note (optional)</label>
            <Input
              type="text"
              value={paymentNote}
              onChange={(e) => setPaymentNote(e.target.value)}
              placeholder="e.g. Partial payment"
              className="mt-1"
            />
          </div>
        </div>
      </Modal>

      {/* Back link */}
      <Link
        href="/customers"
        className="inline-block text-sm text-slate-500 hover:text-slate-700"
      >
        &larr; Back to Customers
      </Link>
    </div>
  );
}
