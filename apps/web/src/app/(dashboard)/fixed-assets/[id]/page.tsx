"use client";

import { useEffect, useState } from "react";
import { FileText, ReceiptText, Shuffle, TrendingDown, Wrench } from "lucide-react";

import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import { Button, Card, CardBody, Badge, statusVariant, Input, Select, Label, EmptyState, Modal, Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td } from "@/components/ui";

interface AssetDetail {
  id: string; assetCode: string; assetTag?: string; name: string; description?: string;
  category?: { id: string; name: string; code: string } | null;
  purchaseDate: string; supplierName?: string; invoiceRef?: string;
  location?: string; department?: string;
  cost: number; salvageValue: number; usefulLifeYears: number; depreciationMethod: string;
  accountingAccumulatedDepreciation: number; accountingNetBookValue: number;
  miraAssetClass?: string; capitalAllowanceRate?: number;
  taxWrittenDownValue?: number; taxCapitalAllowanceClaimed: number;
  status: string; lowValueTreatment: boolean; lowValueImmediateDeduction: boolean;
  disposalDate?: string; disposalReason?: string; disposalValue?: number; disposalGainLoss?: number;
  documents: { id: string; fileName: string; fileUrl: string; documentType: string }[];
  allowances: { id: string; taxYear: number; openingValue: number; allowanceRate: number; allowanceAmount: number; closingValue: number }[];
  depreciationHistory: { id: string; periodDate: string; amount: number }[];
  transfers: { id: string; fromLocation?: string; toLocation: string; transferDate: string; notes?: string }[];
  maintenances: { id: string; serviceDate: string; vendor?: string; description: string; cost: number }[];
}

export default function AssetDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const {toast} = useToast();
  const [asset, setAsset] = useState<AssetDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("details");
  const [showDispose, setShowDispose] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [showMaintenance, setShowMaintenance] = useState(false);
  const [allowanceYear, setAllowanceYear] = useState(new Date().getFullYear());

  useEffect(() => {
    api.get<AssetDetail>(`/fixed-assets/${id}`).then(setAsset).catch(() => router.push("/fixed-assets")).finally(() => setLoading(false));
  }, [id]);

  if (loading) return <p className="text-slate-500 dark:text-slate-400">Loading...</p>;
  if (!asset) return null;

  const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/fixed-assets" className="text-sm text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300">&larr; Fixed Assets</Link>
        <span className="text-slate-300 dark:text-slate-600">/</span>
        <h1 className="page-title">{asset.name}</h1>
        <Badge variant={statusVariant(asset.status)}>{asset.status.replace("_", " ")}</Badge>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-700 overflow-x-auto">
        {["details", "depreciation", "allowance", "documents", "transfers", "maintenance"].map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px ${tab === t ? "border-sales text-sales dark:border-sales dark:text-sales" : "border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"}`}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {/* Details Tab */}
      {tab === "details" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardBody>
              <h3 className="font-semibold mb-4 dark:text-slate-100">Asset Information</h3>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div><span className="text-slate-400 dark:text-slate-500">Code</span><p className="font-medium dark:text-slate-200">{asset.assetCode}</p></div>
                <div><span className="text-slate-400 dark:text-slate-500">Tag</span><p className="font-medium dark:text-slate-200">{asset.assetTag || "—"}</p></div>
                <div><span className="text-slate-400 dark:text-slate-500">Category</span><p className="font-medium dark:text-slate-200">{asset.category?.name || "—"}</p></div>
                <div><span className="text-slate-400 dark:text-slate-500">Purchase Date</span><p className="font-medium dark:text-slate-200">{asset.purchaseDate ? new Date(asset.purchaseDate).toLocaleDateString() : "—"}</p></div>
                <div><span className="text-slate-400 dark:text-slate-500">Supplier</span><p className="font-medium dark:text-slate-200">{asset.supplierName || "—"}</p></div>
                <div><span className="text-slate-400 dark:text-slate-500">Invoice Ref</span><p className="font-medium dark:text-slate-200">{asset.invoiceRef || "—"}</p></div>
                <div><span className="text-slate-400 dark:text-slate-500">Location</span><p className="font-medium dark:text-slate-200">{asset.location || "—"}</p></div>
                <div><span className="text-slate-400 dark:text-slate-500">Department</span><p className="font-medium dark:text-slate-200">{asset.department || "—"}</p></div>
                <div><span className="text-slate-400 dark:text-slate-500">Useful Life</span><p className="font-medium dark:text-slate-200">{asset.usefulLifeYears} years</p></div>
                <div><span className="text-slate-400 dark:text-slate-500">Depreciation Method</span><p className="font-medium dark:text-slate-200 capitalize">{asset.depreciationMethod.replace("-", " ")}</p></div>
              </div>
              {asset.description && <p className="mt-4 text-sm text-slate-500 dark:text-slate-400 border-t dark:border-slate-700 pt-4">{asset.description}</p>}
              {asset.lowValueImmediateDeduction && <p className="mt-2 text-xs text-amber-600 dark:text-amber-400 font-medium">Immediate deduction applied (low-value asset)</p>}
            </CardBody>
          </Card>

          <div className="space-y-4">
            <Card>
              <CardBody>
                <h3 className="font-semibold mb-4 dark:text-slate-100">Accounting</h3>
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Cost</span><span className="font-medium dark:text-slate-200">MVR {asset.cost.toFixed(2)}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Salvage Value</span><span className="font-medium dark:text-slate-200">MVR {asset.salvageValue.toFixed(2)}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Accumulated Depreciation</span><span className="font-medium text-red-600 dark:text-red-400">-MVR {asset.accountingAccumulatedDepreciation.toFixed(2)}</span></div>
                  <div className="flex justify-between border-t dark:border-slate-700 pt-3"><span className="font-semibold dark:text-slate-200">Net Book Value</span><span className="font-bold text-lg dark:text-slate-100">MVR {asset.accountingNetBookValue.toFixed(2)}</span></div>
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardBody>
                <h3 className="font-semibold mb-4 dark:text-slate-100">MIRA Tax</h3>
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Asset Class</span><span className="font-medium dark:text-slate-200">{asset.miraAssetClass?.replace("_", " ") || "—"}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Allowance Rate</span><span className="font-medium dark:text-slate-200">{asset.capitalAllowanceRate ? `${asset.capitalAllowanceRate}%` : "—"}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Tax Written Down Value</span><span className="font-medium dark:text-slate-200">MVR {(asset.taxWrittenDownValue ?? 0).toFixed(2)}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Capital Allowance Claimed</span><span className="font-medium dark:text-slate-200">MVR {asset.taxCapitalAllowanceClaimed.toFixed(2)}</span></div>
                </div>
              </CardBody>
            </Card>

            {asset.status === "disposed" && (
              <Card className="bg-red-50 dark:bg-red-950/40 border-red-100 dark:border-red-900">
                <CardBody>
                  <h3 className="font-semibold mb-4 text-red-700 dark:text-red-400">Disposal</h3>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Date</span><span className="font-medium dark:text-slate-200">{asset.disposalDate ? new Date(asset.disposalDate).toLocaleDateString() : "—"}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Reason</span><span className="font-medium dark:text-slate-200 capitalize">{asset.disposalReason?.replace("_", " ") || "—"}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500 dark:text-slate-400">Proceeds</span><span className="font-medium dark:text-slate-200">MVR {(asset.disposalValue ?? 0).toFixed(2)}</span></div>
                    <div className="flex justify-between border-t dark:border-red-900/50 pt-2">
                      <span className="font-semibold dark:text-slate-200">Gain/Loss</span>
                      <span className={`font-bold dark:text-slate-200 ${(asset.disposalGainLoss ?? 0) >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
                        {(asset.disposalGainLoss ?? 0) >= 0 ? "+" : ""}MVR {(asset.disposalGainLoss ?? 0).toFixed(2)}
                      </span>
                    </div>
                  </div>
                </CardBody>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* Depreciation Tab */}
      {tab === "depreciation" && (
        <Card>
          <CardBody>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold dark:text-slate-100">Depreciation History</h3>
              <div className="flex gap-2">
                <Button onClick={async () => {
                  try { await api.post(`/fixed-assets/${asset.id}/depreciate`, {}); toast("Depreciation recorded!", "success"); const updated = await api.get<AssetDetail>(`/fixed-assets/${id}`); setAsset(updated); } catch { toast("Failed", "error"); }
                }}>Run Depreciation</Button>
                {asset.status === "active" && <Button variant="danger" onClick={() => setShowDispose(true)}>Dispose</Button>}
              </div>
            </div>
            {asset.depreciationHistory.length > 0 ? (
              <TableContainer>
                <TableScroll>
                  <Table>
                    <THead><Tr><Th>Period</Th><Th className="text-right">Amount</Th></Tr></THead>
                    <TBody>
                      {asset.depreciationHistory.map((d) => (
                        <Tr key={d.id}><Td>{new Date(d.periodDate).toLocaleDateString()}</Td><Td className="text-right font-medium">MVR {d.amount.toFixed(2)}</Td></Tr>
                      ))}
                    </TBody>
                  </Table>
                </TableScroll>
              </TableContainer>
            ) : <EmptyState icon={<TrendingDown className="w-8 h-8" />} title="No depreciation recorded yet." />}
          </CardBody>
        </Card>
      )}

      {/* Capital Allowance Tab */}
      {tab === "allowance" && (
        <Card>
          <CardBody>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold dark:text-slate-100">Capital Allowance Schedule</h3>
              <div className="flex items-center gap-2">
                <Input type="number" value={allowanceYear} onChange={(e) => setAllowanceYear(Number(e.target.value))} className="w-24" />
                <Button onClick={async () => {
                  try { await api.post(`/fixed-assets/${asset.id}/allowance`, { taxYear: allowanceYear }); toast("Allowance generated!", "success"); const updated = await api.get<AssetDetail>(`/fixed-assets/${id}`); setAsset(updated); } catch { toast("Failed", "error"); }
                }}>Generate</Button>
              </div>
            </div>
            {asset.allowances.length > 0 ? (
              <TableContainer>
                <TableScroll>
                  <Table>
                    <THead><Tr><Th>Tax Year</Th><Th className="text-right">Opening Value</Th><Th className="text-right">Rate</Th><Th className="text-right">Allowance</Th><Th className="text-right">Closing Value</Th></Tr></THead>
                    <TBody>
                      {asset.allowances.map((a) => (
                        <Tr key={a.id}><Td>{a.taxYear}</Td><Td className="text-right">MVR {a.openingValue.toFixed(2)}</Td><Td className="text-right">{a.allowanceRate}%</Td><Td className="text-right font-medium text-green-600 dark:text-green-400">MVR {a.allowanceAmount.toFixed(2)}</Td><Td className="text-right">MVR {a.closingValue.toFixed(2)}</Td></Tr>
                      ))}
                    </TBody>
                  </Table>
                </TableScroll>
              </TableContainer>
            ) : <EmptyState icon={<ReceiptText className="w-8 h-8" />} title="No capital allowance generated yet." />}
          </CardBody>
        </Card>
      )}

      {/* Documents Tab */}
      {tab === "documents" && (
        <Card>
          <CardBody>
            <h3 className="font-semibold mb-4 dark:text-slate-100">Documents</h3>
            {asset.documents.length > 0 ? (
              <div className="space-y-2">
                {asset.documents.map((d) => (
                  <div key={d.id} className="flex items-center justify-between bg-slate-50 dark:bg-slate-700/50 rounded-xl p-3 text-sm">
                    <div className="flex items-center gap-3">
                      <span className="text-xs bg-sales-light dark:bg-sales/25 text-sales dark:text-sales px-2 py-0.5 rounded-full font-medium">{d.documentType}</span>
                      <a href={`${API_BASE}${d.fileUrl}`} target="_blank" className="text-sales hover:text-sales dark:text-sales dark:hover:text-sales">{d.fileName}</a>
                    </div>
                    <Button variant="ghost" size="sm" className="text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300 text-xs" onClick={async () => {
                      try { await api.delete(`/fixed-assets/${asset.id}/documents/${d.id}`); toast("Deleted!", "success"); const updated = await api.get<AssetDetail>(`/fixed-assets/${id}`); setAsset(updated); } catch { toast("Failed", "error"); }
                    }}>Delete</Button>
                  </div>
                ))}
              </div>
            ) : <EmptyState icon={<FileText className="w-8 h-8" />} title="No documents uploaded." />}
          </CardBody>
        </Card>
      )}

      {/* Transfers Tab */}
      {tab === "transfers" && (
        <Card>
          <CardBody>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold dark:text-slate-100">Transfer History</h3>
              <Button onClick={() => setShowTransfer(true)}>+ Record Transfer</Button>
            </div>
            {asset.transfers.length > 0 ? (
              <div className="space-y-2">
                {asset.transfers.map((t) => (
                  <div key={t.id} className="flex items-center justify-between bg-slate-50 dark:bg-slate-700/50 rounded-xl p-3 text-sm">
                    <div>
                      <p className="font-medium dark:text-slate-200">{t.fromLocation || "—"} → {t.toLocation}</p>
                      <p className="text-xs text-slate-400 dark:text-slate-500">{new Date(t.transferDate).toLocaleDateString()}{t.notes ? ` · ${t.notes}` : ""}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : <EmptyState icon={<Shuffle className="w-8 h-8" />} title="No transfers recorded." />}
          </CardBody>
        </Card>
      )}

      {/* Maintenance Tab */}
      {tab === "maintenance" && (
        <Card>
          <CardBody>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold dark:text-slate-100">Service & Maintenance</h3>
              <Button onClick={() => setShowMaintenance(true)}>+ Add Service</Button>
            </div>
            {asset.maintenances.length > 0 ? (
              <div className="space-y-2">
                {asset.maintenances.map((m) => (
                  <div key={m.id} className="flex items-center justify-between bg-slate-50 dark:bg-slate-700/50 rounded-xl p-3 text-sm">
                    <div>
                      <p className="font-medium dark:text-slate-200">{m.description}</p>
                      <p className="text-xs text-slate-400 dark:text-slate-500">{new Date(m.serviceDate).toLocaleDateString()}{m.vendor ? ` by ${m.vendor}` : ""}</p>
                    </div>
                    <span className="font-medium dark:text-slate-200">MVR {m.cost.toFixed(2)}</span>
                  </div>
                ))}
              </div>
            ) : <EmptyState icon={<Wrench className="w-8 h-8" />} title="No maintenance records." />}
          </CardBody>
        </Card>
      )}

      {/* Dispose Modal */}
      {showDispose && (
        <DisposeModal asset={asset} onClose={() => setShowDispose(false)} onDone={(updated) => { setAsset(updated); setShowDispose(false); }} />
      )}

      {/* Transfer Modal */}
      {showTransfer && (
        <TransferModal assetId={asset.id} onClose={() => setShowTransfer(false)} onDone={() => { api.get<AssetDetail>(`/fixed-assets/${id}`).then(setAsset); setShowTransfer(false); }} />
      )}

      {/* Maintenance Modal */}
      {showMaintenance && (
        <MaintenanceModal assetId={asset.id} onClose={() => setShowMaintenance(false)} onDone={() => { api.get<AssetDetail>(`/fixed-assets/${id}`).then(setAsset); setShowMaintenance(false); }} />
      )}
    </div>
  );
}

// ── Sub-components ──────────────────────────────────────────

function DisposeModal({ asset, onClose, onDone }: { asset: AssetDetail; onClose: () => void; onDone: (a: AssetDetail) => void }) {
  const {toast} = useToast();
  const [form, setForm] = useState({ disposalDate: new Date().toISOString().slice(0, 10), disposalReason: "sold", disposalValue: 0, disposalReference: "", approvedBy: "" });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    if (!form.disposalDate || !form.disposalReason) return;
    setSaving(true);
    try {
      const updated = await api.post<AssetDetail>(`/fixed-assets/${asset.id}/dispose`, form);
      toast("Asset disposed!", "success");
      onDone(updated);
    } catch { toast("Failed", "error"); }
    setSaving(false);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Dispose Asset — ${asset.name}`}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="danger" onClick={handleSubmit} disabled={saving} loading={saving}>{saving ? "Processing..." : "Dispose"}</Button>
        </>
      }
    >
      <div className="space-y-3">
        <div><Label>Disposal Date</Label><Input type="date" value={form.disposalDate} onChange={(e) => setForm({ ...form, disposalDate: e.target.value })} /></div>
        <div><Label>Reason</Label>
          <Select value={form.disposalReason} onChange={(e) => setForm({ ...form, disposalReason: e.target.value })}>
            <option value="sold">Sold</option><option value="scrapped">Scrapped</option><option value="lost">Lost</option>
            <option value="destroyed">Destroyed</option><option value="donated">Donated</option><option value="transferred_out">Transferred Out</option>
          </Select>
        </div>
        <div><Label>Proceeds (MVR)</Label><Input type="number" value={form.disposalValue || ""} onChange={(e) => setForm({ ...form, disposalValue: Number(e.target.value) })} /></div>
        <div><Label>Reference</Label><Input value={form.disposalReference} onChange={(e) => setForm({ ...form, disposalReference: e.target.value })} /></div>
        <div><Label>Approved By</Label><Input value={form.approvedBy} onChange={(e) => setForm({ ...form, approvedBy: e.target.value })} /></div>
        <div className="bg-slate-50 dark:bg-slate-700/50 rounded-xl p-3 text-sm space-y-1">
          <p className="text-slate-500 dark:text-slate-400">Cost: MVR {asset.cost.toFixed(2)} | NBV: MVR {asset.accountingNetBookValue.toFixed(2)}</p>
          <p className="font-medium dark:text-slate-200">Estimated gain/loss: MVR {(form.disposalValue - asset.accountingNetBookValue).toFixed(2)}</p>
        </div>
      </div>
    </Modal>
  );
}

function TransferModal({ assetId, onClose, onDone }: { assetId: string; onClose: () => void; onDone: () => void }) {
  const {toast} = useToast();
  const [form, setForm] = useState({ toLocation: "", fromLocation: "", transferDate: new Date().toISOString().slice(0, 10), notes: "" });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    if (!form.toLocation) return;
    setSaving(true);
    try { await api.post(`/fixed-assets/${assetId}/transfers`, form); toast("Transfer recorded!", "success"); onDone(); } catch { toast("Failed", "error"); }
    setSaving(false);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Record Transfer"
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={saving || !form.toLocation} loading={saving}>{saving ? "Saving..." : "Save"}</Button>
        </>
      }
    >
      <div className="space-y-3">
        <div><Label>From Location</Label><Input value={form.fromLocation} onChange={(e) => setForm({ ...form, fromLocation: e.target.value })} /></div>
        <div><Label>To Location *</Label><Input value={form.toLocation} onChange={(e) => setForm({ ...form, toLocation: e.target.value })} /></div>
        <div><Label>Transfer Date</Label><Input type="date" value={form.transferDate} onChange={(e) => setForm({ ...form, transferDate: e.target.value })} /></div>
        <div><Label>Notes</Label><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
      </div>
    </Modal>
  );
}

function MaintenanceModal({ assetId, onClose, onDone }: { assetId: string; onClose: () => void; onDone: () => void }) {
  const {toast} = useToast();
  const [form, setForm] = useState({ serviceDate: new Date().toISOString().slice(0, 10), vendor: "", description: "", cost: 0 });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    if (!form.description) return;
    setSaving(true);
    try { await api.post(`/fixed-assets/${assetId}/maintenance`, form); toast("Maintenance recorded!", "success"); onDone(); } catch { toast("Failed", "error"); }
    setSaving(false);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Add Maintenance Record"
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={saving || !form.description} loading={saving}>{saving ? "Saving..." : "Save"}</Button>
        </>
      }
    >
      <div className="space-y-3">
        <div><Label>Service Date</Label><Input type="date" value={form.serviceDate} onChange={(e) => setForm({ ...form, serviceDate: e.target.value })} /></div>
        <div><Label>Vendor</Label><Input value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} /></div>
        <div><Label>Description *</Label><Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
        <div><Label>Cost (MVR)</Label><Input type="number" value={form.cost || ""} onChange={(e) => setForm({ ...form, cost: Number(e.target.value) })} /></div>
      </div>
    </Modal>
  );
}
