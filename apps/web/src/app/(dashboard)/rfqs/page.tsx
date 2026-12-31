"use client";

import { useEffect, useState } from "react";
import { Scale, Plus } from "lucide-react";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { api } from "@/lib/api";
import { useToast } from "@/components/Toast";
import {
  Button, Card, CardBody, Badge, Input, Label, Modal, Textarea,
  Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td, EmptyState, FilterChip,
} from "@/components/ui";

interface Supplier { id: string; name: string }
interface Product { id: string; name: string; sku?: string }
interface RfqRow {
  id: string; rfqNumber: string; title: string; status: string; round: number;
  dueDate?: string | null; sentAt?: string | null; awardedAt?: string | null;
  createdAt: string; itemCount: number;
  suppliers: { id: string; name: string; status: string }[];
}

const STATUS_MAP: Record<string, { label: string; variant: any }> = {
  draft: { label: "Draft", variant: "neutral" },
  sent: { label: "Sent", variant: "primary" },
  responded: { label: "Responded", variant: "info" },
  closed: { label: "Closed", variant: "neutral" },
  awarded: { label: "Awarded", variant: "success" },
  cancelled: { label: "Cancelled", variant: "danger" },
};

const rfqSchema = z.object({
  title: z.string().min(1, "Title is required"),
  description: z.string().optional(),
  dueDate: z.string().optional(),
  notes: z.string().optional(),
  supplierIds: z.array(z.string()).min(1, "Select at least one supplier"),
  items: z.array(z.object({
    productId: z.string().min(1, "Product is required"),
    quantity: z.coerce.number().min(1, "Min 1"),
    budgetCost: z.coerce.number().optional(),
  })).min(1, "At least one item"),
});
type RfqForm = z.infer<typeof rfqSchema>;

export default function RfqsPage() {
  const { toast } = useToast();
  const [rows, setRows] = useState<RfqRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [actingId, setActingId] = useState("");

  const { register, handleSubmit, control, reset, formState: { errors, isSubmitting } } = useForm<RfqForm>({
    resolver: zodResolver(rfqSchema),
    defaultValues: { title: "", description: "", dueDate: "", notes: "", supplierIds: [], items: [{ productId: "", quantity: 1 }] },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "items" });

  const load = async () => {
    setLoading(true);
    try {
      setRows(await api.get<RfqRow[]>("/rfqs"));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load RFQs");
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = async () => {
    setShowCreate(true);
    try {
      const [s, p] = await Promise.all([
        api.get<Supplier[]>("/suppliers"),
        api.get<Product[]>("/products/pos"),
      ]);
      setSuppliers(s);
      setProducts(Array.isArray(p) ? p : []);
    } catch { /* non-blocking */ }
  };

  const createRfq = async (form: RfqForm) => {
    try {
      const payload = {
        ...form,
        items: form.items.map((i) => ({ ...i, budgetCost: i.budgetCost ?? undefined })),
      };
      if (editingId) {
        await api.put(`/rfqs/${editingId}`, payload);
        toast("RFQ updated", "success");
      } else {
        await api.post("/rfqs", payload);
        toast("RFQ created", "success");
      }
      setShowCreate(false);
      setEditingId(null);
      reset();
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save RFQ", "error");
    }
  };

  const openEdit = async (id: string) => {
    try {
      const r = await api.get<any>(`/rfqs/${id}`);
      reset({
        title: r.title || "",
        description: r.description || "",
        dueDate: r.dueDate ? new Date(r.dueDate).toISOString().slice(0, 10) : "",
        notes: r.notes || "",
        supplierIds: (r.suppliers || []).map((s: any) => s.supplierId),
        items: (r.items || []).map((i: any) => ({ productId: i.productId, quantity: i.quantity, budgetCost: i.budgetCost ?? undefined })),
      });
      setEditingId(id);
      setShowCreate(true);
      if (suppliers.length === 0 || products.length === 0) {
        const [s, p] = await Promise.all([api.get<Supplier[]>("/suppliers"), api.get<Product[]>("/products/pos")]);
        setSuppliers(s);
        setProducts(Array.isArray(p) ? p : []);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to load RFQ", "error");
    }
  };

  const send = async (id: string) => {
    setActingId(id);
    try {
      await api.post(`/rfqs/${id}/send`, {});
      toast("RFQ sent to suppliers", "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to send", "error");
    }
    setActingId("");
  };

  const closeRfq = async (id: string) => {
    setActingId(id);
    try {
      await api.post(`/rfqs/${id}/close`, {});
      toast("RFQ closed", "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to close", "error");
    }
    setActingId("");
  };

  const cancelRfq = async (id: string) => {
    setActingId(id);
    try {
      await api.post(`/rfqs/${id}/cancel`, {});
      toast("RFQ cancelled", "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to cancel", "error");
    }
    setActingId("");
  };

  const nextRound = async (id: string) => {
    setActingId(id);
    try {
      await api.post(`/rfqs/${id}/next-round`, {});
      toast("Next round created as draft", "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to start next round", "error");
    }
    setActingId("");
  };

  const filtered = filter === "all" ? rows : rows.filter((r) => r.status === filter);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Scale className="w-6 h-6 text-sales" /> RFQs &amp; Quote Comparison
          </h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1">
            Request quotes from multiple suppliers, compare offers and award the best one
          </p>
        </div>
        <Button onClick={openCreate}><Plus className="w-4 h-4" /> New RFQ</Button>
      </div>

      {error && <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-600">{error}</div>}

      <div className="flex gap-2 flex-wrap">
        {["all", "draft", "sent", "responded", "awarded", "closed", "cancelled"].map((f) => (
          <FilterChip key={f} active={filter === f} onClick={() => setFilter(f)}>{f}</FilterChip>
        ))}
      </div>

      <Card>
        <TableContainer>
          <TableScroll>
            <Table>
              <THead>
                <Tr>
                  <Th>RFQ</Th>
                  <Th>Title</Th>
                  <Th>Round</Th>
                  <Th>Status</Th>
                  <Th>Suppliers</Th>
                  <Th>Items</Th>
                  <Th>Due</Th>
                  <Th className="text-right">Actions</Th>
                </Tr>
              </THead>
              <TBody>
                {loading ? (
                  <Tr><Td colSpan={8} className="text-center text-slate-400">Loading…</Td></Tr>
                ) : filtered.length === 0 ? (
                  <Tr><Td colSpan={8}><EmptyState title="No RFQs" description="Create your first RFQ to request quotes from suppliers." /></Td></Tr>
                ) : filtered.map((r) => {
                  const st = STATUS_MAP[r.status] || { label: r.status, variant: "neutral" };
                  return (
                    <Tr key={r.id}>
                      <Td className="font-mono font-semibold text-sales"><a href={`/rfqs/${r.id}`} className="hover:underline">{r.rfqNumber}</a></Td>
                      <Td>{r.title}</Td>
                      <Td>{r.round > 1 ? <Badge variant="warning">Round {r.round}</Badge> : "1"}</Td>
                      <Td><Badge variant={st.variant}>{st.label}</Badge></Td>
                      <Td>
                        <div className="flex flex-wrap gap-1">
                          {r.suppliers.map((s) => (
                            <Badge key={s.id} variant={s.status === "quoted" ? "success" : s.status === "declined" ? "danger" : "neutral"}>{s.name}</Badge>
                          ))}
                        </div>
                      </Td>
                      <Td>{r.itemCount}</Td>
                      <Td className="text-slate-500">{r.dueDate ? new Date(r.dueDate).toLocaleDateString() : "—"}</Td>
                      <Td className="text-right">
                        <div className="flex gap-1 justify-end">
                          {r.status === "draft" && (
                            <>
                              <Button size="sm" variant="outline" disabled={actingId === r.id} onClick={() => openEdit(r.id)}>Edit</Button>
                              <Button size="sm" disabled={actingId === r.id} onClick={() => send(r.id)}>Send</Button>
                            </>
                          )}
                          {["sent", "responded"].includes(r.status) && (
                            <>
                              <Button size="sm" variant="outline" disabled={actingId === r.id} onClick={() => nextRound(r.id)}>Round {r.round + 1}</Button>
                              <Button size="sm" variant="ghost" disabled={actingId === r.id} onClick={() => closeRfq(r.id)}>Close</Button>
                              <Button size="sm" variant="danger" disabled={actingId === r.id} onClick={() => cancelRfq(r.id)}>Cancel</Button>
                            </>
                          )}
                        </div>
                      </Td>
                    </Tr>
                  );
                })}
              </TBody>
            </Table>
          </TableScroll>
        </TableContainer>
      </Card>

      <Modal open={showCreate} onClose={() => { setShowCreate(false); setEditingId(null); }} title={editingId ? "Edit RFQ" : "New RFQ"}>
        <form onSubmit={handleSubmit(createRfq)} className="space-y-4">
          <div>
            <Label>Title</Label>
            <Input {...register("title")} placeholder="e.g. Weekly staples order" />
            {errors.title && <p className="text-red-500 text-xs mt-1">{errors.title.message}</p>}
          </div>
          <div>
            <Label>Description</Label>
            <Textarea {...register("description")} rows={2} placeholder="Optional description" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Due date</Label>
              <Input type="date" {...register("dueDate")} />
            </div>
            <div>
              <Label>Notes</Label>
              <Input {...register("notes")} placeholder="Optional" />
            </div>
          </div>

          <div>
            <Label className="mb-1 block">Suppliers</Label>
            <div className="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-xl p-3">
              {suppliers.map((s) => (
                <label key={s.id} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                  <input type="checkbox" value={s.id} {...register("supplierIds")} className="accent-sales" />
                  {s.name}
                </label>
              ))}
              {suppliers.length === 0 && <p className="text-sm text-slate-400 col-span-2">Loading suppliers…</p>}
            </div>
            {errors.supplierIds && <p className="text-red-500 text-xs mt-1">{errors.supplierIds.message}</p>}
          </div>

          <div>
            <Label className="mb-1 block">Items</Label>
            <div className="space-y-2">
              {fields.map((field, idx) => (
                <div key={field.id} className="grid grid-cols-12 gap-2 items-end">
                  <div className="col-span-5">
                    <select {...register(`items.${idx}.productId`)} className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100">
                      <option value="">Select product…</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </div>
                  <div className="col-span-2">
                    <Input type="number" min={1} {...register(`items.${idx}.quantity`)} placeholder="Qty" />
                  </div>
                  <div className="col-span-3">
                    <Input type="number" step="0.01" {...register(`items.${idx}.budgetCost`)} placeholder="Budget cost" />
                  </div>
                  <div className="col-span-2 flex justify-end">
                    <Button type="button" size="sm" variant="danger" onClick={() => remove(idx)}>Remove</Button>
                  </div>
                </div>
              ))}
              <Button type="button" size="sm" variant="outline" onClick={() => append({ productId: "", quantity: 1 })}>+ Add item</Button>
            </div>
            {errors.items && <p className="text-red-500 text-xs mt-1">{errors.items.message}</p>}
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => { setShowCreate(false); setEditingId(null); }}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Saving…" : editingId ? "Update RFQ" : "Create RFQ"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}