import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

type CheckStatus = "ok" | "warning" | "error";

export interface Check {
  id: string;
  name: string;
  status: CheckStatus;
  description: string;
  drift: number;
  metrics: { label: string; value: string }[];
  detail: { label: string; value: string; sub?: string }[];
}

function statusOf(drift: number): CheckStatus {
  const abs = Math.abs(drift);
  if (abs <= 0.009) return "ok";
  if (abs <= 100) return "warning";
  return "error";
}

function money(n: number): string {
  return `MVR ${Math.round(n).toLocaleString("en-US")}`;
}

@Injectable()
export class ReconciliationService {
  constructor(private prisma: PrismaService) {}

  async overview(tenantId: string): Promise<{ generatedAt: string; summary: { ok: number; warning: number; error: number }; checks: Check[] }> {
    const [sales, creditSales, payments, customers, creditNotes, sessions] = await Promise.all([
      this.prisma.sale.findMany({ where: { tenantId, status: "completed" }, select: { total: true, paymentMethod: true } }),
      this.prisma.sale.findMany({ where: { tenantId, status: "completed", paymentMethod: "credit" }, select: { total: true } }),
      this.prisma.customerPayment.findMany({ where: { tenantId }, select: { amount: true } }),
      this.prisma.customer.findMany({ where: { tenantId }, select: { id: true, name: true, outstandingBalance: true } }),
      this.prisma.supplierCreditNote.findMany({ where: { tenantId }, include: { applications: { select: { amountApplied: true } } } }),
      this.prisma.registerSession.findMany({ where: { tenantId } }),
    ]);

    const checks: Check[] = [];

    // ── Check 1: Sales total ─────────────────────────────
    const salesTotal = sales.reduce((s, x) => s + x.total, 0);
    const creditTotal = creditSales.reduce((s, x) => s + x.total, 0);
    const cashTotal = salesTotal - creditTotal;
    checks.push({
      id: "sales",
      name: "Sales total",
      status: "ok",
      description: "Completed sales split between cash and credit.",
      drift: 0,
      metrics: [
        { label: "Total sales", value: money(salesTotal) },
        { label: "Cash sales", value: money(cashTotal) },
        { label: "Credit sales", value: money(creditTotal) },
      ],
      detail: [],
    });

    // ── Check 2: AR — credit sales = payments + outstanding ──
    const arPayments = payments.reduce((s, x) => s + x.amount, 0);
    const arOutstanding = customers.reduce((s, c) => s + (c.outstandingBalance || 0), 0);
    const arDrift = creditTotal - arPayments - arOutstanding;
    checks.push({
      id: "ar",
      name: "Accounts receivable",
      status: statusOf(arDrift),
      description: "Credit sales should equal payments received plus outstanding balances.",
      drift: round2(arDrift),
      metrics: [
        { label: "Credit sales", value: money(creditTotal) },
        { label: "Payments received", value: money(arPayments) },
        { label: "Outstanding", value: money(arOutstanding) },
      ],
      detail: statusOf(arDrift) !== "ok"
        ? customers.filter((c) => c.outstandingBalance > 0).map((c) => ({ label: c.name, value: money(c.outstandingBalance) }))
        : [],
    });

    // ── Check 3: Supplier credits = applied + remaining ──
    const totalIssued = creditNotes.reduce((s, c) => s + c.amount, 0);
    const totalApplied = creditNotes.reduce((s, c) => s + c.applications.reduce((a, x) => a + x.amountApplied, 0), 0);
    const totalRemaining = totalIssued - totalApplied;
    const inconsistent = creditNotes
      .map((c) => {
        const applied = c.applications.reduce((a, x) => a + x.amountApplied, 0);
        const remaining = c.amount - applied;
        const problem = (c.status === "applied" && remaining > 0.009) || (c.status === "expired" && remaining > 0.009);
        return { number: c.creditNoteNumber, amount: c.amount, applied, remaining, status: c.status, problem };
      })
      .filter((c) => c.problem);
    const creditDrift = inconsistent.reduce((s, c) => s + c.remaining, 0);
    checks.push({
      id: "supplier-credits",
      name: "Supplier credits",
      status: creditNotes.length === 0 ? "ok" : inconsistent.length > 0 ? "warning" : "ok",
      description: "Each credit note should reconcile as amount = applied + remaining.",
      drift: round2(creditDrift),
      metrics: [
        { label: "Credits issued", value: money(totalIssued) },
        { label: "Applied", value: money(totalApplied) },
        { label: "Remaining", value: money(totalRemaining) },
      ],
      detail: inconsistent.map((c) => ({
        label: c.number,
        value: `${money(c.amount)} issued`,
        sub: `status "${c.status}" but ${money(c.remaining)} still remaining`,
      })),
    });

    // ── Check 4: Cash sessions = expected + variance ──
    const closed = sessions.filter((s) => !s.isOpen);
    const open = sessions.filter((s) => s.isOpen);
    const flaggedSessions = closed
      .map((s) => {
        const expected = s.expectedCash ?? 0;
        const actual = s.closingCash ?? 0;
        const variance = s.variance ?? 0;
        const consistent = Math.abs(actual - (expected + variance)) <= 0.009;
        return { id: s.id, openingCash: s.openingCash, expected, actual, variance, inconsistent: !consistent };
      })
      .filter((s) => Math.abs(s.variance) > 0.009 || s.inconsistent);
    const totalVariance = closed.reduce((s, x) => s + (x.variance || 0), 0);
    checks.push({
      id: "cash-sessions",
      name: "Cash sessions",
      status: flaggedSessions.length > 0 ? "warning" : "ok",
      description: "Closed sessions should satisfy closing cash = expected cash + variance.",
      drift: round2(totalVariance),
      metrics: [
        { label: "Open sessions", value: String(open.length) },
        { label: "Closed sessions", value: String(closed.length) },
        { label: "Total variance", value: money(totalVariance) },
      ],
      detail: flaggedSessions.map((s) => ({
        label: `Session (opening ${money(s.openingCash)})`,
        value: `variance ${money(s.variance)}`,
        sub: s.inconsistent ? "stored variance inconsistent with expected/actual" : `expected ${money(s.expected)} vs actual ${money(s.actual)}`,
      })),
    });

    const summary = {
      ok: checks.filter((c) => c.status === "ok").length,
      warning: checks.filter((c) => c.status === "warning").length,
      error: checks.filter((c) => c.status === "error").length,
    };

    return { generatedAt: new Date().toISOString(), summary, checks };
  }
}
