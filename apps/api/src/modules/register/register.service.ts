import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { getSettingsForContext } from "../../common/outlet.util";
import { EventsGateway } from "../../common/events.gateway";

const DEFAULT_DENOMINATIONS = [1000, 500, 100, 50, 20, 10, 5, 2, 1, 0.50, 0.25];

@Injectable()
export class RegisterService {
  constructor(
    private prisma: PrismaService,
    private events: EventsGateway
  ) {}

  private calcFromDenominations(denoms: Record<string, number>): number {
    return Object.entries(denoms).reduce(
      (sum, [val, count]) => sum + parseFloat(val) * count,
      0
    );
  }

  async getDenominations(tenantId: string, outletId?: string | null): Promise<number[]> {
    const settings = await getSettingsForContext(this.prisma, tenantId, outletId);
    if (settings?.denominations) {
      try {
        return JSON.parse(settings.denominations) as number[];
      } catch { /* fall through */ }
    }
    return DEFAULT_DENOMINATIONS;
  }

  async getStatus(tenantId: string, outletId?: string | null) {
    const session = await this.prisma.registerSession.findFirst({
      where: { tenantId, isOpen: true, ...(outletId ? { outletId } : {}) },
      include: { events: { orderBy: { createdAt: "desc" }, take: 20 } },
      orderBy: { openedAt: "desc" },
    });
    return { isOpen: !!session, session: session || null };
  }

  async getHistory(tenantId: string, outletId?: string | null) {
    return this.prisma.registerSession.findMany({
      where: { tenantId, ...(outletId ? { outletId } : {}) },
      include: { events: { orderBy: { createdAt: "desc" } } },
      orderBy: { openedAt: "desc" },
      take: 50,
    });
  }

  async open(
    tenantId: string,
    outletId: string | undefined,
    userId: string,
    openingCash?: number,
    openingDenominations?: Record<string, number>
  ) {
    await this.prisma.registerSession.updateMany({
      where: { tenantId, isOpen: true, ...(outletId ? { outletId } : {}) },
      data: { isOpen: false, closedAt: new Date() },
    });

    const cash = openingDenominations
      ? this.calcFromDenominations(openingDenominations)
      : (openingCash ?? 0);

    const session = await this.prisma.registerSession.create({
      data: {
        tenantId,
        outletId,
        userId,
        isOpen: true,
        openingCash: cash,
        currentCash: cash,
        openingDenominations: openingDenominations
          ? JSON.stringify(openingDenominations)
          : undefined,
      },
    });

    this.events.emitToTenant(tenantId, "register:updated", session);
    return session;
  }

  async close(
    tenantId: string,
    outletId: string | null | undefined,
    userId: string,
    closingDenominations: Record<string, number>,
    notes?: string
  ) {
    const session = await this.prisma.registerSession.findFirst({
      where: { tenantId, isOpen: true, ...(outletId ? { outletId } : {}) },
      include: { events: true, sales: { where: { status: "completed" } } },
    });
    if (!session) throw new NotFoundException("No open register session");

    const totalDrops = session.events
      .filter((e) => e.type === "drop")
      .reduce((s, e) => s + e.amount, 0);
    const totalPickups = session.events
      .filter((e) => e.type === "pickup")
      .reduce((s, e) => s + e.amount, 0);
    const totalPettyCash = session.events
      .filter((e) => e.type === "petty_cash" || e.type === "expense")
      .reduce((s, e) => s + e.amount, 0);
    const totalCashSales = session.events
      .filter((e) => e.type === "cash_sale")
      .reduce((s, e) => s + e.amount, 0);

    const expectedCash = session.openingCash + totalCashSales + totalPickups - totalDrops - totalPettyCash;
    const closingCash = this.calcFromDenominations(closingDenominations);
    const variance = closingCash - expectedCash;

    const updated = await this.prisma.registerSession.update({
      where: { id: session.id },
      data: {
        isOpen: false,
        closedAt: new Date(),
        closedBy: userId,
        closingCash,
        closingDenominations: JSON.stringify(closingDenominations),
        expectedCash,
        variance,
        notes: notes || undefined,
      },
    });

    this.events.emitToTenant(tenantId, "register:updated", { ...updated, isOpen: false });
    return updated;
  }

  async addEvent(
    tenantId: string,
    sessionId: string,
    type: string,
    amount: number,
    reason: string | undefined,
    userId: string | undefined
  ) {
    const session = await this.prisma.registerSession.findFirst({
      where: { id: sessionId, tenantId, isOpen: true },
    });
    if (!session) throw new NotFoundException("Open register session not found");

    const event = await this.prisma.cashEvent.create({
      data: { sessionId, tenantId, type, amount, reason, createdBy: userId },
    });

    const amountChange = type === "pickup" || type === "cash_sale" ? amount : -amount;
    const updated = await this.prisma.registerSession.update({
      where: { id: sessionId },
      data: { currentCash: { increment: amountChange } },
    });

    this.events.emitToTenant(tenantId, "register:updated", updated);
    return event;
  }

  async recordCashSale(tenantId: string, saleId: string, amount: number, outletId?: string | null) {
    const session = await this.prisma.registerSession.findFirst({
      where: { tenantId, isOpen: true, ...(outletId ? { outletId } : {}) },
    });
    if (!session) throw new BadRequestException("Register must be open for cash payments");

    await this.prisma.cashEvent.create({
      data: {
        sessionId: session.id,
        tenantId,
        type: "cash_sale",
        amount,
        reason: `Sale #${saleId.slice(0, 8).toUpperCase()}`,
      },
    });

    await this.prisma.registerSession.update({
      where: { id: session.id },
      data: { currentCash: { increment: amount } },
    });

    await this.prisma.sale.update({
      where: { id: saleId },
      data: { sessionId: session.id },
    });

    const updated = await this.prisma.registerSession.findUnique({
      where: { id: session.id },
    });
    this.events.emitToTenant(tenantId, "register:updated", updated);
  }

  async reverseCashSale(tenantId: string, saleId: string, amount: number, reason: string, outletId?: string | null) {
    const session = await this.prisma.registerSession.findFirst({
      where: { tenantId, isOpen: true, ...(outletId ? { outletId } : {}) },
    });
    if (!session) return;

    await this.prisma.cashEvent.create({
      data: {
        sessionId: session.id,
        tenantId,
        type: "cash_sale",
        amount: -amount,
        reason: `[${reason}] Sale #${saleId.slice(0, 8).toUpperCase()}`,
      },
    });

    await this.prisma.registerSession.update({
      where: { id: session.id },
      data: { currentCash: { decrement: amount } },
    });

    const updated = await this.prisma.registerSession.findUnique({
      where: { id: session.id },
    });
    this.events.emitToTenant(tenantId, "register:updated", updated);
  }

  async getSession(tenantId: string, sessionId: string) {
    const session = await this.prisma.registerSession.findFirst({
      where: { id: sessionId, tenantId },
      include: {
        events: { orderBy: { createdAt: "desc" } },
        sales: {
          where: { status: "completed" },
          select: { id: true, total: true, paymentMethod: true, createdAt: true, receiptSlug: true },
          orderBy: { createdAt: "desc" },
          take: 100,
        },
      },
    });
    if (!session) throw new NotFoundException("Session not found");
    return session;
  }

  async getEvents(tenantId: string, sessionId: string) {
    return this.prisma.cashEvent.findMany({
      where: { sessionId, tenantId },
      orderBy: { createdAt: "desc" },
    });
  }
}
