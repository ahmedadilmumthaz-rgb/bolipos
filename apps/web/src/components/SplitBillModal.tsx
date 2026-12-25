"use client";

import { useState, useMemo } from "react";
import { Banknote, ClipboardList, CreditCard, Landmark, TriangleAlert } from "lucide-react";

import {formatCurrency} from "@/lib/currency";
import { Button, Input, Modal, Select } from "@/components/ui";

const PAYMENT_METHODS = [
  { value: "cash", label: "Cash", icon: <Banknote className="w-5 h-5" /> },
  { value: "card", label: "Card", icon: <CreditCard className="w-5 h-5" /> },
  { value: "bank_transfer", label: "Bank Transfer", icon: <Landmark className="w-5 h-5" /> },
  { value: "credit", label: "Credit", icon: <ClipboardList className="w-5 h-5" /> },
];

interface SplitBillModalProps {
  total: number;
  items: { name: string; price: number; qty: number; totalPrice: number }[];
  onClose: () => void;
  onComplete: (splits: { method: string; amount: number }[]) => void;
}

type SplitMode = "equal" | "items" | "amount";

export default function SplitBillModal({
  total,
  items,
  onClose,
  onComplete,
}: SplitBillModalProps) {
  const [mode, setMode] = useState<SplitMode>("equal");
  const [people, setPeople] = useState(2);
  const [customAmounts, setCustomAmounts] = useState<number[]>([0, 0]);
  const [assignedItems, setAssignedItems] = useState<number[][]>(
    items.map(() => [])
  );
  const [splitMethods, setSplitMethods] = useState<string[]>(
    Array(2).fill("cash")
  );

  const equalShare = Math.round((total / people) * 100) / 100;
  const remainder = Math.round((total - equalShare * people) * 100) / 100;

  const handlePeopleChange = (n: number) => {
    const count = Math.max(2, Math.min(10, n));
    setPeople(count);
    setCustomAmounts(Array(count).fill(0));
    if (mode === "items") setAssignedItems(items.map(() => []));
    setSplitMethods((prev) => {
      const next = [...prev];
      while (next.length < count) next.push("cash");
      return next.slice(0, count);
    });
  };

  const toggleItemForPerson = (itemIdx: number, personIdx: number) => {
    setAssignedItems((prev) => {
      const updated = prev.map((row) => [...row]);
      const idx = updated[itemIdx].indexOf(personIdx);
      if (idx >= 0) {
        updated[itemIdx].splice(idx, 1);
      } else {
        updated[itemIdx].push(personIdx);
      }
      return updated;
    });
  };

  const getItemTotalForPerson = (personIdx: number) => {
    return items.reduce((sum, item, i) => {
      if (assignedItems[i].includes(personIdx)) return sum + item.totalPrice;
      return sum;
    }, 0);
  };

  const totalAssigned = useMemo(() => {
    if (mode === "amount") return customAmounts.reduce((s, a) => s + a, 0);
    if (mode === "items") {
      return Array.from({ length: people }, (_, i) => getItemTotalForPerson(i)).reduce((s, a) => s + a, 0);
    }
    return 0;
  }, [mode, customAmounts, people, assignedItems, items]);

  const allItemsAssigned = mode === "items" ? assignedItems.every((row) => row.length > 0) : true;
  const canComplete = mode === "equal" || (Math.abs(totalAssigned - total) < 0.01 && allItemsAssigned);

  const handleComplete = () => {
    let splits: { method: string; amount: number }[];
    if (mode === "equal") {
      splits = Array.from({ length: people }, (_, i) => ({
        method: splitMethods[i] || "cash",
        amount: i === 0 ? equalShare + remainder : equalShare,
      }));
    } else if (mode === "items") {
      splits = Array.from({ length: people }, (_, i) => ({
        method: splitMethods[i] || "cash",
        amount: getItemTotalForPerson(i),
      }));
    } else {
      splits = customAmounts.map((a, i) => ({
        method: splitMethods[i] || "cash",
        amount: a,
      }));
    }
    onComplete(splits.filter((s) => s.amount > 0));
  };

  const handleAmountChange = (idx: number, value: string) => {
    const amounts = [...customAmounts];
    amounts[idx] = Number(value) || 0;
    setCustomAmounts(amounts);
  };

  const renderPersonRow = (i: number, amount: string, showRemove: boolean) => (
    <div key={i} className="flex items-center gap-2 bg-slate-50 rounded-xl px-4 py-2.5">
      <span className="text-sm font-medium w-16 shrink-0">P{i + 1}</span>
      <Select value={splitMethods[i] || "cash"} onChange={(e) => { const m = [...splitMethods]; m[i] = e.target.value; setSplitMethods(m); }}
        className="w-auto px-2 py-1.5 rounded-lg text-xs">
        {PAYMENT_METHODS.map((pm) => <option key={pm.value} value={pm.value}>{pm.icon} {pm.label}</option>)}
      </Select>
      <span className="flex-1 text-right font-medium text-sm">{amount}</span>
      {showRemove && people > 2 && (
        <Button variant="ghost" size="xs" className="text-red-400 hover:text-red-600" onClick={() => handlePeopleChange(people - 1)}>&times;</Button>
      )}
    </div>
  );

  return (
    <Modal
      open
      onClose={onClose}
      title="Split Bill"
      description={`Total: MVR ${total}`}
      size="md"
      className="max-w-lg"
      footer={
        <div className="flex gap-3 w-full">
          <Button variant="secondary" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button className="flex-1 bg-sales hover:bg-sales/90" onClick={handleComplete} disabled={!canComplete}>
            Split {mode === "equal" ? `(${people} ways)` : ""}
          </Button>
        </div>
      }
    >
      {/* Mode selector */}
      <div className="flex gap-2 mb-6">
        {[
          { key: "equal" as const, label: "Equal", desc: "Divide evenly" },
          { key: "items" as const, label: "By Items", desc: "Assign items" },
          { key: "amount" as const, label: "Custom", desc: "Set amounts" },
        ].map((opt) => (
          <Button key={opt.key} onClick={() => setMode(opt.key)}
            variant={mode === opt.key ? "primary" : "secondary"}
            className={`flex-1 flex-col items-center gap-0 ${
              mode === opt.key ? "bg-sales shadow-sm" : "bg-slate-100 text-slate-600 hover:bg-slate-200 border-transparent"
            }`}>
            <span className="block font-semibold">{opt.label}</span>
            <span className={`text-xs ${mode === opt.key ? "text-sales" : "text-slate-400"}`}>{opt.desc}</span>
          </Button>
        ))}
      </div>

      {/* People count */}
      <div className="flex items-center justify-between mb-4">
        <label className="text-sm font-medium text-slate-600">Number of people</label>
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" onClick={() => handlePeopleChange(people - 1)} disabled={people <= 2}
            className="w-9 h-9 rounded-full bg-slate-200 hover:bg-slate-300 border-transparent disabled:cursor-not-allowed">-</Button>
          <span className="text-xl font-bold w-8 text-center">{people}</span>
          <Button size="sm" onClick={() => handlePeopleChange(people + 1)}
            className="w-9 h-9 rounded-full bg-sales hover:bg-sales/90">+</Button>
        </div>
      </div>

        {/* Equal Mode */}
        {mode === "equal" && (
          <div className="space-y-2 mb-4">
            {Array.from({ length: people }, (_, i) => renderPersonRow(i, `${formatCurrency((i === 0 ? equalShare + remainder : equalShare))}`, true))}
          </div>
        )}

        {/* Items Mode */}
        {mode === "items" && (
          <div className="mb-4">
            <div className="overflow-x-auto border border-slate-200 rounded-xl mb-3">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-500 bg-slate-50">
                    <th className="py-2.5 px-3">Item</th>
                    {Array.from({ length: people }, (_, i) => (
                      <th key={i} className="py-2.5 px-2 text-center text-xs">P{i + 1}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, i) => (
                    <tr key={i} className="border-t border-slate-100">
                      <td className="py-2 px-3">
                        <span className="font-medium">{item.name}</span>
                        <span className="text-xs text-slate-400 ml-2">x{item.qty} · MVR {item.totalPrice}</span>
                      </td>
                      {Array.from({ length: people }, (_, p) => (
                        <td key={p} className="py-2 px-2 text-center">
                          <input type="checkbox" checked={assignedItems[i].includes(p)}
                            onChange={() => toggleItemForPerson(i, p)}
                            className="w-4 h-4 accent-sales rounded" />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!allItemsAssigned && (
              <p className="text-xs text-rose-600 mb-2"><TriangleAlert className="w-4 h-4 inline-block" /> All items must be assigned to at least one person.</p>
            )}
            <div className="space-y-2">
              {Array.from({ length: people }, (_, i) => renderPersonRow(i, `${formatCurrency(getItemTotalForPerson(i))}`, true))}
              <div className="flex justify-between text-sm font-bold border-t border-slate-200 pt-2 mt-2">
                <span>Total</span>
                <span className={Math.abs(totalAssigned - total) < 0.01 ? "text-green-600" : "text-amber-600"}>{formatCurrency(totalAssigned)} / {formatCurrency(total)}</span>
              </div>
            </div>
          </div>
        )}

        {/* Custom Amount Mode */}
        {mode === "amount" && (
          <div className="mb-4 space-y-2">
            {Array.from({ length: people }, (_, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="text-sm w-16 shrink-0">P{i + 1}</span>
                <Input type="number" value={customAmounts[i] || ""} onChange={(e) => handleAmountChange(i, e.target.value)}
                  className="flex-1 text-sm" placeholder="0" />
                <Select value={splitMethods[i] || "cash"} onChange={(e) => { const m = [...splitMethods]; m[i] = e.target.value; setSplitMethods(m); }}
                  className="w-auto px-2 py-2 rounded-lg text-xs">
                  {PAYMENT_METHODS.map((pm) => <option key={pm.value} value={pm.value}>{pm.icon} {pm.label}</option>)}
                </Select>
                {people > 2 && <Button variant="ghost" size="xs" className="text-red-400 hover:text-red-600" onClick={() => handlePeopleChange(people - 1)}>&times;</Button>}
              </div>
            ))}
            <div className="flex justify-between text-sm font-bold border-t border-slate-200 pt-2">
              <span>Total</span>
              <span className={Math.abs(totalAssigned - total) < 0.01 ? "text-green-600" : "text-amber-600"}>{formatCurrency(totalAssigned)} / {formatCurrency(total)}</span>
            </div>
          </div>
        )}

        {!canComplete && (mode === "items" || mode === "amount") && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 text-sm text-amber-700 mb-4">
            {!allItemsAssigned ? "Assign all items to proceed." : `Total must equal ${formatCurrency(total)}. Currently ${formatCurrency(totalAssigned)}.`}
          </div>
        )}
    </Modal>
  );
}
