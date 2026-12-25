"use client";

import { useEffect, useState } from "react";
import {BookOpen} from "lucide-react";

import {api} from "@/lib/api";
import {formatCurrency} from "@/lib/currency";
import {useToast} from "@/components/Toast";
import {
  Button, Card, CardBody, CardTitle, Badge, Input, Select, Tabs, EmptyState, LoadingText,
  Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td,
} from "@/components/ui";

interface Account {
  id: string;
  code: string;
  name: string;
  type: string;
  parentId?: string;
  children: Account[];
  isActive: boolean;
}

interface JournalEntry {
  id: string;
  date: string;
  description: string;
  reference?: string;
  approved: boolean;
  lines: {
    id: string;
    accountId: string;
    description?: string;
    debit: number;
    credit: number;
    account: { code: string; name: string };
  }[];
}

interface ReportData {
  income: { account: Account; amount: number }[];
  expenses: { account: Account; amount: number }[];
  totalIncome: number;
  totalExpenses: number;
  netProfit: number;
}

interface BalanceSheetData {
  assets: { account: Account; balance: number }[];
  liabilities: { account: Account; balance: number }[];
  equity: { account: Account; balance: number }[];
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
}

type Tab = "accounts" | "journal" | "reports";

const ACCOUNT_TYPES = ["asset", "liability", "equity", "income", "expense"];

const defaultLine = { accountId: "", description: "", debit: 0, credit: 0 };

export default function AccountingPage() {
  const {toast} = useToast();
  const [tab, setTab] = useState<Tab>("accounts");

  // Accounts
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountSearch, setAccountSearch] = useState("");
  const [showAccountForm, setShowAccountForm] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [accountForm, setAccountForm] = useState({
    code: "",
    name: "",
    type: "income",
    parentId: "",
  });

  // Journal
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [showJournalForm, setShowJournalForm] = useState(false);
  const [journalForm, setJournalForm] = useState({
    date: new Date().toISOString().split("T")[0],
    description: "",
    reference: "",
    lines: [{ ...defaultLine }],
  });

  // Reports
  const [reportPeriod, setReportPeriod] = useState("month");
  const [incomeData, setIncomeData] = useState<ReportData | null>(null);
  const [balanceData, setBalanceData] = useState<BalanceSheetData | null>(null);

  const fetchAccounts = () =>
    api.get<Account[]>("/accounts").then(setAccounts);
  const fetchEntries = () =>
    api.get<JournalEntry[]>("/journal-entries").then(setEntries);

  const fetchReports = () => {
    const now = new Date();
    let from: string;
    if (reportPeriod === "month") {
      from = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    } else {
      from = new Date(now.getFullYear(), 0, 1).toISOString();
    }
    const to = now.toISOString();
    api
      .get<ReportData>(
        `/reports/income-statement?from=${from}&to=${to}`
      )
      .then(setIncomeData);
    api.get<BalanceSheetData>("/reports/balance-sheet").then(setBalanceData);
  };

  useEffect(() => {
    fetchAccounts();
    fetchEntries();
  }, []);

  useEffect(() => { fetchReports(); }, [reportPeriod]);

  // Account CRUD
  const handleSaveAccount = async () => {
    if (!accountForm.code || !accountForm.name) return;
    try {
      if (editingAccount) {
        await api.put(`/accounts/${editingAccount.id}`, {
          ...accountForm,
          parentId: accountForm.parentId || undefined,
        });
        toast("Account updated!", "success");
      } else {
        await api.post("/accounts", {
          ...accountForm,
          parentId: accountForm.parentId || undefined,
        });
        toast("Account created!", "success");
      }
      await fetchAccounts();
      setShowAccountForm(false);
      setEditingAccount(null);
      setAccountForm({ code: "", name: "", type: "income", parentId: "" });
    } catch (err) {
      console.error(err);
      toast("Failed to save account", "error");
    }
  };

  const openEditAccount = (account: Account) => {
    setEditingAccount(account);
    setAccountForm({
      code: account.code,
      name: account.name,
      type: account.type,
      parentId: account.parentId || "",
    });
    setShowAccountForm(true);
  };

  const handleDeleteAccount = async (id: string) => {
    if (!confirm("Delete this account?")) return;
    try {
      await api.delete(`/accounts/${id}`);
      await fetchAccounts();
      toast("Account deleted!", "success");
    } catch (err) {
      console.error(err);
      toast("Failed to delete account", "error");
    }
  };

  // Journal CRUD
  const addJournalLine = () =>
    setJournalForm((f) => ({
      ...f,
      lines: [...f.lines, { ...defaultLine }],
    }));
  const removeJournalLine = (idx: number) =>
    setJournalForm((f) => ({
      ...f,
      lines: f.lines.filter((_, i) => i !== idx),
    }));
  const updateJournalLine = (
    idx: number,
    field: string,
    value: string | number
  ) =>
    setJournalForm((f) => ({
      ...f,
      lines: f.lines.map((l, i) =>
        i === idx ? { ...l, [field]: value } : l
      ),
    }));

  const handleSaveJournal = async () => {
    if (!journalForm.description || journalForm.lines.length < 2) return;
    try {
      await api.post("/journal-entries", {
        ...journalForm,
        date: new Date(journalForm.date),
        reference: journalForm.reference || undefined,
        lines: journalForm.lines.map((l) => ({
          accountId: l.accountId,
          description: l.description || undefined,
          debit: l.debit || 0,
          credit: l.credit || 0,
        })),
      });
      await fetchEntries();
      setShowJournalForm(false);
      setJournalForm({
        date: new Date().toISOString().split("T")[0],
        description: "",
        reference: "",
        lines: [{ ...defaultLine }],
      });
      toast("Journal entry created!", "success");
    } catch (err: any) {
      toast(err.message || "Failed to create entry", "error");
    }
  };

  const renderAccountTree = (nodes: Account[], depth = 0) =>
    nodes.map((node) => (
      <div key={node.id}>
        <div
          className={`flex items-center justify-between py-2 ${
            depth > 0 ? "ml-6" : ""
          }`}
        >
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono text-slate-400 w-16">
              {node.code}
            </span>
            <span className="font-medium">{node.name}</span>
            <Badge variant={
              node.type === "income"
                ? "success"
                : node.type === "expense"
                ? "danger"
                : node.type === "asset"
                ? "info"
                : node.type === "liability"
                ? "warning"
                : "primary"
            }>
              {node.type}
            </Badge>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" size="xs" className="text-sales hover:text-sales" onClick={() => openEditAccount(node)}>Edit</Button>
            <Button variant="ghost" size="xs" className="text-red-500 hover:text-red-700" onClick={() => handleDeleteAccount(node.id)}>Delete</Button>
          </div>
        </div>
        {node.children && renderAccountTree(node.children, depth + 1)}
      </div>
    ));

  const debitTotal = journalForm.lines.reduce((s, l) => s + (l.debit || 0), 0);
  const creditTotal = journalForm.lines.reduce(
    (s, l) => s + (l.credit || 0),
    0
  );
  const balanced = Math.abs(debitTotal - creditTotal) < 0.01;

  return (
    <div className="space-y-6">
      <div className="page-header">
        <h2 className="page-title">Accounting</h2>
        <Tabs
          tabs={[
            { key: "accounts", label: "Chart of Accounts" },
            { key: "journal", label: "Journal Entries" },
            { key: "reports", label: "Reports" },
          ]}
          active={tab}
          onChange={(k) => setTab(k as Tab)}
        />
      </div>

      {/* ─── Chart of Accounts Tab ─── */}
      {tab === "accounts" && (
        <div>
          <Button onClick={() => setShowAccountForm(true)} className="mb-4">+ New Account</Button>

          {showAccountForm && (
            <Card className="mb-6">
              <CardBody>
              <h3 className="font-bold mb-4">{editingAccount ? "Edit Account" : "New Account"}</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-sm text-slate-500">Code</label>
                  <Input
                    value={accountForm.code}
                    onChange={(e) =>
                      setAccountForm({ ...accountForm, code: e.target.value })
                    }
                    placeholder="e.g. 1100"
                    className="mt-1"
                  />
                </div>
                <div>
                  <label className="text-sm text-slate-500">Name</label>
                  <Input
                    value={accountForm.name}
                    onChange={(e) =>
                      setAccountForm({ ...accountForm, name: e.target.value })
                    }
                    placeholder="e.g. Cash"
                    className="mt-1"
                  />
                </div>
                <div>
                  <label className="text-sm text-slate-500">Type</label>
                  <Select
                    value={accountForm.type}
                    onChange={(e) =>
                      setAccountForm({ ...accountForm, type: e.target.value })
                    }
                    className="mt-1"
                  >
                    {ACCOUNT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t.charAt(0).toUpperCase() + t.slice(1)}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="text-sm text-slate-500">
                    Parent Account (optional)
                  </label>
                  <Select
                    value={accountForm.parentId}
                    onChange={(e) =>
                      setAccountForm({
                        ...accountForm,
                        parentId: e.target.value,
                      })
                    }
                    className="mt-1"
                  >
                    <option value="">None (top-level)</option>
                    {accounts.flatMap((a) =>
                      [a, ...(a.children || [])].map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} - {c.name}
                        </option>
                      ))
                    )}
                  </Select>
                </div>
              </div>
              <div className="flex gap-2 mt-4">
                <Button
                  onClick={handleSaveAccount}
                  disabled={!accountForm.code || !accountForm.name}
                >
                  Save
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => setShowAccountForm(false)}
                >
                  Cancel
                </Button>
              </div>
              </CardBody>
            </Card>
          )}

          <Card>
            <CardBody>
            <Input type="text" placeholder="Search accounts..." value={accountSearch} onChange={(e) => setAccountSearch(e.target.value)}
            className="max-w-md mb-4" />
          {accounts.length === 0 ? (
              <EmptyState icon={<BookOpen className="w-8 h-8" />} title="No accounts yet" description="Create your first account to build your chart of accounts." />
            ) : (
              renderAccountTree(
                accountSearch
                  ? accounts.filter((a) => a.name.toLowerCase().includes(accountSearch.toLowerCase()) || a.code.includes(accountSearch))
                  : accounts
              )
            )}
            </CardBody>
          </Card>
        </div>
      )}

      {/* ─── Journal Entries Tab ─── */}
      {tab === "journal" && (
        <div>
          <Button onClick={() => setShowJournalForm(true)} className="mb-4">+ New Entry</Button>

          {showJournalForm && (
            <Card className="mb-6">
              <CardBody>
              <h3 className="font-bold mb-4">New Journal Entry</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                <div>
                  <label className="text-sm text-slate-500">Date</label>
                  <Input
                    type="date"
                    value={journalForm.date}
                    onChange={(e) =>
                      setJournalForm({ ...journalForm, date: e.target.value })
                    }
                    className="mt-1"
                  />
                </div>
                <div>
                  <label className="text-sm text-slate-500">Description</label>
                  <Input
                    value={journalForm.description}
                    onChange={(e) =>
                      setJournalForm({
                        ...journalForm,
                        description: e.target.value,
                      })
                    }
                    placeholder="e.g. Sales revenue"
                    className="mt-1"
                  />
                </div>
                <div>
                  <label className="text-sm text-slate-500">
                    Reference (optional)
                  </label>
                  <Input
                    value={journalForm.reference}
                    onChange={(e) =>
                      setJournalForm({
                        ...journalForm,
                        reference: e.target.value,
                      })
                    }
                    placeholder="e.g. INV-001"
                    className="mt-1"
                  />
                </div>
              </div>

              <div className="space-y-2 mb-4">
                {journalForm.lines.map((line, idx) => (
                  <div
                    key={idx}
                    className="flex items-end gap-2 border-b pb-2"
                  >
                    <div className="flex-1">
                      <label className="text-xs text-slate-500">Account</label>
                      <Select
                        value={line.accountId}
                        onChange={(e) =>
                          updateJournalLine(idx, "accountId", e.target.value)
                        }
                        className="text-sm"
                      >
                        <option value="">Select account</option>
                        {accounts.flatMap((a) =>
                          [a, ...(a.children || [])].map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.code} - {c.name}
                            </option>
                          ))
                        )}
                      </Select>
                    </div>
                    <div className="w-24">
                      <label className="text-xs text-slate-500">Debit</label>
                      <Input
                        type="number"
                        value={line.debit || ""}
                        onChange={(e) =>
                          updateJournalLine(
                            idx,
                            "debit",
                            Number(e.target.value)
                          )
                        }
                        className="text-sm"
                      />
                    </div>
                    <div className="w-24">
                      <label className="text-xs text-slate-500">Credit</label>
                      <Input
                        type="number"
                        value={line.credit || ""}
                        onChange={(e) =>
                          updateJournalLine(
                            idx,
                            "credit",
                            Number(e.target.value)
                          )
                        }
                        className="text-sm"
                      />
                    </div>
                    {journalForm.lines.length > 2 && (
                      <Button
                        variant="ghost"
                        size="xs"
                        className="text-red-500 pb-1"
                        onClick={() => removeJournalLine(idx)}
                      >
                        ✕
                      </Button>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between mb-4 text-sm">
                <Button variant="ghost" size="sm" className="text-sales font-medium" onClick={addJournalLine}>
                  + Add Line
                </Button>
                <span
                  className={
                    balanced ? "text-green-600" : "text-red-600"
                  }
                >
                  Debit: {debitTotal.toFixed(2)} | Credit:{" "}
                  {creditTotal.toFixed(2)} {balanced ? "✓" : "✗"}
                </span>
              </div>

              <div className="flex gap-2">
                <Button
                  onClick={handleSaveJournal}
                  disabled={
                    !journalForm.description ||
                    journalForm.lines.length < 2 ||
                    !balanced
                  }
                >
                  Save Entry
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => setShowJournalForm(false)}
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
                    <Th>Date</Th>
                    <Th>Description</Th>
                    <Th>Reference</Th>
                    <Th>Lines</Th>
                    <Th>Status</Th>
                  </Tr>
                </THead>
                <TBody>
                  {entries.map((entry) => (
                    <Tr key={entry.id}>
                      <Td className="text-sm">
                        {new Date(entry.date).toLocaleDateString()}
                      </Td>
                      <Td className="font-medium">{entry.description}</Td>
                      <Td className="text-slate-500">
                        {entry.reference || "-"}
                      </Td>
                      <Td className="text-sm">
                        {entry.lines.map((l, i) => (
                          <div key={i} className="text-xs text-slate-600">
                            {l.account.code} {l.account.name}:{" "}
                            {l.debit > 0 && `Dr ${l.debit}`}
                            {l.credit > 0 && `Cr ${l.credit}`}
                          </div>
                        ))}
                      </Td>
                      <Td>
                        <Badge variant={entry.approved ? "success" : "pending"}>
                          {entry.approved ? "Approved" : "Pending"}
                        </Badge>
                      </Td>
                    </Tr>
                  ))}
                  {entries.length === 0 && (
                    <Tr>
                      <Td colSpan={5} className="text-center text-slate-400 py-10">
                        No journal entries yet.
                      </Td>
                    </Tr>
                  )}
                </TBody>
              </Table>
            </TableScroll>
          </TableContainer>
        </div>
      )}

      {/* ─── Reports Tab ─── */}
      {tab === "reports" && (
        <div className="space-y-6">
          <Tabs
            tabs={[
              { key: "month", label: "This Month" },
              { key: "year", label: "This Year" },
            ]}
            active={reportPeriod}
            onChange={(k) => setReportPeriod(k)}
          />

          {/* Income Statement */}
          <Card>
            <CardBody>
            <CardTitle className="text-lg mb-4">Income Statement</CardTitle>
            {incomeData ? (
              <div className="space-y-4">
                <div>
                  <p className="text-sm font-medium text-slate-500 mb-2">
                    Income
                  </p>
                  {incomeData.income.map((i) => (
                    <div
                      key={i.account.id}
                      className="flex justify-between py-1 text-sm"
                    >
                      <span>
                        {i.account.code} - {i.account.name}
                      </span>
                      <span className="font-medium">
                        {formatCurrency(i.amount)}
                      </span>
                    </div>
                  ))}
                  <div className="flex justify-between py-2 font-bold border-t mt-2">
                    <span>Total Income</span>
                    <span>{formatCurrency(incomeData.totalIncome)}</span>
                  </div>
                </div>
                <div>
                  <p className="text-sm font-medium text-slate-500 mb-2">
                    Expenses
                  </p>
                  {incomeData.expenses.map((e) => (
                    <div
                      key={e.account.id}
                      className="flex justify-between py-1 text-sm"
                    >
                      <span>
                        {e.account.code} - {e.account.name}
                      </span>
                      <span className="font-medium">
                        {formatCurrency(e.amount)}
                      </span>
                    </div>
                  ))}
                  <div className="flex justify-between py-2 font-bold border-t mt-2">
                    <span>Total Expenses</span>
                    <span>{formatCurrency(incomeData.totalExpenses)}</span>
                  </div>
                </div>
                <div className="flex justify-between py-3 border-t-2 border-slate-800 text-lg font-bold">
                  <span>
                    {incomeData.netProfit >= 0
                      ? "Net Profit"
                      : "Net Loss"}
                  </span>
                  <span
                    className={
                      incomeData.netProfit >= 0
                        ? "text-green-600"
                        : "text-red-600"
                    }
                  >
                    {formatCurrency(Math.abs(incomeData.netProfit))}
                  </span>
                </div>
              </div>
            ) : (
              <LoadingText />
            )}
            </CardBody>
          </Card>

          {/* Balance Sheet */}
          <Card>
            <CardBody>
            <CardTitle className="text-lg mb-4">Balance Sheet</CardTitle>
            {balanceData ? (
              <div className="space-y-4">
                <div>
                  <p className="text-sm font-medium text-slate-500 mb-2">
                    Assets
                  </p>
                  {balanceData.assets.map((a) => (
                    <div
                      key={a.account.id}
                      className="flex justify-between py-1 text-sm"
                    >
                      <span>
                        {a.account.code} - {a.account.name}
                      </span>
                      <span className="font-medium">
                        {formatCurrency(a.balance)}
                      </span>
                    </div>
                  ))}
                  <div className="flex justify-between py-2 font-bold border-t mt-2">
                    <span>Total Assets</span>
                    <span>{formatCurrency(balanceData.totalAssets)}</span>
                  </div>
                </div>
                <div>
                  <p className="text-sm font-medium text-slate-500 mb-2">
                    Liabilities
                  </p>
                  {balanceData.liabilities.map((l) => (
                    <div
                      key={l.account.id}
                      className="flex justify-between py-1 text-sm"
                    >
                      <span>
                        {l.account.code} - {l.account.name}
                      </span>
                      <span className="font-medium">
                        {formatCurrency(l.balance)}
                      </span>
                    </div>
                  ))}
                  <div className="flex justify-between py-2 font-bold border-t mt-2">
                    <span>Total Liabilities</span>
                    <span>
                      {formatCurrency(balanceData.totalLiabilities)}
                    </span>
                  </div>
                </div>
                <div>
                  <p className="text-sm font-medium text-slate-500 mb-2">
                    Equity
                  </p>
                  {balanceData.equity.map((e) => (
                    <div
                      key={e.account.id}
                      className="flex justify-between py-1 text-sm"
                    >
                      <span>
                        {e.account.code} - {e.account.name}
                      </span>
                      <span className="font-medium">
                        {formatCurrency(e.balance)}
                      </span>
                    </div>
                  ))}
                  <div className="flex justify-between py-2 font-bold border-t mt-2">
                    <span>Total Equity</span>
                    <span>{formatCurrency(balanceData.totalEquity)}</span>
                  </div>
                </div>
                <div className="flex justify-between py-3 border-t-2 border-slate-800 text-lg font-bold">
                  <span>
                    Liabilities + Equity
                  </span>
                  <span>
                    {formatCurrency(balanceData.totalLiabilities + balanceData.totalEquity)}
                  </span>
                </div>
              </div>
            ) : (
              <LoadingText />
            )}
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}
