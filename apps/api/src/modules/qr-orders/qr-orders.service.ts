import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";

@Injectable()
export class QrOrdersService {
  constructor(private prisma: PrismaService) {}

  findAll(tenantId: string) {
    return this.prisma.qrOrder.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
    });
  }

  async findOne(id: string, tenantId: string) {
    const order = await this.prisma.qrOrder.findFirst({
      where: { id, tenantId },
    });
    if (!order) throw new NotFoundException("QR order not found");
    return order;
  }

  async updateStatus(id: string, tenantId: string, status: string) {
    await this.findOne(id, tenantId);
    return this.prisma.qrOrder.update({
      where: { id },
      data: { status },
    });
  }
}
