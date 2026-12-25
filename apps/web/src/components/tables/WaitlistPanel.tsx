"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock, Phone, User, Users, XCircle } from "lucide-react";

import { api } from "@/lib/api";
import { useToast } from "@/components/Toast";
import { useSocketEvent } from "@/lib/socket";
import { Button, Card, Input, Label, Select } from "@/components/ui";

interface WaitlistEntry {
  id: string;
  partyName: string;
  partySize: number;
  phone?: string | null;
  status: string;
  estimatedWaitMin?: number | null;
  seatedAt?: string | null;
  tableId?: string | null;
  note?: string | null;
  createdAt: string;
}

interface WaitlistPanelProps {
  tables: { id: string; name: string; status: string; seats: number }[];
}

export default function WaitlistPanel({ tables }: WaitlistPanelProps) {
  const { toast } = useToast();
  const [entries, setEntries] = useState<WaitlistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [partySize, setPartySize] = useState(2);
  const [phone, setPhone] = useState("");
  const [seatingId, setSeatingId] = useState<string>("");

  const fetchData = useCallback(() => {
    api.get<WaitlistEntry[]>("/waitlist")
      .then(setEntries)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);
  useSocketEvent("waitlist:updated", fetchData);

  const addEntry = async () => {
    if (!name.trim()) return;
    try {
      await api.post("/waitlist", { partyName: name, partySize, phone: phone || undefined });
      fetchData();
      setName(""); setPartySize(2); setPhone(""); setShowAdd(false);
      toast("Party added to waitlist!", "success");
    } catch { toast("Failed to add to waitlist", "error"); }
  };

  const seatEntry = async (id: string) => {
    if (!seatingId) { toast("Choose a table first", "error"); return; }
    try {
      await api.put(`/waitlist/${id}/status`, { status: "seated", tableId: seatingId });
      fetchData();
      setSeatingId("");
      toast("Party seated!", "success");
    } catch { toast("Failed to seat party", "error"); }
  };

  const markSeated = async (id: string) => {
    try {
      await api.put(`/waitlist/${id}/status`, { status: "seated" });
      fetchData();
      toast("Party seated", "success");
    } catch { toast("Failed to update", "error"); }
  };

  const cancelEntry = async (id: string) => {
    try {
      await api.put(`/waitlist/${id}/status`, { status: "cancelled" });
      fetchData();
      toast("Entry cancelled", "success");
    } catch { toast("Failed to cancel", "error"); }
  };

  const removeEntry = async (id: string) => {
    try {
      await api.delete(`/waitlist/${id}`);
      fetchData();
    } catch { toast("Failed to remove", "error"); }
  };

  const availableTables = tables.filter((t) => t.status === "available");

  const elapsed = (createdAt: string) => {
    const mins = Math.floor((Date.now() - new Date(createdAt).getTime()) / 60000);
    return mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${mins % 60}m`;
  };

  if (loading) {
    return (
      <Card className="p-6">
        <p className="text-sm text-slate-400">Loading waitlist...</p>
      </Card>
    );
  }

  return (
    <Card className="p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Waitlist</h3>
          <span className="px-2 py-0.5 rounded-full bg-sales/10 text-sales text-xs font-semibold">{entries.filter((e) => e.status === "waiting").length} waiting</span>
        </div>
        <Button variant={showAdd ? "secondary" : "primary"} size="sm" onClick={() => setShowAdd(!showAdd)}>
          {showAdd ? "Cancel" : "+ Add Party"}
        </Button>
      </div>

      {showAdd && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl">
          <div className="col-span-2 sm:col-span-1">
            <Label>Party Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. John" autoFocus />
          </div>
          <div>
            <Label>Party Size</Label>
            <Input type="number" min={1} value={partySize} onChange={(e) => setPartySize(Number(e.target.value))} />
          </div>
          <div>
            <Label>Phone</Label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="optional" />
          </div>
          <Button variant="primary" onClick={addEntry} disabled={!name.trim()} className="self-end">Add</Button>
        </div>
      )}

      {entries.length === 0 ? (
        <p className="text-sm text-slate-400 dark:text-slate-500 py-6 text-center">No parties on the waitlist right now.</p>
      ) : (
        <div className="space-y-2">
          {entries.map((entry) => (
            <div key={entry.id} className={`flex items-center gap-3 p-3 rounded-xl border ${entry.status === "seated" ? "border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30" : entry.status === "cancelled" ? "opacity-50 border-slate-200 dark:border-slate-700" : "border-slate-200 dark:border-slate-700"}`}>
              <div className="w-9 h-9 rounded-full bg-sales/10 text-sales flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate">
                  {entry.partyName} <span className="text-xs text-slate-400 font-normal">· {entry.partySize} guests</span>
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500 flex items-center gap-2 flex-wrap">
                  <span className="flex items-center gap-0.5"><Clock className="w-3 h-3" /> {elapsed(entry.createdAt)}</span>
                  {entry.phone && <span className="flex items-center gap-0.5"><Phone className="w-3 h-3" /> {entry.phone}</span>}
                  {entry.estimatedWaitMin != null && entry.status === "waiting" && (
                    <span className="text-sales font-medium">est. {entry.estimatedWaitMin} min</span>
                  )}
                </p>
              </div>

              {entry.status === "waiting" && (
                <div className="flex items-center gap-2 shrink-0">
                  <Select value={seatingId} onChange={(e) => setSeatingId(e.target.value)} className="w-28">
                    <option value="">Table…</option>
                    {availableTables.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.seats})</option>)}
                  </Select>
                  <button
                    onClick={() => seatEntry(entry.id)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 text-white text-xs font-semibold hover:bg-emerald-600 transition"
                    title="Seat at selected table"
                  >Seat</button>
                  <button
                    onClick={() => markSeated(entry.id)}
                    className="p-1.5 rounded-lg text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                    title="Seat without table"
                  ><CheckCircle2 className="w-4 h-4" /></button>
                  <button
                    onClick={() => cancelEntry(entry.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    title="Cancel"
                  ><XCircle className="w-4 h-4" /></button>
                </div>
              )}
              {entry.status === "seated" && (
                <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">Seated ✓</span>
              )}
              {entry.status === "cancelled" && (
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs text-slate-400">Cancelled</span>
                  <button onClick={() => removeEntry(entry.id)} className="text-xs text-rose-400 hover:text-rose-600">Remove</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
