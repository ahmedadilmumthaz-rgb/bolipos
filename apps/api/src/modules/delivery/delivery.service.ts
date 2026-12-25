import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import type { Insight } from "../ai-insights/ai-insights.service";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function confidenceOf(n: number): number {
  if (n <= 0) return 0;
  if (n < 10) return Math.min(40, 30 + n);
  if (n < 50) return Math.min(70, 50 + Math.round((n - 10) / 2));
  if (n < 200) return Math.min(85, 70 + Math.round((n - 50) / 10));
  return 95;
}

function priorityOf(impact: "low" | "medium" | "high", severity: "positive" | "neutral" | "warning", confidence: number, extra: number): number {
  const IMPACT = { high: 40, medium: 25, low: 10 } as const;
  const SEV = { warning: 25, positive: 15, neutral: 10 } as const;
  return Math.min(100, IMPACT[impact] + SEV[severity] + Math.round(confidence / 10) + extra);
}

const TRANSITIONS: Record<string, string[]> = {
  pending: ["assigned", "cancelled"],
  assigned: ["picked_up", "failed", "cancelled"],
  picked_up: ["out_for_delivery", "failed"],
  out_for_delivery: ["delivered", "failed", "returned"],
  delivered: ["returned"],
  failed: ["assigned", "cancelled"],
  returned: [],
  cancelled: [],
};

const STATUSES = ["pending", "assigned", "picked_up", "out_for_delivery", "delivered", "failed", "cancelled", "returned"];

@Injectable()
export class DeliveryService {
  constructor(private prisma: PrismaService) {}

  // ─── Drivers ─────────────────────────────────────────────
  async listDrivers(tenantId: string) {
    return this.prisma.driver.findMany({ where: { tenantId }, orderBy: { name: "asc" } });
  }

  async createDriver(tenantId: string, dto: { name: string; phone?: string; vehicle?: string; license?: string }) {
    if (!dto.name?.trim()) throw new BadRequestException("Driver name is required");
    return this.prisma.driver.create({ data: { tenantId, ...dto } });
  }

  async updateDriver(tenantId: string, id: string, dto: { name?: string; phone?: string; vehicle?: string; license?: string; active?: boolean }) {
    await this.findDriver(tenantId, id);
    return this.prisma.driver.update({ where: { id }, data: dto });
  }

  async deleteDriver(tenantId: string, id: string) {
    await this.findDriver(tenantId, id);
    return this.prisma.driver.delete({ where: { id } });
  }

  // ─── Orders ──────────────────────────────────────────────
  async listOrders(tenantId: string, status?: string) {
    return this.prisma.deliveryOrder.findMany({
      where: { tenantId, ...(status ? { status } : {}) },
      include: { driver: { select: { id: true, name: true, vehicle: true } }, sale: { select: { id: true, total: true } } },
      orderBy: { createdAt: "desc" },
    });
  }

  async findOrder(tenantId: string, id: string) {
    const order = await this.prisma.deliveryOrder.findFirst({
      where: { id, tenantId },
      include: { driver: { select: { id: true, name: true, vehicle: true, phone: true } }, sale: { select: { id: true, total: true } } },
    });
    if (!order) throw new NotFoundException("Delivery order not found");
    return order;
  }

  async createFromSale(tenantId: string, dto: { saleId: string; address: string; contactPerson?: string; phone?: string; note?: string }) {
    const sale = await this.prisma.sale.findFirst({
      where: { id: dto.saleId, tenantId },
      include: { items: true, customer: { select: { id: true, name: true, phone: true } } },
    });
    if (!sale) throw new NotFoundException("Sale not found");
    if (!dto.address?.trim()) throw new BadRequestException("Delivery address is required");

    const items = sale.items.map((i) => ({ name: i.productName, qty: i.quantity, price: i.unitPrice }));
    const deliveryNumber = await this.nextDeliveryNumber(tenantId);

    return this.prisma.deliveryOrder.create({
      data: {
        tenantId,
        deliveryNumber,
        saleId: sale.id,
        customerId: sale.customerId,
        customerName: sale.customer?.name || "Walk-in",
        contactPerson: dto.contactPerson || sale.customer?.name,
        phone: dto.phone || sale.customer?.phone || "",
        address: dto.address,
        items: items as any,
        total: sale.total,
        note: dto.note,
        status: "pending",
      },
      include: { driver: true },
    });
  }

  async assign(tenantId: string, id: string, driverId: string) {
    const order = await this.findOrder(tenantId, id);
    if (order.status !== "pending" && order.status !== "failed") throw new BadRequestException("Only pending or failed orders can be assigned");
    await this.findDriver(tenantId, driverId);
    return this.prisma.deliveryOrder.update({
      where: { id },
      data: { driverId, status: "assigned", assignedAt: new Date() },
      include: { driver: { select: { id: true, name: true, vehicle: true } } },
    });
  }

  async updateStatus(tenantId: string, id: string, status: string) {
    const order = await this.findOrder(tenantId, id);
    if (!STATUSES.includes(status)) throw new BadRequestException(`Invalid status: ${status}`);
    if (status === "assigned") throw new BadRequestException("Use the assign endpoint to assign a driver");
    const allowed = TRANSITIONS[order.status] || [];
    if (!allowed.includes(status)) throw new BadRequestException(`Cannot transition ${order.status} -> ${status}`);

    const timestamps: Record<string, string> = {
      picked_up: "pickedUpAt",
      out_for_delivery: "outForDeliveryAt",
      delivered: "deliveredAt",
      failed: "failedAt",
      cancelled: "cancelledAt",
      returned: "returnedAt",
    };
    const data: any = { status };
    if (timestamps[status]) data[timestamps[status]] = new Date();

    return this.prisma.deliveryOrder.update({
      where: { id },
      data,
      include: { driver: { select: { id: true, name: true } } },
    });
  }

  async addProof(tenantId: string, id: string, dto: { receiverName?: string; signature?: string; photo?: string; gpsLat?: number; gpsLng?: number }) {
    const order = await this.findOrder(tenantId, id);
    if (order.status !== "out_for_delivery") throw new BadRequestException("Proof can only be recorded for out-for-delivery orders");
    return this.prisma.deliveryOrder.update({
      where: { id },
      data: {
        status: "delivered",
        deliveredAt: new Date(),
        receiverName: dto.receiverName,
        signature: dto.signature,
        photo: dto.photo,
        gpsLat: dto.gpsLat,
        gpsLng: dto.gpsLng,
      },
      include: { driver: { select: { id: true, name: true } } },
    });
  }

  // ─── Dashboard ───────────────────────────────────────────
  async dashboard(tenantId: string) {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const [orders, drivers] = await Promise.all([
      this.prisma.deliveryOrder.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" } }),
      this.prisma.driver.findMany({ where: { tenantId } }),
    ]);

    const counts: Record<string, number> = {};
    for (const s of STATUSES) counts[s] = orders.filter((o) => o.status === s).length;

    const summary = {
      pending: counts.pending,
      assigned: counts.assigned,
      inTransit: counts.picked_up + counts.out_for_delivery,
      deliveredToday: orders.filter((o) => o.status === "delivered" && o.deliveredAt && o.deliveredAt >= todayStart).length,
      failed: counts.failed,
      total: orders.length,
    };

    const driverPerf = drivers.map((d) => {
      const mine = orders.filter((o) => o.driverId === d.id);
      const delivered = mine.filter((o) => o.status === "delivered");
      const failed = mine.filter((o) => o.status === "failed");
      const resolved = delivered.length + failed.length;
      const durations = delivered
        .filter((o) => o.assignedAt && o.deliveredAt)
        .map((o) => (o.deliveredAt!.getTime() - o.assignedAt!.getTime()) / 60000);
      const avgMinutes = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null;
      return {
        id: d.id,
        name: d.name,
        phone: d.phone,
        vehicle: d.vehicle,
        active: d.active,
        assigned: mine.length,
        delivered: delivered.length,
        failed: failed.length,
        inTransit: mine.filter((o) => ["assigned", "picked_up", "out_for_delivery"].includes(o.status)).length,
        successPct: resolved > 0 ? Math.round((delivered.length / resolved) * 100) : null,
        avgMinutes,
      };
    });

    const insights = this.buildInsights(orders, driverPerf, now);

    return {
      generatedAt: now.toISOString(),
      summary,
      statusCounts: counts,
      drivers: driverPerf,
      insights,
    };
  }

  private buildInsights(orders: any[], drivers: any[], now: Date): Insight[] {
    const insights: Insight[] = [];
    const cat = "operations" as const;

    // 1. Delayed deliveries (out-for-delivery beyond threshold)
    const delayed = orders.filter((o) => o.status === "out_for_delivery" && o.outForDeliveryAt && now.getTime() - o.outForDeliveryAt.getTime() > 90 * 60000);
    if (delayed.length > 0) {
      insights.push({
        id: "delivery-delayed",
        type: "delivery",
        category: cat,
        severity: "warning",
        title: `${delayed.length} deliver${delayed.length !== 1 ? "ies" : "y"} exceeding expected time`,
        body: `These orders have been out for delivery more than 90 minutes.`,
        confidence: confidenceOf(delayed.length * 2),
        impact: delayed.length >= 5 ? "high" : "medium",
        priority: priorityOf(delayed.length >= 5 ? "high" : "medium", "warning", confidenceOf(delayed.length), 20),
        recommendation: "Follow up with drivers and notify customers of the delay.",
        basis: `out_for_delivery orders with outForDeliveryAt older than 90 minutes`,
        items: delayed.slice(0, 5).map((o) => ({ label: o.customerName, value: `${Math.round((now.getTime() - o.outForDeliveryAt.getTime()) / 60000)}m`, sub: o.address })),
      });
    }

    // 2. Driver risk (high failure rate)
    const risky = drivers.filter((d) => d.successPct != null && d.delivered + d.failed >= 3 && d.successPct < 80);
    if (risky.length > 0) {
      const worst = [...risky].sort((a, b) => a.successPct - b.successPct)[0];
      insights.push({
        id: "delivery-driver-risk",
        type: "delivery",
        category: cat,
        severity: "warning",
        title: `${worst.name} has a ${worst.successPct}% success rate`,
        body: `${worst.delivered} delivered vs ${worst.failed} failed across ${worst.assigned} assigned deliveries.`,
        confidence: confidenceOf(worst.delivered + worst.failed),
        impact: "medium",
        priority: priorityOf("medium", "warning", confidenceOf(worst.delivered + worst.failed), 15),
        recommendation: "Review this driver's routes and consider additional training.",
        risk: "High failure rates erode customer trust and raise redelivery costs.",
        basis: `failure rate = failed ÷ (delivered + failed)`,
        items: risky.slice(0, 5).map((d) => ({ label: d.name, value: `${d.successPct}%`, sub: `${d.delivered} delivered / ${d.failed} failed` })),
      });
    }

    // 3. Route concentration
    const delivered = orders.filter((o) => o.status === "delivered");
    if (delivered.length >= 3) {
      const byArea = new Map<string, number>();
      for (const o of delivered) {
        const parts = (o.address || "").split(",").map((s: string) => s.trim()).filter(Boolean);
        const area = parts.length > 1 ? parts[parts.length - 1] : o.address || "Unknown";
        byArea.set(area, (byArea.get(area) || 0) + 1);
      }
      const sorted = [...byArea.entries()].sort((a, b) => b[1] - a[1]);
      const top = sorted[0];
      const share = delivered.length > 0 ? Math.round((top[1] / delivered.length) * 100) : 0;
      if (share >= 30) {
        insights.push({
          id: "delivery-route-concentration",
          type: "delivery",
          category: cat,
          severity: "neutral",
          title: `${share}% of deliveries go to ${top[0]}`,
          body: `${top[1]} of ${delivered.length} completed deliveries target this area.`,
          confidence: confidenceOf(delivered.length),
          impact: share >= 60 ? "medium" : "low",
          priority: priorityOf("low", "neutral", confidenceOf(delivered.length), 5),
          recommendation: "Consider a dedicated driver or consolidated runs for this area.",
          basis: `share of delivered orders grouped by destination area`,
          items: sorted.slice(0, 4).map(([area, n]) => ({ label: area, value: `${Math.round((n / delivered.length) * 100)}%`, sub: `${n} deliveries` })),
        });
      }
    }

    // 4. Peak delivery hours
    if (delivered.length >= 3) {
      const byHour = new Map<number, number>();
      for (const o of delivered) {
        if (!o.deliveredAt) continue;
        const h = new Date(o.deliveredAt).getHours();
        byHour.set(h, (byHour.get(h) || 0) + 1);
      }
      const peak = [...byHour.entries()].sort((a, b) => b[1] - a[1])[0];
      if (peak && peak[1] >= 2) {
        const fmt = (h: number) => `${String(h).padStart(2, "0")}:00`;
        insights.push({
          id: "delivery-peak-hours",
          type: "delivery",
          category: cat,
          severity: "neutral",
          title: `Peak delivery window: ${fmt(peak[0])}–${fmt((peak[0] + 1) % 24)}`,
          body: `Most deliveries complete between ${fmt(peak[0])} and ${fmt((peak[0] + 1) % 24)} (${peak[1]} deliveries).`,
          confidence: confidenceOf(delivered.length),
          impact: "low",
          priority: priorityOf("low", "neutral", confidenceOf(delivered.length), 3),
          recommendation: "Schedule more drivers around peak hours.",
          basis: `delivered orders binned by hour of day`,
          metrics: [...byHour.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([h, n]) => ({ label: fmt(h), value: `${n}` })),
        });
      }
    }

    insights.sort((a, b) => (b.priority || 0) - (a.priority || 0));
    return insights;
  }

  private async findDriver(tenantId: string, id: string) {
    const d = await this.prisma.driver.findFirst({ where: { id, tenantId } });
    if (!d) throw new NotFoundException("Driver not found");
    return d;
  }

  private async nextDeliveryNumber(tenantId: string): Promise<string> {
    const count = await this.prisma.deliveryOrder.count({ where: { tenantId } });
    return `DO-${String(count + 1).padStart(5, "0")}`;
  }
}
