import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { CreateSupplierDto } from "./dto/create-supplier.dto";
import { UpdateSupplierDto } from "./dto/update-supplier.dto";

@Injectable()
export class SuppliersService {
  constructor(private prisma: PrismaService) {}

  async findAll(tenantId: string) {
    return this.prisma.supplier.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
    });
  }

  async findOne(id: string, tenantId: string) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, tenantId },
    });
    if (!supplier) throw new NotFoundException("Supplier not found");
    return supplier;
  }

  async create(tenantId: string, data: CreateSupplierDto) {
    return this.prisma.supplier.create({
      data: { ...data, tenantId },
    });
  }

  async update(id: string, tenantId: string, data: UpdateSupplierDto) {
    await this.findOne(id, tenantId);
    return this.prisma.supplier.update({
      where: { id },
      data,
    });
  }

  async remove(id: string, tenantId: string) {
    await this.findOne(id, tenantId);
    return this.prisma.supplier.delete({ where: { id } });
  }
}
