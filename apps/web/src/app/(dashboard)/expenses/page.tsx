"use client";

import { useEffect, useState } from "react";
import {TriangleAlert} from "lucide-react";

import {api, cachedGet} from "@/lib/api";
import {useToast} from "@/components/Toast";
import {formatCurrency} from "@/lib/currency";
import {
  Button, Card, CardBody, Badge, Input, Select, StatCard, FilterChip, PageHeader,
  Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td,
} from "@/components/ui";

const EXPENSE_CATEGORIES = ["rent", "utilities", "salaries", "marketing", "supplies", "maintenance", "travel", "food", "other"];

export default function ExpensesPage() {
  const {toast} = useToast();
  const [expenses, setExpenses] = useState<any[]>([]);
  const [summary, setSummary] = useState<{ total: number; count: number; byCategory: Record<string, number> } | null>(null);
  const [budgets, setBudgets] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState({ category: "other", amount: 0, gstAmount: 0, date: new Date().toISOString().split("T")[0], description: "", notes: "" });
  const [catFilter, setCatFilter] = useState("");

  const fetchData = () => {
    const params = new URLSearchParams();
    if (catFilter) params.set("category", catFilter);
    Promise.all([
      api.get<any[]>(`/expenses?${params}`),
      api.get<any>("/expenses/summary"),
      cachedGet<any>("/settings").catch(() => ({})),
    ]).then(([e, s, settings]) => {
      setExpenses(e); setSummary(s);
      if (settings.expenseBudgets) { try { setBudgets(JSON.parse(settings.expenseBudgets)); } catch {} }
    }).finally(() => setLoading(false));
  };

  useEffect(() => { fetchData(); }, [catFilter]);

  const handleSave = async () => {
    try {
      if (editing) {
        await api.put(`/expenses/${editing.id}`, form);
      } else {
        await api.post("/expenses", form);
      }
      setShowForm(false); setEditing(null);
      setForm({ category: "other", amount: 0, gstAmount: 0, date: new Date().toISOString().split("T")[0], description: "", notes: "" });
      fetchData();
      toast(editing ? "Expense updated!" : "Expense added!", "success");
    } catch { toast("Failed to save expense", "error"); }
  };

  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);

  if (loading) return <p className="text-slate-500">Loading expenses...</p>;

  return (
    <div>
      <PageHeader
        title="Expenses"
        subtitle="Track and categorize business expenses"
        actions={
          <Button onClick={() => { setEditing(null); setForm({ category: "other", amount: 0, gstAmount: 0, date: new Date().toISOString().split("T")[0], description: "", notes: "" }); setShowForm(true); }}>
            + Add Expense
          </Button>
        }
      />

      {summary && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <StatCard label="Total Expenses" value={formatCurrency(summary.total)} valueClassName="text-red-600 dark:text-red-400" />
          <StatCard label="Input GST" value={`MVR ${(summary as any).totalGst?.toFixed(2) || "0.00"}`} valueClassName="text-green-600 dark:text-green-400" />
          <StatCard label="Transactions" value={String(summary.count)} />
          <StatCard label="Categories" value={String(Object.keys(summary.byCategory).length)} />
        </div>
      )}

      {summary && Object.keys(summary.byCategory).length > 0 && (
        <Card className="mb-6">
          <CardBody>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-300">Category Breakdown</h3>
              <button onClick={async () => {
                const val = prompt("Enter monthly budget per category as JSON, e.g. {\"rent\":5000,\"utilities\":2000}");
                if (!val) return;
                try { JSON.parse(val); await api.put("/settings", { expenseBudgets: val }); setBudgets(JSON.parse(val)); toast("Budgets saved!", "success"); } catch { toast("Invalid JSON", "error"); }
              }} className="text-xs text-sales hover:text-sales font-medium">Set Budgets</button>
            </div>
            <div className="space-y-3">
              {Object.entries(summary.byCategory)
                .sort(([, a], [, b]) => b - a)
                .map(([cat, amt]) => {
                  const pct = (amt / summary.total) * 100;
                  const colors = ["#6366f1", "#f59e0b", "#ef4444", "#22c55e", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316", "#6b7280"];
                  const idx = EXPENSE_CATEGORIES.indexOf(cat);
                  const budget = budgets[cat] || 0;
                  const budgetPct = budget > 0 ? (amt / budget) * 100 : 0;
                  const overBudget = budget > 0 && amt > budget;
                  return (
                    <div key={cat}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="capitalize font-medium">{cat.replace("_", " ")}</span>
                        <span className="text-slate-500">
                          {formatCurrency(amt)} ({pct.toFixed(1)}%)
                          {budget > 0 && <span className={`ml-2 ${overBudget ? "text-red-500 font-semibold" : "text-green-500"}`}>/ MVR {budget.toFixed(0)} {overBudget ? <TriangleAlert className="w-4 h-4 inline" /> : "✓"}</span>}
                        </span>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-2.5 relative">
                        <div className="h-2.5 rounded-full" style={{ width: `${pct}%`, backgroundColor: colors[idx % colors.length] }} />
                        {budget > 0 && <div className="absolute top-0 left-0 h-2.5 border-r-2 border-dashed border-red-400" style={{ width: `${Math.min(budgetPct, 100)}%` }} title={`Budget: MVR ${budget.toFixed(0)}`} />}
                      </div>
                      {budget > 0 && <p className="text-[10px] text-slate-400 mt-0.5">{budgetPct.toFixed(0)}% of budget used</p>}
                    </div>
                  );
                })}
            </div>
          </CardBody>
        </Card>
      )}

      <div className="flex gap-2 mb-6 flex-wrap">
        <FilterChip active={!catFilter} onClick={() => setCatFilter("")}>All</FilterChip>
        {EXPENSE_CATEGORIES.map((c) => (
          <FilterChip key={c} active={catFilter === c} onClick={() => setCatFilter(c)} className="capitalize">{c}</FilterChip>
        ))}
      </div>

      {showForm && (
        <Card className="mb-6">
          <CardBody>
            <h3 className="font-bold mb-4">{editing ? "Edit Expense" : "New Expense"}</h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
              <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c} className="capitalize">{c}</option>)}
              </Select>
              <Input type="number" placeholder="Amount" value={form.amount || ""} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} />
              <Input type="number" placeholder="GST Amount" value={form.gstAmount || ""} onChange={(e) => setForm({ ...form, gstAmount: Number(e.target.value) })} />
              <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              <Input placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <Input placeholder="Notes (optional)" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="mb-4" />
            <div className="flex gap-2">
              <Button onClick={handleSave} disabled={!form.amount || form.amount <= 0}>{editing ? "Update" : "Save"}</Button>
              <Button variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button>
            </div>
          </CardBody>
        </Card>
      )}

      <TableContainer>
        <TableScroll>
          <Table>
            <THead>
              <Tr>
                <Th>Date</Th>
                <Th>Category</Th>
                <Th>Description</Th>
                <Th className="text-right">Amount</Th>
                <Th className="text-right">GST</Th>
                <Th>Notes</Th>
                <Th>Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {expenses.map((e) => (
                <Tr key={e.id}>
                  <Td>{new Date(e.date).toLocaleDateString()}</Td>
                  <Td><Badge variant="neutral" className="capitalize">{e.category}</Badge></Td>
                  <Td className="font-medium">{e.description || "-"}</Td>
                  <Td className="text-right font-bold text-red-600">{formatCurrency(e.amount)}</Td>
                  <Td className="text-right">{(e as any).gstAmount > 0 ? `${formatCurrency((e as any).gstAmount)}` : "—"}</Td>
                  <Td className="text-slate-500">{e.notes || "-"}</Td>
                  <Td className="space-x-2">
                    <Button variant="ghost" size="sm" className="text-sales hover:text-sales"
                      onClick={() => { setEditing(e); setForm({ category: e.category, amount: e.amount, gstAmount: (e as any).gstAmount || 0, date: new Date(e.date).toISOString().split("T")[0], description: e.description || "", notes: e.notes || "" }); setShowForm(true); }}>
                      Edit
                    </Button>
                    <Button variant="ghost" size="sm" className="text-red-600 hover:text-red-800"
                      onClick={async () => {
                        if (!confirm("Delete this expense?")) return;
                        try { await api.delete(`/expenses/${e.id}`); fetchData(); toast("Expense deleted", "success"); } catch { toast("Failed to delete", "error"); }
                      }}>
                      Delete
                    </Button>
                  </Td>
                </Tr>
              ))}
              {expenses.length === 0 && (
                <Tr><Td colSpan={7} className="p-10 text-center text-slate-400">No expenses yet.</Td></Tr>
              )}
            </TBody>
            {expenses.length > 0 && (
              <tfoot>
                <tr className="font-bold border-t-2 border-slate-200 dark:border-slate-700">
                  <td className="p-5" colSpan={3}>Total</td>
                  <td className="p-5 text-right text-red-600">{formatCurrency(totalExpenses)}</td>
                  <td colSpan={3}></td>
                </tr>
              </tfoot>
            )}
          </Table>
        </TableScroll>
      </TableContainer>
    </div>
  );
}
