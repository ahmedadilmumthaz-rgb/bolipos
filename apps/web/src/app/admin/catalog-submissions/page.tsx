"use client";

import { useCallback, useEffect, useState } from "react";
import { Inbox, RefreshCw } from "lucide-react";
import { api, assetUrl } from "@/lib/api";
import { useToast } from "@/components/Toast";
import {
  Badge, Button, Card, CardBody, EmptyState, Input, Label, Modal, Select, Textarea,
  FilterChip, TableContainer, TableScroll, Table, THead, TBody, Tr, Th, Td,
} from "@/components/ui";

const PRODUCT_TYPES = [
  { key: "standard", label: "Standard" },
  { key: "variant", label: "Variant" },
  { key: "serialized", label: "Serialized" },
  { key: "kit", label: "Kit/Assembly" },
  { key: "service", label: "Service" },
  { key: "raw_material", label: "Raw Material" },
  { key: "digital", label: "Digital/Voucher" },
];

const STANDARD_UNITS = ["pcs", "g", "kg", "ml", "l", "oz", "lb", "cup", "tbsp", "tsp", "box", "pack", "bottle", "can", "glass", "plate", "dozen", "carton", "bag"];

interface Submission {
  id: string;
  barcode: string;
  name: string;
  brand: string | null;
  category: string | null;
  unit: string | null;
  type: string | null;
  imageUrl: string | null;
  description: string | null;
  tags: string | null;
  status: string;
  masterProductId: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

interface ReviewForm {
  barcode: string; name: string; brand: string; category: string; unit: string;
  type: string; imageUrl: string; description: string; tags: string;
}

const EMPTY_REVIEW: ReviewForm = {
  barcode: "", name: "", brand: "", category: "", unit: "", type: "standard",
  imageUrl: "", description: "", tags: "",
};

function notifyBadge() {
  try { window.dispatchEvent(new CustomEvent("catalog-submissions:updated")); } catch {}
}

export default function CatalogSubmissionsPage() {
  const { toast } = useToast();
  const [status, setStatus] = useState("pending");
  const [items, setItems] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewing, setReviewing] = useState<Submission | null>(null);
  const [form, setForm] = useState<ReviewForm>(EMPTY_REVIEW);
  const [saving, setSaving] = useState(false);
  const [rejectingId, setRejectingId] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    api.get<{ data: Submission[]; total: number }>(`/platform/master-products/submissions?${params}`)
      .then((r) => setItems(r.data || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [status]);

  useEffect(() => { load(); }, [load]);

  const openReview = (s: Submission) => {
    setReviewing(s);
    setForm({
      barcode: s.barcode || "", name: s.name || "", brand: s.brand || "", category: s.category || "",
      unit: s.unit || "", type: s.type || "standard", imageUrl: s.imageUrl || "",
      description: s.description || "", tags: s.tags || "",
    });
  };

  const approve = async () => {
    if (!reviewing) return;
    if (!form.barcode.trim() || !form.name.trim()) { toast("Barcode and name are required", "error"); return; }
    setSaving(true);
    try {
      await api.post(`/platform/master-products/submissions/${reviewing.id}/approve`, {
        barcode: form.barcode.trim(),
        name: form.name.trim(),
        brand: form.brand.trim() || null,
        category: form.category.trim() || null,
        unit: form.unit.trim() || null,
        type: form.type || "standard",
        imageUrl: form.imageUrl.trim() || null,
        description: form.description.trim() || null,
        tags: form.tags.trim() || null,
      });
      toast("Added to the Master Catalog!", "success");
      setReviewing(null);
      load();
      notifyBadge();
    } catch (err: any) {
      toast(err?.message || "Failed to add to Master Catalog", "error");
    }
    setSaving(false);
  };

  const reject = async (s: Submission) => {
    if (!confirm(`Dismiss "${s.name}"? It will not be added to the Master Catalog.`)) return;
    setRejectingId(s.id);
    try {
      await api.post(`/platform/master-products/submissions/${s.id}/reject`, {});
      toast("Submission dismissed", "success");
      load();
      notifyBadge();
    } catch (err: any) {
      toast(err?.message || "Failed to dismiss submission", "error");
    }
    setRejectingId(null);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold dark:text-slate-100 flex items-center gap-2"><Inbox className="w-6 h-6 text-sales" /> Catalog Requests</h1>
          <p className="text-sm text-slate-500 mt-1 dark:text-slate-400">
            Products added by tenants that aren&apos;t in the Master Catalog yet. Review the details and image, then add them to the shared catalog for all tenants to find by barcode.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={load} disabled={loading}>
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { key: "pending", label: "Pending" },
          { key: "approved", label: "Approved" },
          { key: "rejected", label: "Dismissed" },
          { key: "", label: "All" },
        ].map((f) => (
          <FilterChip key={f.key || "all"} active={status === f.key} onClick={() => setStatus(f.key)}>
            {f.label}
          </FilterChip>
        ))}
      </div>

      <TableContainer>
        <TableScroll>
          <Table>
            <THead>
              <Tr>
                <Th>Product</Th>
                <Th>Barcode</Th>
                <Th>Brand</Th>
                <Th>Category</Th>
                <Th>Unit</Th>
                <Th>Type</Th>
                <Th>Submitted</Th>
                <Th>Status</Th>
                <Th>Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {items.map((s) => (
                <Tr key={s.id}>
                  <Td>
                    <div className="flex items-center gap-3">
                      {s.imageUrl
                        ? <img src={assetUrl(s.imageUrl)} alt="" className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700" />
                        : <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-xs text-slate-400">—</div>}
                      <div className="min-w-0">
                        <p className="font-medium truncate dark:text-slate-100">{s.name}</p>
                        {s.tags && <p className="text-[11px] text-slate-400 truncate">{s.tags}</p>}
                      </div>
                    </div>
                  </Td>
                  <Td className="font-mono text-xs">{s.barcode}</Td>
                  <Td className="text-slate-500 dark:text-slate-400">{s.brand || "—"}</Td>
                  <Td className="text-slate-500 dark:text-slate-400">{s.category || "—"}</Td>
                  <Td className="text-slate-500 dark:text-slate-400">{s.unit || "—"}</Td>
                  <Td className="text-slate-500 dark:text-slate-400 capitalize">{(s.type || "standard").replace("_", " ")}</Td>
                  <Td className="text-slate-500 dark:text-slate-400 text-xs">{new Date(s.createdAt).toLocaleDateString()}</Td>
                  <Td>
                    <Badge variant={s.status === "pending" ? "warning" : s.status === "approved" ? "success" : "neutral"}>
                      {s.status === "rejected" ? "dismissed" : s.status}
                    </Badge>
                  </Td>
                  <Td>
                    {s.status === "pending" ? (
                      <div className="flex gap-2">
                        <Button size="xs" onClick={() => openReview(s)}>Review &amp; Add</Button>
                        <Button size="xs" variant="secondary" onClick={() => reject(s)} loading={rejectingId === s.id} disabled={rejectingId === s.id}>Dismiss</Button>
                      </div>
                    ) : s.status === "approved" ? (
                      <span className="text-xs text-slate-400">In Master Catalog</span>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </Td>
                </Tr>
              ))}
              {!loading && items.length === 0 && (
                <Tr>
                  <Td colSpan={9}>
                    <EmptyState icon={<Inbox className="w-8 h-8" />} title={status === "pending" ? "No pending catalog requests" : "No requests found"} className="py-10" />
                  </Td>
                </Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      <Modal
        open={!!reviewing}
        onClose={() => { if (!saving) setReviewing(null); }}
        title="Add to Master Catalog"
        description="Review and edit the product details before adding. Prices, tax and stock are never part of the master catalog."
        size="lg"
        footer={
          <div className="flex gap-2 w-full">
            <Button className="flex-1" onClick={approve} loading={saving} disabled={saving}>{saving ? "Adding..." : "Add to Master Catalog"}</Button>
            <Button variant="secondary" onClick={() => setReviewing(null)} disabled={saving}>Cancel</Button>
          </div>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <Label>Barcode *</Label>
            <Input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} />
          </div>
          <div>
            <Label>Name *</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <Label>Brand</Label>
            <Input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} />
          </div>
          <div>
            <Label>Category</Label>
            <Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
          </div>
          <div>
            <Label>Unit</Label>
            <Input list="submission-unit-options" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
            <datalist id="submission-unit-options">
              {STANDARD_UNITS.map((u) => <option key={u} value={u} />)}
            </datalist>
          </div>
          <div>
            <Label>Type</Label>
            <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              {PRODUCT_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </Select>
          </div>
          <div className="md:col-span-2">
            <Label>Image URL</Label>
            <Input value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} placeholder="https://… or /uploads/…" />
            {form.imageUrl && <img src={assetUrl(form.imageUrl)} alt="" className="mt-2 h-24 rounded-xl border border-slate-200 dark:border-slate-700 object-contain bg-slate-50" />}
          </div>
          <div className="md:col-span-2">
            <Label>Tags (comma separated)</Label>
            <Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
          </div>
          <div className="md:col-span-2">
            <Label>Description</Label>
            <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} />
          </div>
        </div>
        <p className="text-xs text-slate-400 mt-4">
          The submitting tenant&apos;s identity and their private pricing/stock are not stored or shown here. You can replace the image with a cleaner, uniform product image before adding.
        </p>
      </Modal>
    </div>
  );
}
