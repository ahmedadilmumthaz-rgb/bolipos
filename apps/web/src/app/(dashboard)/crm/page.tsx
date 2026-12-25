"use client";

import { useEffect, useState } from "react";
import { Bookmark, Users } from "lucide-react";

import Link from "next/link";
import {api} from "@/lib/api";
import {formatCurrency} from "@/lib/currency";
import { Card, CardBody, EmptyState } from "@/components/ui";

interface CrmStats {
  totalCustomers: number;
  newCustomersThisMonth: number;
  activeCustomers: number;
  inactiveCustomers: number;
  topCustomers: { id: string; name: string; phone: string; totalSpent: number; visitCount: number; averageOrder: number; lastVisit: string }[];
  customerGroups: { name: string; count: number }[];
  monthlyNewCustomers: { month: string; count: number }[];
}

export default function CrmPage() {
  const [stats, setStats] = useState<CrmStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<CrmStats>("/customers/stats").then(setStats).catch(() => {}).finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="p-8 text-slate-500">Loading CRM...</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">CRM Dashboard</h1>
        <p className="text-sm text-slate-500 mt-1">Customer insights and analytics</p>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Customers" value={stats?.totalCustomers ?? 0} color="bg-primary" />
        <StatCard label="New This Month" value={stats?.newCustomersThisMonth ?? 0} color="bg-success" />
        <StatCard label="Active (30d)" value={stats?.activeCustomers ?? 0} color="bg-sales" />
        <StatCard label="Inactive" value={stats?.inactiveCustomers ?? 0} color="bg-alert" />
      </div>

      {/* Monthly New Customers Chart */}
      {stats?.monthlyNewCustomers && stats.monthlyNewCustomers.length > 0 && (
        <Card>
          <CardBody>
            <h3 className="font-semibold text-slate-700 mb-4">New Customers (Last 6 Months)</h3>
            <div className="flex items-end gap-3 h-32">
              {stats.monthlyNewCustomers.map((m) => {
                const max = Math.max(...stats.monthlyNewCustomers.map((x) => x.count), 1);
                const height = (m.count / max) * 100;
                return (
                  <div key={m.month} className="flex-1 flex flex-col items-center gap-1">
                    <span className="text-xs font-medium text-slate-600">{m.count}</span>
                    <div className="w-full bg-gradient-to-t from-sales to-sales/80 rounded-t-md" style={{ height: `${Math.max(height, 4)}%` }} />
                    <span className="text-[10px] text-slate-400">{m.month.slice(5)}</span>
                  </div>
                );
              })}
            </div>
          </CardBody>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Customers */}
        <Card>
          <CardBody>
            <h3 className="font-semibold text-slate-700 mb-4">Top Customers by Spend</h3>
            {stats?.topCustomers && stats.topCustomers.length > 0 ? (
              <div className="space-y-3">
                {stats.topCustomers.map((c, i) => (
                  <Link key={c.id} href={`/customers/${c.id}`} className="flex items-center justify-between p-3 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700/50 transition">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-xs font-bold text-slate-500 shrink-0">{i + 1}</span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate">{c.name}</p>
                        <p className="text-xs text-slate-400">{c.phone || "No phone"}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0 ml-4">
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{formatCurrency(c.totalSpent)}</p>
                      <p className="text-xs text-slate-400">{c.visitCount} visits · {formatCurrency(c.averageOrder)} avg · Last {new Date(c.lastVisit).toLocaleDateString()}</p>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyState icon={<Users className="w-8 h-8" />} title="No customer data yet" />
            )}
          </CardBody>
        </Card>

        {/* Customer Groups */}
        <Card>
          <CardBody>
            <h3 className="font-semibold text-slate-700 mb-4">Customers by Group</h3>
            {stats?.customerGroups && stats.customerGroups.length > 0 ? (
              <div className="space-y-4">
                {stats.customerGroups.map((g) => {
                  const total = stats.totalCustomers || 1;
                  const pct = Math.round((g.count / total) * 100);
                  return (
                    <div key={g.name}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="text-slate-600 dark:text-slate-300">{g.name}</span>
                        <span className="text-slate-500 font-medium">{g.count} ({pct}%)</span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState icon={<Bookmark className="w-8 h-8" />} title="No groups configured" />
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function StatCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <Card className="flex items-center gap-4">
      <div className={`w-3 h-3 rounded-full ${color}`} />
      <div>
        <p className="text-2xl font-bold text-slate-800 dark:text-slate-100">{value}</p>
        <p className="text-xs text-slate-500">{label}</p>
      </div>
    </Card>
  );
}
