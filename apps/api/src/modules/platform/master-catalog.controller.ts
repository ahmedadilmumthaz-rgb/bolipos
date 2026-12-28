import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards, NotFoundException } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { PrismaService } from "../../common/prisma.service";
import { CreateMasterProductDto, UpdateMasterProductDto } from "./dto/update-tenant.dto";

@Controller("platform/master-products")
@UseGuards(AuthGuard("jwt"))
export class MasterCatalogController {
  constructor(private prisma: PrismaService) {}

  @Get()
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async findAll(@Query("search") search?: string, @Query("skip") skip?: string, @Query("take") take?: string) {
    const where: any = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { barcode: { contains: search } },
        { brand: { contains: search, mode: "insensitive" } },
      ];
    }
    const [data, total] = await Promise.all([
      this.prisma.masterProduct.findMany({
        where,
        orderBy: { name: "asc" },
        skip: parseInt(skip || "0", 10),
        take: Math.min(parseInt(take || "50", 10), 100),
      }),
      this.prisma.masterProduct.count({ where }),
    ]);
    return { data, total };
  }

  @Get(":id")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async findOne(@Param("id") id: string) {
    const product = await this.prisma.masterProduct.findUnique({ where: { id } });
    if (!product) throw new NotFoundException("Product not found");
    return product;
  }

  @Post()
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async create(@Body() body: CreateMasterProductDto) {
    return this.prisma.masterProduct.create({ data: body });
  }

  @Put(":id")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async update(@Param("id") id: string, @Body() body: UpdateMasterProductDto) {
    const existing = await this.prisma.masterProduct.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Product not found");
    return this.prisma.masterProduct.update({ where: { id }, data: body });
  }

  @Delete(":id")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async remove(@Param("id") id: string) {
    const existing = await this.prisma.masterProduct.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Product not found");
    return this.prisma.masterProduct.delete({ where: { id } });
  }
}
