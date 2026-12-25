import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";

@Injectable()
export class WaitersService {
  constructor(private prisma: PrismaService) {}

  async findAll(tenantId: string) {
    const waiters = await this.prisma.waiter.findMany({
      where: { tenantId },
      orderBy: { name: "asc" },
    });
    // Count tables currently assigned to each waiter (by id or name).
    const tables = await this.prisma.restaurantTable.findMany({
      where: {
        tenantId,
        OR: [
          { defaultWaiterId: { in: waiters.map((w) => w.id) } },
          { assignedWaiter: { in: waiters.map((w) => w.name) } },
        ],
      },
      select: { defaultWaiterId: true, assignedWaiter: true },
    });
    return waiters.map((w) => ({
      ...w,
      assignedTables: tables.filter(
        (t) => t.defaultWaiterId === w.id || t.assignedWaiter === w.name
      ).length,
    }));
  }

  async findOne(id: string, tenantId: string) {
    const waiter = await this.prisma.waiter.findFirst({
      where: { id, tenantId },
    });
    if (!waiter) throw new NotFoundException("Waiter not found");
    return waiter;
  }

  async create(tenantId: string, data: { name: string; email: string; phone?: string }) {
    return this.prisma.waiter.create({
      data: { ...data, tenantId },
    });
  }

  async update(id: string, tenantId: string, data: { name?: string; email?: string; phone?: string; active?: boolean }) {
    await this.findOne(id, tenantId);
    return this.prisma.waiter.update({
      where: { id },
      data,
    });
  }
}
