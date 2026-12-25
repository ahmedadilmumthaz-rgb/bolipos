import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { generateUniqueOutletCode, seedOutletSettings } from "../../common/outlet.util";

const DEFAULT_MAX_OUTLETS = 1;

@Injectable()
export class OutletsService {
  constructor(private prisma: PrismaService) {}

  async findAll(tenantId: string) {
    return this.prisma.outlet.findMany({
      where: { tenantId },
      orderBy: { name: "asc" },
    });
  }

  async findOne(id: string, tenantId: string) {
    const outlet = await this.prisma.outlet.findFirst({ where: { id, tenantId } });
    if (!outlet) throw new NotFoundException("Outlet not found");
    return outlet;
  }

  async create(tenantId: string, data: { name: string; type?: string; address?: string; phone?: string }) {
    return this.prisma.$transaction(async (tx) => {
      // Enforce per-tier outlet limit
      const tenant = await tx.tenant.findUnique({
        where: { id: tenantId },
        include: { assignedPlan: { select: { maxOutlets: true } } },
      });
      const maxOutlets = tenant?.assignedPlan?.maxOutlets ?? DEFAULT_MAX_OUTLETS;
      const existingCount = await tx.outlet.count({ where: { tenantId } });
      if (existingCount >= maxOutlets) {
        throw new BadRequestException(`Outlet limit reached (${maxOutlets}). Upgrade your plan to add more outlets.`);
      }
      const outlet = await tx.outlet.create({
        data: { ...data, tenantId, type: data.type || "retail", code: await generateUniqueOutletCode(tx) },
      });
      await seedOutletSettings(tx, outlet.id, tenantId);
      return outlet;
    });
  }

  async update(id: string, tenantId: string, data: { name?: string; type?: string; address?: string; phone?: string; settings?: string; isActive?: boolean }) {
    await this.findOne(id, tenantId);
    return this.prisma.outlet.update({
      where: { id },
      data,
    });
  }

  async remove(id: string, tenantId: string) {
    await this.findOne(id, tenantId);
    return this.prisma.outlet.delete({ where: { id } });
  }
}
