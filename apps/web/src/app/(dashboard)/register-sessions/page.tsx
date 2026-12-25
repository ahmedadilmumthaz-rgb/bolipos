"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { Banknote, CreditCard, Landmark, LockOpen, NotebookPen, Printer, ReceiptText } from "lucide-react";

import {api} from "@/lib/api";
import {useSocketEvent} from "@/lib/socket";
import {formatCurrency} from "@/lib/currency";
import { Button, Card, CardHeader, CardTitle, CardBody, Input, Select, Label, Modal, TableContainer, TableScroll, Table, THead, TBody, Tr, Th, Td, EmptyState, StatCard, LoadingText } from "@/components/ui";

interface CashEvent {
  id: string;
  type: string;
  amount: number;
  reason: string | null;
  createdBy: string | null;
  createdAt: string;
}

interface SaleRef {
  id: string;
  total: number;
  paymentMethod: string;
  createdAt: string;
  receiptSlug: string | null;
}

interface RegisterSession {
  id: string;
  isOpen: boolean;
  openingCash: number;
  openingDenominations: string | null;
  currentCash: number;
  closingCash: number | null;
  closingDenominations: string | null;
  expectedCash: number | null;
  variance: number | null;
  userId: string | null;
  closedBy: string | null;
  notes: string | null;
  openedAt: string;
  closedAt: string | null;
  events: CashEvent[];
  sales?: SaleRef[];
}

const DEFAULT_DENOMS = [1000, 500, 100, 50, 20, 10, 5, 2, 1, 0.50, 0.25];

export default function RegisterPage() {
  const [status, setStatus] = useState<{ isOpen: boolean; session: RegisterSession | null } | null>(null);
  const [history, setHistory] = useState<RegisterSession[]>([]);
  const [denominations, setDenominations] = useState<number[]>(DEFAULT_DENOMS);
  const [loading, setLoading] = useState(true);
  const [openModal, setOpenModal] = useState<"open" | "close" | "event" | null>(null);
  const [openingCounts, setOpeningCounts] = useState<Record<string, number>>({});
  const [closingCounts, setClosingCounts] = useState<Record<string, number>>({});
  const [closeNotes, setCloseNotes] = useState("");
  const [eventType, setEventType] = useState("drop");
  const [eventAmount, setEventAmount] = useState(0);
  const [eventReason, setEventReason] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [detailSession, setDetailSession] = useState<RegisterSession | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const printFrameRef = useRef<HTMLIFrameElement>(null);

  const fetchSession = useCallback(async (id: string) => {
    setDetailLoading(true);
    try {
      const s = await api.get<RegisterSession>(`/register/${id}`);
      setDetailSession(s);
    } catch { setDetailSession(null); }
    setDetailLoading(false);
  }, []);

  const fetchData = useCallback(() => {
    setLoading(true);
    Promise.all([
      api.get<{ isOpen: boolean; session: RegisterSession | null }>("/register/status"),
      api.get<RegisterSession[]>("/register/history"),
      api.get<number[]>("/register/denominations"),
    ])
      .then(([s, h, d]) => { setStatus(s); setHistory(h); setDenominations(d); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);
  useSocketEvent("register:updated", () => { fetchData(); });

  const calcTotal = (counts: Record<string, number>) =>
    Object.entries(counts).reduce((s, [v, c]) => s + parseFloat(v) * c, 0);

  const handleOpen = async () => {
    setActionLoading(true);
    try {
      await api.post("/register/open", { openingDenominations: openingCounts });
      setOpenModal(null);
      setOpeningCounts({});
      fetchData();
    } catch { alert("Failed to open register"); }
    setActionLoading(false);
  };

  const handleClose = async () => {
    setActionLoading(true);
    try {
      await api.post("/register/close", { closingDenominations: closingCounts, notes: closeNotes || undefined });
      setOpenModal(null);
      setClosingCounts({});
      setCloseNotes("");
      fetchData();
    } catch { alert("Failed to close register"); }
    setActionLoading(false);
  };

  const handleEvent = async () => {
    if (!status?.session?.id) return;
    setActionLoading(true);
    try {
      await api.post(`/register/${status.session.id}/events`, {
        type: eventType,
        amount: eventAmount,
        reason: eventReason || undefined,
      });
      setOpenModal(null);
      setEventAmount(0);
      setEventReason("");
      fetchData();
    } catch { alert("Failed to record event"); }
    setActionLoading(false);
  };

  const initCounts = (): Record<string, number> =>
    Object.fromEntries(denominations.map((d) => [d.toString(), 0]));

  const openOpen = () => {
    setOpeningCounts(initCounts());
    setOpenModal("open");
  };

  const openClose = () => {
    const openDenoms = status?.session?.openingDenominations
      ? JSON.parse(status.session.openingDenominations)
      : {};
    const counts = initCounts();
    for (const d of denominations) {
      counts[d.toString()] = openDenoms[d.toString()] ?? 0;
    }
    setClosingCounts(counts);
    setCloseNotes("");
    setOpenModal("close");
  };

  const printReport = () => {
    const s = detailSession;
    if (!s) return;
    const totalDrops = s.events.filter((e) => e.type === "drop").reduce((sum, e) => sum + e.amount, 0);
    const totalPickups = s.events.filter((e) => e.type === "pickup").reduce((sum, e) => sum + e.amount, 0);
    const totalExpenses = s.events.filter((e) => e.type === "petty_cash" || e.type === "expense").reduce((sum, e) => sum + e.amount, 0);
    const totalSales = s.sales?.reduce((sum, sal) => sum + sal.total, 0) || 0;
    const openDenoms = s.openingDenominations ? Object.entries(JSON.parse(s.openingDenominations)).map(([d, c]) => ({ denom: parseFloat(d), count: c as number })) : [];
    const closeDenoms = s.closingDenominations ? Object.entries(JSON.parse(s.closingDenominations)).map(([d, c]) => ({ denom: parseFloat(d), count: c as number })) : [];
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Session Report</title><style>
      *{margin:0;padding:0;box-sizing:border-box}
      body{font-family:system-ui,-apple-system,sans-serif;padding:30px;color:#0F172A;font-size:12px}
      h1{font-size:22px;margin-bottom:4px}h2{font-size:14px;color:#64748B;margin-bottom:20px;font-weight:400}
      h3{font-size:13px;font-weight:600;margin-bottom:10px;color:#334155;border-bottom:2px solid #E2E8F0;padding-bottom:6px}
      .grid{display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:12px;margin-bottom:20px}
      .card{border:1px solid #E2E8F0;border-radius:8px;padding:12px;text-align:center}
      .card .label{font-size:10px;color:#64748B;margin-bottom:4px}
      .card .value{font-size:18px;font-weight:700}
      table{width:100%;border-collapse:collapse;margin-bottom:16px}
      th{text-align:left;padding:6px 8px;font-size:10px;color:#64748B;text-transform:uppercase;border-bottom:1px solid #E2E8F0;font-weight:600}
      td{padding:6px 8px;border-bottom:1px solid #F1F5F9;font-size:11px}
      .right{text-align:right}.pos{color:#16A34A}.neg{color:#DC2626}
      .variance{font-size:20px;font-weight:700}
      .denom-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-bottom:12px}
      .denom-item{display:flex;justify-content:space-between;padding:4px 8px;background:#F8FAFC;border-radius:4px;font-size:11px}
      @media print{@page{size:A4 portrait;margin:10mm}body{padding:0}}
    </style></head><body>
      <h1>Register Session Report</h1>
      <h2>Opened: ${new Date(s.openedAt).toLocaleString()} ${s.closedAt ? "| Closed: " + new Date(s.closedAt).toLocaleString() : ""}</h2>
      <div class="grid">
        <div class="card"><div class="label">Opening Cash</div><div class="value">${formatCurrency(s.openingCash)}</div></div>
        <div class="card"><div class="label">Expected Cash</div><div class="value">${formatCurrency((s.expectedCash ?? 0))}</div></div>
        <div class="card"><div class="label">Closing Cash</div><div class="value">${formatCurrency((s.closingCash ?? 0))}</div></div>
        <div class="card"><div class="label">Variance</div><div class="value ${(s.variance ?? 0) >= 0 ? "pos" : "neg"}">${(s.variance ?? 0) >= 0 ? "+" : ""}${formatCurrency((s.variance ?? 0))}</div></div>
      </div>
      ${s.events.length > 0 ? `<h3>Cash Events (${s.events.length})</h3><table><tr><th>Time</th><th>Type</th><th>Reason</th><th class="right">Amount</th></tr>${
        s.events.map((e) => `<tr><td>${new Date(e.createdAt).toLocaleTimeString()}</td><td>${e.type.replace("_", " ")}</td><td>${e.reason || ""}</td><td class="right ${e.amount >= 0 ? "pos" : "neg"}">${e.amount >= 0 ? "+" : ""}${formatCurrency(e.amount)}</td></tr>`).join("")
      }</table>` : ""}
      ${s.sales && s.sales.length > 0 ? `<h3>Sales (${s.sales.length}) — Total: ${formatCurrency(totalSales)}</h3><table><tr><th>Time</th><th>Method</th><th class="right">Total</th></tr>${
        s.sales.map((sal) => `<tr><td>${new Date(sal.createdAt).toLocaleTimeString()}</td><td>${sal.paymentMethod.replace("_", " ")}</td><td class="right">${formatCurrency(sal.total)}</td></tr>`).join("")
      }</table>` : ""}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px">
        ${openDenoms.length > 0 ? `<div><h3>Opening Count</h3><div class="denom-grid">${openDenoms.map((d) => `<div class="denom-item"><span>MVR ${d.denom.toFixed(d.denom % 1 === 0 ? 0 : 2)}</span><span>x${d.count}</span></div>`).join("")}</div></div>` : ""}
        ${closeDenoms.length > 0 ? `<div><h3>Closing Count</h3><div class="denom-grid">${closeDenoms.map((d) => `<div class="denom-item"><span>MVR ${d.denom.toFixed(d.denom % 1 === 0 ? 0 : 2)}</span><span>x${d.count}</span></div>`).join("")}</div></div>` : ""}
      </div>
      ${s.notes ? `<p style="margin-top:12px;font-size:11px;color:#64748B">Notes: ${s.notes}</p>` : ""}
      <p style="margin-top:20px;text-align:center;font-size:10px;color:#94A3B8;border-top:1px solid #E2E8F0;padding-top:12px">Generated on ${new Date().toLocaleString()}</p>
      <script>window.print();window.onafterprint=()=>window.parent.document.body.removeChild(window.frameElement);<\/script>
    </body></html>`;
    const iframe = printFrameRef.current;
    if (iframe) { const doc = iframe.contentDocument || iframe.contentWindow!.document; doc.open(); doc.write(html); doc.close(); }
  };

  if (loading && !status) return <LoadingText label="Loading register..." />;

  const session = status?.session;

  return (
    <div className="space-y-6">
      <iframe ref={printFrameRef} style={{ position: "absolute", width: 0, height: 0, border: "none" }} title="print-frame" />
      <div className="page-header">
        <h2 className="page-title">Register</h2>
        <div className="flex gap-3">
          {status?.isOpen ? (
            <>
              <Button variant="secondary" onClick={() => setOpenModal("event")}>
                Cash Event
              </Button>
              <Button variant="danger" onClick={openClose}>
                Close Register
              </Button>
            </>
          ) : (
            <Button variant="success" onClick={openOpen}>
              Open Register
            </Button>
          )}
        </div>
      </div>

      {/* Current Session */}
      {session && status?.isOpen && (
        <Card>
          <CardHeader>
            <CardTitle>Current Session</CardTitle>
          </CardHeader>
          <CardBody>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <StatCard label="Opened At" value={new Date(session.openedAt).toLocaleString()} valueClassName="text-base font-semibold" />
              <StatCard label="Opening Cash" value={formatCurrency(session.openingCash)} valueClassName="text-lg font-semibold" />
              <StatCard variant="primary" label="Current Cash" value={formatCurrency(session.currentCash)} valueClassName="text-lg font-semibold text-sales dark:text-sales" />
              <StatCard label="Duration" value={`${Math.floor((Date.now() - new Date(session.openedAt).getTime()) / 3600000)}h ${Math.floor(((Date.now() - new Date(session.openedAt).getTime()) % 3600000) / 60000)}m`} valueClassName="text-base font-semibold" />
            </div>

            {session.openingDenominations && (
              <details className="mt-4">
                <summary className="text-sm text-slate-500 dark:text-slate-400 cursor-pointer hover:text-slate-700 dark:hover:text-slate-200">Opening Denomination Breakdown</summary>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2">
                  {Object.entries(JSON.parse(session.openingDenominations)).map(([denom, count]) => (
                    <div key={denom} className="bg-slate-50 dark:bg-slate-700/40 rounded-lg px-3 py-2 text-sm flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">{formatCurrency(parseFloat(denom))}</span>
                      <span className="font-semibold dark:text-slate-200">{count as number}x</span>
                    </div>
                  ))}
                </div>
              </details>
            )}

            {/* Event Summary */}
            {session.events.length > 0 && (
              <div className="mt-6">
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-300 mb-3">Recent Events</p>
                <div className="space-y-2">
                  {session.events.slice(0, 10).map((e) => (
                    <div key={e.id} className="flex items-center justify-between bg-slate-50 dark:bg-slate-700/40 rounded-xl px-4 py-2 text-sm">
                      <div className="flex items-center gap-3">
                        <span>
                          {e.type === "cash_sale" ? <Banknote className="w-4 h-4 inline" /> : e.type === "pickup" ? <CreditCard className="w-4 h-4 inline" /> : e.type === "drop" ? <Landmark className="w-4 h-4 inline" /> : e.type === "petty_cash" || e.type === "expense" ? <NotebookPen className="w-4 h-4 inline" /> : <LockOpen className="w-4 h-4 inline" />}
                        </span>
                        <div>
                          <span className="font-medium dark:text-slate-200 capitalize">{e.type.replace("_", " ")}</span>
                          {e.reason && <span className="text-slate-400 dark:text-slate-500 ml-2">— {e.reason}</span>}
                        </div>
                      </div>
                      <span className={`font-semibold ${e.type === "cash_sale" || e.type === "pickup" ? "text-success" : "text-alert"}`}>
                        {e.type === "cash_sale" || e.type === "pickup" ? "+" : "-"}{formatCurrency(e.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {!status?.isOpen && (
        <Card>
          <EmptyState
            icon={<Banknote className="w-8 h-8" />}
            title="Register is Closed"
            description="Open the register to start tracking cash"
            action={
              <Button variant="success" size="lg" onClick={openOpen} className="inline-flex items-center gap-2">
                Open Register
              </Button>
            }
          />
        </Card>
      )}

      {/* History */}
      {history.length > 0 && (
        <TableContainer>
          <CardHeader>
            <CardTitle>Session History</CardTitle>
          </CardHeader>
          <TableScroll>
            <Table>
              <THead>
                <Tr>
                  <Th>Opened</Th>
                  <Th>Closed</Th>
                  <Th className="text-right">Opening</Th>
                  <Th className="text-right">Expected</Th>
                  <Th className="text-right">Closing</Th>
                  <Th className="text-right">Variance</Th>
                </Tr>
              </THead>
              <TBody>
                {history.map((s) => (
                  <Tr key={s.id} className="cursor-pointer" onClick={() => fetchSession(s.id)}>
                    <Td>{new Date(s.openedAt).toLocaleString()}</Td>
                    <Td className="text-slate-400 dark:text-slate-500">
                      {s.closedAt ? new Date(s.closedAt).toLocaleString() : "—"}
                    </Td>
                    <Td className="text-right">{formatCurrency(s.openingCash)}</Td>
                    <Td className="text-right text-slate-500 dark:text-slate-400">
                      {s.expectedCash !== null ? `${formatCurrency(s.expectedCash)}` : "—"}
                    </Td>
                    <Td className="text-right font-medium">
                      {s.closingCash !== null ? `${formatCurrency(s.closingCash)}` : "—"}
                    </Td>
                    <Td className="text-right">
                      {s.variance !== null ? (
                        <span className={`font-semibold ${s.variance >= 0 ? "text-success" : "text-alert"}`}>
                          {s.variance >= 0 ? "+" : ""}{formatCurrency(s.variance)}
                        </span>
                      ) : "—"}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          </TableScroll>
        </TableContainer>
      )}

      {/* Session Detail Modal */}
      {detailSession && (
        <Modal
          open
          onClose={() => setDetailSession(null)}
          title="Session Detail"
          size="lg"
          footer={
            <>
              <Button variant="primary" onClick={printReport}><Printer className="w-4 h-4 inline-block" /> Print Report</Button>
              <Button variant="secondary" onClick={() => setDetailSession(null)}>Close</Button>
            </>
          }
        >
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
              <StatCard label="Opened" value={new Date(detailSession.openedAt).toLocaleString()} className="p-3 rounded-xl" valueClassName="text-sm font-semibold" />
              <StatCard label="Closed" value={detailSession.closedAt ? new Date(detailSession.closedAt).toLocaleString() : "—"} className="p-3 rounded-xl" valueClassName="text-sm font-semibold" />
              <StatCard variant="success" label="Opening" value={formatCurrency(detailSession.openingCash)} className="p-3 rounded-xl" valueClassName="text-sm font-semibold text-green-600 dark:text-green-400" />
              <StatCard variant="primary" label="Expected" value={formatCurrency((detailSession.expectedCash ?? 0))} className="p-3 rounded-xl" valueClassName="text-sm font-semibold text-sales dark:text-sales" />
            </div>

            {detailSession.variance !== null && (
              <div className={`rounded-xl p-4 mb-6 ${detailSession.variance >= 0 ? "bg-green-50 dark:bg-green-950/40" : "bg-rose-50 dark:bg-rose-950/40"}`}>
                <div className="flex justify-between items-center">
                  <span className="text-sm font-semibold dark:text-slate-200">Variance</span>
                  <span className={`font-bold text-lg ${detailSession.variance >= 0 ? "text-success" : "text-alert"}`}>
                    {detailSession.variance >= 0 ? "+" : ""}{formatCurrency(detailSession.variance)}
                  </span>
                </div>
                {detailSession.notes && <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Note: {detailSession.notes}</p>}
              </div>
            )}

            {detailSession.openingDenominations && (
              <details className="mb-4">
                <summary className="text-sm font-semibold text-slate-600 dark:text-slate-300 cursor-pointer hover:text-slate-800 dark:hover:text-slate-100">Opening Denomination Breakdown</summary>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2">
                  {Object.entries(JSON.parse(detailSession.openingDenominations)).map(([denom, count]) => (
                    <div key={denom} className="bg-slate-50 dark:bg-slate-700/40 rounded-lg px-3 py-2 text-sm flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">{formatCurrency(parseFloat(denom))}</span>
                      <span className="font-semibold dark:text-slate-200">{(count as number).toFixed(0)}x</span>
                    </div>
                  ))}
                </div>
              </details>
            )}

            {detailSession.closingDenominations && (
              <details className="mb-4">
                <summary className="text-sm font-semibold text-slate-600 dark:text-slate-300 cursor-pointer hover:text-slate-800 dark:hover:text-slate-100">Closing Denomination Breakdown</summary>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2">
                  {Object.entries(JSON.parse(detailSession.closingDenominations)).map(([denom, count]) => (
                    <div key={denom} className="bg-slate-50 dark:bg-slate-700/40 rounded-lg px-3 py-2 text-sm flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">{formatCurrency(parseFloat(denom))}</span>
                      <span className="font-semibold dark:text-slate-200">{(count as number).toFixed(0)}x</span>
                    </div>
                  ))}
                </div>
              </details>
            )}

            {/* Events */}
            {detailSession.events && detailSession.events.length > 0 && (
              <div className="mb-4">
                <h4 className="text-sm font-semibold text-slate-600 dark:text-slate-300 mb-2">All Events ({detailSession.events.length})</h4>
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {detailSession.events.map((e) => (
                    <div key={e.id} className="flex items-center justify-between bg-slate-50 dark:bg-slate-700/40 rounded-lg px-3 py-2 text-sm">
                      <div className="flex items-center gap-2">
                        <span>
                          {e.type === "cash_sale" ? <Banknote className="w-4 h-4 inline" /> : e.type === "pickup" ? <CreditCard className="w-4 h-4 inline" /> : e.type === "drop" ? <Landmark className="w-4 h-4 inline" /> : e.type === "petty_cash" || e.type === "expense" ? <NotebookPen className="w-4 h-4 inline" /> : <LockOpen className="w-4 h-4 inline" />}
                        </span>
                        <span className="font-medium dark:text-slate-200 capitalize">{e.type.replace("_", " ")}</span>
                        {e.reason && <span className="text-slate-400 dark:text-slate-500">— {e.reason}</span>}
                        <span className="text-xs text-slate-400 dark:text-slate-500">{new Date(e.createdAt).toLocaleTimeString()}</span>
                      </div>
                      <span className={`font-semibold text-xs ${e.amount >= 0 ? "text-success" : "text-alert"}`}>
                        {e.amount >= 0 ? "+" : ""}{formatCurrency(e.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Linked Sales */}
            {detailSession.sales && detailSession.sales.length > 0 && (
              <div>
                <h4 className="text-sm font-semibold text-slate-600 dark:text-slate-300 mb-2">Linked Sales ({detailSession.sales.length})</h4>
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {detailSession.sales.map((s) => (
                    <div key={s.id} className="flex items-center justify-between bg-slate-50 dark:bg-slate-700/40 rounded-lg px-3 py-2 text-sm">
                      <div className="flex items-center gap-2">
                        <span><ReceiptText className="w-4 h-4 inline-block" /></span>
                        <span className="font-mono text-xs dark:text-slate-200">#{s.id.slice(0, 8).toUpperCase()}</span>
                        <span className="text-slate-400 dark:text-slate-500 capitalize text-xs">{s.paymentMethod.replace("_", " ")}</span>
                        <span className="text-xs text-slate-400 dark:text-slate-500">{new Date(s.createdAt).toLocaleString()}</span>
                      </div>
                      <span className="font-semibold dark:text-slate-200">{formatCurrency(s.total)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {detailLoading && <p className="text-sm text-slate-400 dark:text-slate-500 text-center py-4">Loading...</p>}
        </Modal>
      )}

      {/* Open Modal */}
      <Modal
        open={openModal === "open"}
        onClose={() => setOpenModal(null)}
        title="Open Register"
        description="Count the cash in the drawer and enter the quantities for each denomination."
        size="md"
        footer={
          <>
            <Button variant="secondary" className="flex-1" onClick={() => setOpenModal(null)}>Cancel</Button>
            <Button variant="success" className="flex-1" onClick={handleOpen} loading={actionLoading}>Open Register</Button>
          </>
        }
      >
        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {denominations.map((d) => (
            <div key={d} className="flex items-center gap-3">
              <label className="text-sm font-medium text-slate-600 dark:text-slate-300 w-24 shrink-0">MVR {d.toFixed(d % 1 === 0 ? 0 : 2)}</label>
              <Input
                type="number" min={0}
                value={openingCounts[d.toString()] ?? 0}
                onChange={(e) => setOpeningCounts((prev) => ({ ...prev, [d.toString()]: Math.max(0, Number(e.target.value)) }))}
                className="flex-1 px-3 py-2"
              />
              <span className="text-xs text-slate-400 dark:text-slate-500 w-20 text-right">
                = {formatCurrency((d * (openingCounts[d.toString()] ?? 0)))}
              </span>
            </div>
          ))}
        </div>
        <div className="bg-success-light dark:bg-green-950/30 rounded-xl p-3 mt-4 flex justify-between items-center">
          <span className="text-sm font-semibold text-green-700 dark:text-green-400">Total Opening Cash</span>
          <span className="text-lg font-bold text-green-700 dark:text-green-400">{formatCurrency(calcTotal(openingCounts))}</span>
        </div>
      </Modal>

      {/* Close Modal */}
      <Modal
        open={openModal === "close"}
        onClose={() => setOpenModal(null)}
        title="Close Register"
        description="Count the cash in the drawer and enter the quantities. Use the opening counts as reference."
        size="lg"
        footer={
          <>
            <Button variant="secondary" className="flex-1" onClick={() => setOpenModal(null)}>Cancel</Button>
            <Button variant="danger" className="flex-1" onClick={handleClose} loading={actionLoading}>Close & Count</Button>
          </>
        }
      >
        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {denominations.map((d) => {
            const openCount = session?.openingDenominations
              ? JSON.parse(session.openingDenominations)[d.toString()] ?? 0
              : 0;
            return (
              <div key={d} className="flex items-center gap-2">
                <label className="text-sm font-medium text-slate-600 dark:text-slate-300 w-24 shrink-0">MVR {d.toFixed(d % 1 === 0 ? 0 : 2)}</label>
                <span className="text-xs text-slate-400 dark:text-slate-500 w-16 text-center">Open: {openCount}x</span>
                <Input
                  type="number" min={0}
                  value={closingCounts[d.toString()] ?? 0}
                  onChange={(e) => setClosingCounts((prev) => ({ ...prev, [d.toString()]: Math.max(0, Number(e.target.value)) }))}
                  className="flex-1 px-3 py-2"
                />
                <span className="text-xs text-slate-400 dark:text-slate-500 w-20 text-right">
                  = {formatCurrency((d * (closingCounts[d.toString()] ?? 0)))}
                </span>
              </div>
            );
          })}
        </div>
        <div className="grid grid-cols-3 gap-3 mt-4">
          <div className="bg-slate-50 dark:bg-slate-700/40 rounded-xl p-3 text-center">
            <p className="text-xs text-slate-500 dark:text-slate-400">Expected Cash</p>
            <p className="font-bold text-lg dark:text-slate-100">MVR {status?.session?.currentCash.toFixed(2) || "0.00"}</p>
          </div>
          <div className="bg-amber-50 dark:bg-amber-950/40 rounded-xl p-3 text-center">
            <p className="text-xs text-amber-600 dark:text-amber-400">Counted Cash</p>
            <p className="font-bold text-lg text-amber-700 dark:text-amber-400">{formatCurrency(calcTotal(closingCounts))}</p>
          </div>
          <div className="bg-sales-light dark:bg-sales/20 rounded-xl p-3 text-center">
            <p className="text-xs text-sales dark:text-sales">Variance</p>
            <p className={`font-bold text-lg ${calcTotal(closingCounts) - (status?.session?.currentCash || 0) >= 0 ? "text-success" : "text-alert"}`}>
              {(calcTotal(closingCounts) - (status?.session?.currentCash || 0)) >= 0 ? "+" : ""}
              {formatCurrency((calcTotal(closingCounts) - (status?.session?.currentCash || 0)))}
            </p>
          </div>
        </div>
        <div className="mt-4">
          <Label>Notes (optional)</Label>
          <Input type="text" value={closeNotes} onChange={(e) => setCloseNotes(e.target.value)} placeholder="e.g. Discrepancy due to..." />
        </div>
      </Modal>

      {/* Cash Event Modal */}
      <Modal
        open={openModal === "event"}
        onClose={() => setOpenModal(null)}
        title="Cash Event"
        size="sm"
        footer={
          <>
            <Button variant="secondary" className="flex-1" onClick={() => setOpenModal(null)}>Cancel</Button>
            <Button variant="primary" className="flex-1" onClick={handleEvent} disabled={eventAmount <= 0} loading={actionLoading}>Record</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <Label>Type</Label>
            <Select value={eventType} onChange={(e) => setEventType(e.target.value)}>
              <option value="drop">Cash Drop (Remove Cash)</option>
              <option value="pickup">Cash Pickup (Add Cash)</option>
              <option value="expense">Expense (Petty Cash)</option>
              <option value="no_sale">No Sale (Drawer Open)</option>
            </Select>
          </div>
          <div>
            <Label>Amount</Label>
            <Input type="number" value={eventAmount || ""} onChange={(e) => setEventAmount(Number(e.target.value))} className="text-lg font-bold" />
          </div>
          <div>
            <Label>Reason (optional)</Label>
            <Input type="text" value={eventReason} onChange={(e) => setEventReason(e.target.value)} placeholder="e.g. Bank deposit" />
          </div>
        </div>
      </Modal>
    </div>
  );
}
