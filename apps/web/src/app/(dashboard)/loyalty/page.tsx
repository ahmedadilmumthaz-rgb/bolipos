"use client";

import { useEffect, useState } from "react";
import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import {formatCurrency} from "@/lib/currency";
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Input,
  Label,
  LoadingText,
  StatCard,
  Table,
  TableContainer,
  TableScroll,
  TBody,
  Td,
  Th,
  THead,
  Tr,
} from "@/components/ui";
import { ArrowUpRight, Award, Coins, RefreshCw, Users } from "lucide-react";

interface LoyaltyTier {
  id: string;
  name: string;
  minSpend: number;
  minPoints: number;
  discount: number;
  multiplier: number;
  isActive: boolean;
}

interface KPIResponse {
  tiers: { id: string; name: string; minSpend: number; minPoints: number; multiplier: number; discount: number; customers: number }[];
  customersPerTier: { tierId: string; tierName: string; count: number }[];
  topCustomers: { id: string; name: string; tier: string; loyaltyPoints: number; lifetimeSpend: number; lastVisit: string | null }[];
  summary: { totalCustomers: number; totalPoints: number; pointsLiability: number; totalLifetimeSpend: number };
  monthlyUpgrades: { month: string; count: number }[];
  recentHistory: { id: string; customerName: string; fromTier: string | null; toTier: string | null; reason: string | null; createdAt: string }[];
}

const defaultTier: LoyaltyTier = {
  id: "",
  name: "",
  minSpend: 0,
  minPoints: 0,
  discount: 0,
  multiplier: 1,
  isActive: true,
};

const TIER_COLORS = ["#6366f1", "#c0c0c0", "#f59e0b", "#22c55e", "#8b5cf6", "#ec4899"];

export default function LoyaltyPage() {
  const {toast} = useToast();
  const [tiers, setTiers] = useState<LoyaltyTier[]>([]);
  const [kpis, setKpis] = useState<KPIResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [recalculating, setRecalculating] = useState(false);
  const [editing, setEditing] = useState<LoyaltyTier | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<LoyaltyTier>(defaultTier);

  const load = () => {
    Promise.all([
      api.get<LoyaltyTier[]>("/loyalty/tiers"),
      api.get<KPIResponse>("/loyalty/kpis").catch(() => null),
    ]).then(([t, k]) => { setTiers(t); setKpis(k); }).finally(() => setLoading(false));
  };

  useEffect(load, []);

  const openNew = () => {
    setForm(defaultTier);
    setEditing(null);
    setShowForm(true);
  };

  const openEdit = (tier: LoyaltyTier) => {
    setForm(tier);
    setEditing(tier);
    setShowForm(true);
  };

  const handleSave = async () => {
    try {
      if (editing) {
        const updated = await api.put<LoyaltyTier>(
          `/loyalty/tiers/${editing.id}`,
          form
        );
        setTiers(tiers.map((t) => (t.id === updated.id ? updated : t)));
        toast("Tier updated!", "success");
      } else {
        const created = await api.post<LoyaltyTier>("/loyalty/tiers", form);
        setTiers([...tiers, created]);
        toast("Tier created!", "success");
      }
      setShowForm(false);
      load();
    } catch (err) {
      console.error(err);
      toast("Failed to save tier", "error");
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this tier? Customers on it will lose their tier.")) return;
    try {
      await api.delete(`/loyalty/tiers/${id}`);
      setTiers(tiers.filter((t) => t.id !== id));
      toast("Tier deleted!", "success");
      load();
    } catch (err) {
      console.error(err);
      toast("Failed to delete tier", "error");
    }
  };

  const handleRecalculate = async () => {
    setRecalculating(true);
    try {
      const r = await api.post<{ processed: number }>("/loyalty/recalculate", {});
      toast(`Recalculated ${r.processed} customers`, "success");
      load();
    } catch (err) {
      console.error(err);
      toast("Recalculation failed", "error");
    } finally {
      setRecalculating(false);
    }
  };

  if (loading) return <LoadingText label="Loading loyalty program..." />;

  const maxTierCustomers = Math.max(1, ...(kpis?.customersPerTier || []).map((t) => t.count));

  return (
    <div className="space-y-6">
      {/* KPI Dashboard */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatCard
          label="Members"
          value={(kpis?.summary?.totalCustomers ?? 0).toLocaleString()}
          icon={<Users className="w-5 h-5" />}
          valueClassName="text-sales"
        />
        <StatCard
          label="Points Liability"
          value={(kpis?.summary?.pointsLiability ?? 0).toLocaleString()}
          icon={<Coins className="w-5 h-5" />}
          valueClassName="text-sales"
        />
        <StatCard
          label="Lifetime Spend"
          value={formatCurrency(kpis?.summary?.totalLifetimeSpend ?? 0)}
          icon={<Award className="w-5 h-5" />}
        />
        <StatCard
          label="Tier Changes"
          value={(kpis?.monthlyUpgrades ?? []).reduce((s, m) => s + m.count, 0).toLocaleString()}
          icon={<ArrowUpRight className="w-5 h-5" />}
        />
      </div>

      {/* Tier Distribution + Monthly Upgrades */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardBody>
            <h3 className="text-sm font-semibold text-slate-600 mb-4 dark:text-slate-300">Tier Distribution</h3>
            {(kpis?.customersPerTier?.length ?? 0) > 0 ? (
              <div className="space-y-3">
                {kpis!.customersPerTier.map((t, i) => {
                  const pct = (t.count / Math.max(1, kpis!.summary.totalCustomers)) * 100;
                  return (
                    <div key={t.tierId}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-medium">{t.tierName}</span>
                        <span className="text-slate-500 dark:text-slate-400">{t.count} customers ({pct.toFixed(1)}%)</span>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-2.5 dark:bg-slate-700">
                        <div className="h-2.5 rounded-full" style={{ width: `${(t.count / maxTierCustomers) * 100}%`, backgroundColor: TIER_COLORS[i % TIER_COLORS.length] }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState title="No tier data" description="Tiers will appear once customers are assigned." />
            )}
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <h3 className="text-sm font-semibold text-slate-600 mb-4 dark:text-slate-300">Monthly Tier Changes</h3>
            {(kpis?.monthlyUpgrades?.length ?? 0) > 0 ? (
              <div className="space-y-3">
                {kpis!.monthlyUpgrades.map((m) => (
                  <div key={m.month}>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="font-medium">{m.month}</span>
                      <span className="text-slate-500 dark:text-slate-400">{m.count} change{m.count > 1 ? "s" : ""}</span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-2.5 dark:bg-slate-700">
                      <div className="h-2.5 rounded-full bg-sales" style={{ width: `${Math.min(100, m.count * 20)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="No tier changes yet" description="Promotions and demotions will show here." />
            )}
          </CardBody>
        </Card>
      </div>

      {/* Top Loyalty Customers */}
      {(kpis?.topCustomers?.length ?? 0) > 0 && (
        <Card>
          <CardBody>
            <h3 className="text-sm font-semibold text-slate-600 mb-4 dark:text-slate-300">Top Loyalty Customers</h3>
            <TableContainer>
              <TableScroll>
                <Table>
                  <THead>
                    <Tr>
                      <Th>Customer</Th>
                      <Th>Tier</Th>
                      <Th>Lifetime Spend</Th>
                      <Th>Points</Th>
                      <Th>Last Visit</Th>
                    </Tr>
                  </THead>
                  <TBody>
                    {kpis!.topCustomers.slice(0, 8).map((c) => (
                      <Tr key={c.id}>
                        <Td className="font-medium">{c.name}</Td>
                        <Td>
                          <Badge variant={c.tier === "Unassigned" ? "neutral" : "success"}>{c.tier}</Badge>
                        </Td>
                        <Td>{formatCurrency(c.lifetimeSpend)}</Td>
                        <Td>{c.loyaltyPoints.toLocaleString()}</Td>
                        <Td className="text-slate-500 dark:text-slate-400">
                          {c.lastVisit ? new Date(c.lastVisit).toLocaleDateString() : "—"}
                        </Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              </TableScroll>
            </TableContainer>
          </CardBody>
        </Card>
      )}

      {/* Recent Tier Movement */}
      {(kpis?.recentHistory?.length ?? 0) > 0 && (
        <Card>
          <CardBody>
            <h3 className="text-sm font-semibold text-slate-600 mb-4 dark:text-slate-300">Recent Tier Movement</h3>
            <TableContainer>
              <TableScroll>
                <Table>
                  <THead>
                    <Tr>
                      <Th>Customer</Th>
                      <Th>From</Th>
                      <Th>To</Th>
                      <Th>Reason</Th>
                      <Th>Date</Th>
                    </Tr>
                  </THead>
                  <TBody>
                    {kpis!.recentHistory.map((h) => (
                      <Tr key={h.id}>
                        <Td className="font-medium">{h.customerName}</Td>
                        <Td>{h.fromTier ?? "None"}</Td>
                        <Td><Badge variant="success">{h.toTier ?? "None"}</Badge></Td>
                        <Td className="text-slate-500 dark:text-slate-400">
                          {h.reason === "spend_auto" ? "Auto (spend)" : h.reason === "manual" ? "Manual" : h.reason ?? "—"}
                        </Td>
                        <Td className="text-slate-500 dark:text-slate-400">{new Date(h.createdAt).toLocaleString()}</Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              </TableScroll>
            </TableContainer>
          </CardBody>
        </Card>
      )}

      {/* Tier Management */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="page-title">Loyalty Tiers</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Tiers auto-promote members by lifetime spend</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={handleRecalculate} disabled={recalculating}>
            <RefreshCw className="w-4 h-4 mr-1.5" /> {recalculating ? "Recalculating…" : "Recalculate Tiers"}
          </Button>
          <Button onClick={openNew}>
            + Add Tier
          </Button>
        </div>
      </div>

      {showForm && (
        <Card>
          <CardBody>
            <h3 className="font-bold mb-4 dark:text-slate-100">
              {editing ? "Edit Tier" : "New Tier"}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label>Name</Label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Silver, Gold, Platinum"
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Minimum Lifetime Spend (MVR)</Label>
                <Input
                  type="number"
                  step="100"
                  value={form.minSpend}
                  onChange={(e) =>
                    setForm({ ...form, minSpend: Number(e.target.value) })
                  }
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Minimum Points</Label>
                <Input
                  type="number"
                  value={form.minPoints}
                  onChange={(e) =>
                    setForm({ ...form, minPoints: Number(e.target.value) })
                  }
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Discount (%) on all items</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={form.discount}
                  onChange={(e) =>
                    setForm({ ...form, discount: Number(e.target.value) })
                  }
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Points Multiplier (1 = 1 point per MVR)</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={form.multiplier}
                  onChange={(e) =>
                    setForm({ ...form, multiplier: Number(e.target.value) })
                  }
                  className="mt-1"
                />
              </div>
            </div>
            <div className="flex gap-2 mt-4">
              <Button
                onClick={handleSave}
                disabled={!form.name}
              >
                {editing ? "Update" : "Save"}
              </Button>
              <Button
                variant="secondary"
                onClick={() => setShowForm(false)}
              >
                Cancel
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      <TableContainer>
        <TableScroll>
          <Table>
            <THead>
              <Tr>
                <Th>Tier</Th>
                <Th>Min Spend</Th>
                <Th>Min Points</Th>
                <Th>Discount</Th>
                <Th>Multiplier</Th>
                <Th>Status</Th>
                <Th>Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {tiers.map((tier) => (
                <Tr key={tier.id}>
                  <Td className="font-medium">{tier.name}</Td>
                  <Td>{formatCurrency(tier.minSpend)}</Td>
                  <Td>{tier.minPoints.toLocaleString()}</Td>
                  <Td>{tier.discount}%</Td>
                  <Td>{tier.multiplier}x</Td>
                  <Td>
                    <Badge variant={tier.isActive ? "success" : "neutral"}>
                      {tier.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </Td>
                  <Td className="space-x-3">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => openEdit(tier)}
                      className="text-sales hover:text-sales"
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDelete(tier.id)}
                      className="text-red-600 hover:text-red-800"
                    >
                      Delete
                    </Button>
                  </Td>
                </Tr>
              ))}
              {tiers.length === 0 && (
                <Tr>
                  <Td colSpan={7}>
                    <EmptyState
                      title="No loyalty tiers configured"
                      description="Add your first tier to get started."
                    />
                  </Td>
                </Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>
    </div>
  );
}