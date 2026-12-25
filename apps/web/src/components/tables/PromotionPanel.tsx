"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Sparkles, X } from "lucide-react";

import { api } from "@/lib/api";
import { useToast } from "@/components/Toast";
import { useSocketEvent } from "@/lib/socket";
import { Button, Card } from "@/components/ui";

interface PromotionTable {
  id: string;
  name: string;
  seats: number;
  sectionName?: string | null;
  floorName?: string | null;
}

interface Promotion {
  entry: {
    id: string;
    partyName: string;
    partySize: number;
    phone?: string | null;
    note?: string | null;
    estimatedWaitMin?: number | null;
    createdAt: string;
  };
  table: PromotionTable | null;
  reason: string;
}

interface PromotionsResponse {
  suggestions: Promotion[];
  pendingCount: number;
  waitingCount: number;
  availableTables: number;
  bufferMin: number;
}

export default function PromotionPanel() {
  const { toast } = useToast();
  const [data, setData] = useState<PromotionsResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    api.get<PromotionsResponse>("/waitlist/promotions").then(setData).catch(() => {});
  }, []);

  useEffect(() => { load(); }, [load]);
  useSocketEvent("table:updated", load);
  useSocketEvent("waitlist:updated", load);
  useSocketEvent("reservation:new", load);

  if (!data || data.suggestions.length === 0) return null;

  const act = async (entryId: string, action: string, tableId?: string) => {
    setBusy(entryId);
    try {
      await api.post(`/waitlist/${entryId}/promote`, { action, tableId });
      toast(
        action === "accept" ? "Party seated from suggestion!" :
        action === "skip" ? "Suggestion skipped" : "Suggestion declined — party removed",
        "success"
      );
      load();
    } catch (e: any) {
      toast(e?.message || "Action failed", "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="p-5 border-emerald-200 dark:border-emerald-800/50">
      <div className="flex items-center gap-2 mb-4">
        <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Suggested Seatings</h3>
        <span className="text-xs text-slate-400 dark:text-slate-500">auto-matched from waitlist · {data.bufferMin} min reservation buffer</span>
      </div>

      <div className="space-y-2">
        {data.suggestions.map((s) => (
          <div
            key={s.entry.id}
            className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 dark:border-emerald-800/40 bg-emerald-50/60 dark:bg-emerald-950/30 px-3 py-2.5"
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate">
                {s.entry.partyName}
                <span className="text-xs text-slate-400 font-normal"> · {s.entry.partySize} guests</span>
              </p>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                {s.table
                  ? `Table ${s.table.name} (${s.table.seats} seats)${s.table.sectionName ? ` · ${s.table.sectionName}` : ""}`
                  : ""}
                <span className="text-emerald-600 dark:text-emerald-400 font-medium"> · {s.reason}</span>
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                variant="success"
                disabled={busy === s.entry.id}
                onClick={() => act(s.entry.id, "accept", s.table?.id)}
              >
                <Check className="w-3.5 h-3.5 mr-1 inline" /> Seat
              </Button>
              <Button size="sm" variant="ghost" disabled={busy === s.entry.id} onClick={() => act(s.entry.id, "skip")}>
                Skip
              </Button>
              <button
                onClick={() => act(s.entry.id, "decline")}
                disabled={busy === s.entry.id}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50"
                title="Decline and remove party from waitlist"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {data.pendingCount > 0 && (
        <p className="text-xs text-slate-400 dark:text-slate-500 mt-3">
          {data.pendingCount} waiting {data.pendingCount === 1 ? "party" : "parties"} with no matching available table.
        </p>
      )}
    </Card>
  );
}
