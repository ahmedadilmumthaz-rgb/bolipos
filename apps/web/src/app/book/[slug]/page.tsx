"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Calendar, CheckCircle2, Clock, Users, Loader2 } from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

interface OutletInfo {
  id: string;
  name: string;
  businessName: string;
  openingHour: string;
  closingHour: string;
}

interface Slot {
  time: string;
  availableTables: { id: string; name: string; seats: number; section?: string | null; floor?: string | null }[];
}

async function publicFetch<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${endpoint}`, {
    headers: { "Content-Type": "application/json", ...options?.headers },
    ...options,
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(error.message || "API Error");
  }
  return res.json();
}

function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function BookPage() {
  const params = useParams();
  const slug = params.slug as string;

  const [tenantName, setTenantName] = useState("");
  const [outlets, setOutlets] = useState<OutletInfo[]>([]);
  const [outletId, setOutletId] = useState("");
  const [date, setDate] = useState(todayIso());
  const [guests, setGuests] = useState(2);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<any>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    publicFetch<{ tenant: { name: string }; outlets: OutletInfo[] }>(`/public/book/${slug}`)
      .then((data) => {
        setTenantName(data.tenant.name);
        setOutlets(data.outlets);
        if (data.outlets.length > 0) setOutletId(data.outlets[0].id);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [slug]);

  useEffect(() => {
    if (!outletId) return;
    setSlotsLoading(true);
    setSelectedSlot(null);
    setSelectedTable(null);
    publicFetch<{ slots: Slot[] }>(
      `/public/book/${slug}/slots?date=${date}&guests=${guests}&outletId=${outletId}`
    )
      .then((data) => setSlots(data.slots))
      .catch((err) => setError(err.message))
      .finally(() => setSlotsLoading(false));
  }, [slug, outletId, date, guests]);

  const selectedSlotData = selectedSlot ? slots.find((s) => s.time === selectedSlot) : undefined;
  const selectedTableName = selectedSlotData?.availableTables.find((t) => t.id === selectedTable)?.name;
  const currentOutlet = outlets.find((o) => o.id === outletId);
  const canSubmit = name.trim() && selectedSlot && selectedTable;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError("");
    try {
      const result = await publicFetch<any>("/public/bookings", {
        method: "POST",
        body: JSON.stringify({
          tenantSlug: slug,
          outletId,
          tableId: selectedTable,
          customerName: name.trim(),
          customerPhone: phone.trim() || undefined,
          guestCount: guests,
          date,
          time: selectedSlot,
          note: note.trim() || undefined,
        }),
      });
      setSubmitted(result);
    } catch (err: any) {
      setError(err.message || "Booking failed");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-400 text-sm">
        <Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f5f7fb] dark:bg-slate-950">
      <div className="max-w-2xl mx-auto px-4 py-10">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{tenantName}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Reserve a table online</p>
        </div>

        {submitted ? (
          <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-sm border border-slate-200 dark:border-slate-700 p-8 text-center">
            <CheckCircle2 className="w-16 h-16 text-emerald-500 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-1">Booking Confirmed!</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">We look forward to serving you.</p>
            <div className="inline-block text-left bg-slate-50 dark:bg-slate-900 rounded-2xl px-6 py-4 space-y-2 text-sm">
              <p className="text-slate-700 dark:text-slate-200"><Calendar className="w-4 h-4 inline-block mr-2 -mt-0.5" />{new Date(submitted.date).toLocaleDateString()} · <Clock className="w-4 h-4 inline-block mr-1 -mt-0.5" />{submitted.time}</p>
              <p className="text-slate-700 dark:text-slate-200"><Users className="w-4 h-4 inline-block mr-2 -mt-0.5" />{submitted.guestCount} guests · Table {submitted.tableName}</p>
              <p className="text-slate-700 dark:text-slate-200 font-medium">{submitted.customerName}</p>
            </div>
            <button
              onClick={() => { setSubmitted(null); setName(""); setPhone(""); setNote(""); setSelectedSlot(null); setSelectedTable(null); }}
              className="mt-6 px-6 py-2.5 rounded-xl bg-sales text-white text-sm font-medium hover:opacity-90 transition"
            >
              Book another table
            </button>
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-sm border border-slate-200 dark:border-slate-700 p-6 sm:p-8 space-y-6">
            {error && (
              <div className="rounded-xl bg-alert-light dark:bg-alert/15 text-alert text-sm px-4 py-3">{error}</div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5 block">Location</label>
                <select
                  value={outletId}
                  onChange={(e) => setOutletId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-sales"
                >
                  {outlets.map((o) => <option key={o.id} value={o.id}>{o.businessName || o.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5 block">Date</label>
                <input
                  type="date"
                  min={todayIso()}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-sales"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5 block">Party size</label>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setGuests((g) => Math.max(1, g - 1))}
                  className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-600 text-lg font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
                >-</button>
                <span className="w-12 text-center text-lg font-bold text-slate-800 dark:text-slate-100">{guests}</span>
                <button
                  onClick={() => setGuests((g) => Math.min(20, g + 1))}
                  className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-600 text-lg font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
                >+</button>
                <span className="text-sm text-slate-400 ml-1">guests</span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {currentOutlet ? `Available times (${currentOutlet.openingHour}–${currentOutlet.closingHour})` : "Available times"}
                </label>
                {slotsLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />}
              </div>
              <div className="flex flex-wrap gap-2">
                {slots.map((s) => {
                  const count = s.availableTables.length;
                  const isSelected = selectedSlot === s.time;
                  const disabled = count === 0;
                  return (
                    <button
                      key={s.time}
                      disabled={disabled}
                      onClick={() => { setSelectedSlot(s.time); setSelectedTable(null); }}
                      className={`px-3 py-2 rounded-xl text-sm font-medium border transition ${
                        isSelected
                          ? "bg-sales text-white border-sales"
                          : disabled
                          ? "bg-slate-50 text-slate-300 dark:bg-slate-900 dark:text-slate-600 border-slate-100 dark:border-slate-800 cursor-not-allowed"
                          : "bg-white text-slate-700 dark:bg-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-600 hover:border-sales hover:text-sales"
                      }`}
                    >
                      {s.time}
                      <span className={`block text-[10px] ${isSelected ? "text-white/80" : disabled ? "text-slate-300" : "text-slate-400"}`}>
                        {count} {count === 1 ? "table" : "tables"}
                      </span>
                    </button>
                  );
                })}
                {!slotsLoading && slots.length === 0 && (
                  <p className="text-sm text-slate-400 w-full py-4 text-center">No bookings available for this selection.</p>
                )}
              </div>
            </div>

            {selectedSlotData && (
              <div>
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2 block">Choose a table</label>
                <div className="flex flex-wrap gap-2">
                  {selectedSlotData.availableTables.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setSelectedTable(t.id)}
                      className={`px-4 py-2.5 rounded-xl text-sm font-medium border transition ${
                        selectedTable === t.id
                          ? "bg-sales text-white border-sales"
                          : "bg-white text-slate-700 dark:bg-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-600 hover:border-sales hover:text-sales"
                      }`}
                    >
                      {t.name}
                      <span className="block text-[10px] opacity-70">{t.seats} seats{t.section ? ` · ${t.section}` : ""}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5 block">Your name *</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Jane Smith"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-sales"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5 block">Phone</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. +960 7 000 0000"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-sales"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5 block">Special requests</label>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. window seat, birthday cake"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-sales"
              />
            </div>

            <button
              onClick={handleSubmit}
              disabled={!canSubmit || submitting}
              className={`w-full py-3 rounded-xl text-white text-sm font-semibold transition ${
                canSubmit && !submitting ? "bg-sales hover:opacity-90" : "bg-slate-300 dark:bg-slate-700 cursor-not-allowed"
              }`}
            >
              {submitting ? <><Loader2 className="w-4 h-4 inline-block animate-spin mr-2 -mt-0.5" />Confirming...</> : "Confirm Booking"}
            </button>
            <p className="text-xs text-center text-slate-400">
              {selectedTableName ? `You selected Table ${selectedTableName}` : "Select a time and table to continue."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
