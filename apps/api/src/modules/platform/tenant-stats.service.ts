import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";

@Injectable()
export class TenantStatsService {
  constructor(private prisma: PrismaService) {}

  async getCounts(tenantId: string) {
    const [users, outlets, products, customers, sales] = await Promise.all([
      this.prisma.user.count({ where: { tenantId } }),
      this.prisma.outlet.count({ where: { tenantId } }),
      this.prisma.product.count({ where: { tenantId } }),
      this.prisma.customer.count({ where: { tenantId } }),
      this.prisma.sale.count({ where: { tenantId } }),
    ]);
    return { users, outlets, products, customers, sales };
  }
}
