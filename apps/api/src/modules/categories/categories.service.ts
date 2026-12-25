import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";

@Injectable()
export class CategoriesService {
  constructor(private prisma: PrismaService) {}

  async findAll(tenantId: string) {
    return this.prisma.category.findMany({
      where: { tenantId },
      orderBy: { sortOrder: "asc" },
      include: { _count: { select: { products: true } } },
    });
  }

  async create(tenantId: string, data: { name: string; sortOrder?: number }) {
    return this.prisma.category.create({
      data: { ...data, tenantId, sortOrder: data.sortOrder ?? 0 },
    });
  }

  async update(id: string, tenantId: string, data: { name?: string; sortOrder?: number }) {
    const cat = await this.prisma.category.findFirst({ where: { id, tenantId } });
    if (!cat) throw new NotFoundException("Category not found");
    return this.prisma.category.update({ where: { id }, data });
  }

  async remove(id: string, tenantId: string) {
    const cat = await this.prisma.category.findFirst({ where: { id, tenantId } });
    if (!cat) throw new NotFoundException("Category not found");
    return this.prisma.category.delete({ where: { id } });
  }
}
