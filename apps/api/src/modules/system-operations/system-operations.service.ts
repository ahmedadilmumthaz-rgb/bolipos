import { Injectable, OnModuleInit } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { MailService } from "../../common/mail.service";

@Injectable()
export class SystemOperationsService implements OnModuleInit {
  constructor(private prisma: PrismaService, private mailService: MailService) {}

  onModuleInit() {
    setTimeout(() => this.runMaintenance().catch((e) => console.error("startup maintenance failed:", e.message)), 30000);
    setInterval(() => this.runMaintenance().catch((e) => console.error("maintenance failed:", e.message)), 3600000);
  }

  async health() {
    let db = "connected";
    let missingColumns: string[] = [];
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      const requiredColumns: [string, string][] = [
        ["MasterProduct", "type"], ["MasterProduct", "unit"], ["MasterProduct", "tags"],
        ["Product", "isWeighted"],
        ["ProductUnit", "price"], ["ProductUnit", "barcode"],
        ["SaleItem", "unitName"], ["SaleItem", "unitScale"],
      ];
      const rows = await this.prisma.$queryRaw<{ table_name: string; column_name: string }[]>`
        SELECT table_name, column_name
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND (
            (table_name = 'MasterProduct' AND column_name IN ('type','unit','tags'))
            OR (table_name = 'Product' AND column_name = 'isWeighted')
            OR (table_name = 'ProductUnit' AND column_name IN ('price','barcode'))
            OR (table_name = 'SaleItem' AND column_name IN ('unitName','unitScale'))
          )`;
      const present = new Set(rows.map((r) => `${r.table_name}.${r.column_name}`));
      missingColumns = requiredColumns.filter(([t, c]) => !present.has(`${t}.${c}`)).map(([t, c]) => `${t}.${c}`);
      const tables = await this.prisma.$queryRaw<{ table_name: string }[]>`
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = current_schema() AND table_name = 'MasterProductSubmission'`;
      if (!tables.some((t) => t.table_name === "MasterProductSubmission")) missingColumns.push("table MasterProductSubmission");
    } catch {
      db = "error";
    }
    const schemaOk = db === "connected" && missingColumns.length === 0;
    const mem = process.memoryUsage();
    return {
      status: db === "connected" && schemaOk ? "ok" : "degraded",
      db,
      schema: db === "connected"
        ? { status: schemaOk ? "ok" : "out_of_date", missingColumns }
        : { status: "unknown" },
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      memory: { rssMB: Math.round(mem.rss / 1048576), heapUsedMB: Math.round(mem.heapUsed / 1048576) },
    };
  }

  async runMaintenance() {
    const now = new Date();

    const expiredTrials = await this.prisma.tenant.updateMany({
      where: { status: "trial", expiryDate: { lt: now } },
      data: { status: "expired" },
    });

    const expiredSubs = await this.prisma.subscription.updateMany({
      where: { status: "active", expiryDate: { lt: now } },
      data: { status: "expired" },
    });

    const expiredSubTenants = await this.prisma.subscription.findMany({
      where: { status: "expired", expiryDate: { lt: now } },
      select: { tenantId: true },
    });
    if (expiredSubTenants.length > 0) {
      await this.prisma.tenant.updateMany({
        where: { id: { in: expiredSubTenants.map((s) => s.tenantId) }, status: "active" },
        data: { status: "expired" },
      });
    }

    // Trial-expiring reminders (within 7 days)
    const in7 = new Date(now.getTime() + 7 * 86400000);
    const expiring = await this.prisma.tenant.findMany({
      where: { status: "trial", expiryDate: { gte: now, lte: in7 } },
      select: {
        id: true,
        expiryDate: true,
        users: { where: { role: { in: ["owner", "administrator"] } }, select: { email: true, name: true } },
      },
    });
    let reminders = 0;
    for (const t of expiring) {
      const owner = t.users[0];
      if (!owner) continue;
      await this.mailService.sendPlatformTemplate("trial-expiring", owner.email, {
        name: owner.name,
        daysLeft: Math.max(1, Math.ceil((t.expiryDate!.getTime() - now.getTime()) / 86400000)),
        billingUrl: `${process.env.FRONTEND_URL || "http://localhost:4177"}/billing`,
      }).catch(() => {});
      reminders++;
    }

    return { expiredTrials: expiredTrials.count, expiredSubs: expiredSubs.count, reminders, timestamp: now.toISOString() };
  }

  async overview() {
    const [health, tenants, subscriptions, activeSubs, lastBackup] = await Promise.all([
      this.health(),
      this.prisma.tenant.groupBy({ by: ["status"], _count: true }),
      this.prisma.subscription.groupBy({ by: ["status"], _count: true }),
      this.prisma.subscription.findMany({ where: { status: "active" }, select: { amount: true } }),
      this.prisma.backupJob.findFirst({ orderBy: { createdAt: "desc" } }),
    ]);
    const mrr = activeSubs.reduce((s, x) => s + x.amount, 0);
    const tenantCounts = Object.fromEntries(tenants.map((t) => [t.status, t._count]));
    const subCounts = Object.fromEntries(subscriptions.map((s) => [s.status, s._count]));
    return {
      health,
      tenants: { total: tenants.reduce((s, t) => s + t._count, 0), ...tenantCounts },
      subscriptions: { ...subCounts, mrr },
      lastBackup: lastBackup ? { id: lastBackup.id, status: lastBackup.status, validationStatus: lastBackup.validationStatus, createdAt: lastBackup.createdAt } : null,
    };
  }
}
