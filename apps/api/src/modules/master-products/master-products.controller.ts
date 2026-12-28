import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Roles, RolesGuard } from "../../common/roles.guard";
import { PrismaService } from "../../common/prisma.service";

@Controller("global-products")
@UseGuards(AuthGuard("jwt"), RolesGuard)
export class MasterProductsController {
  constructor(private prisma: PrismaService) {}

  @Get()
  async findAll(@Query("search") search?: string, @Query("skip") skip?: string, @Query("take") take?: string) {
    const where: any = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { barcode: { contains: search } },
        { sku: { contains: search, mode: "insensitive" } },
        { brand: { contains: search, mode: "insensitive" } },
        { category: { contains: search, mode: "insensitive" } },
        { unit: { contains: search, mode: "insensitive" } },
        { tags: { contains: search, mode: "insensitive" } },
      ];
    }
    const [data, total] = await Promise.all([
      this.prisma.masterProduct.findMany({
        where,
        orderBy: { name: "asc" },
        skip: skip ? parseInt(skip, 10) : 0,
        take: take ? parseInt(take, 10) : 200,
      }),
      this.prisma.masterProduct.count({ where }),
    ]);
    return { data, total };
  }

  @Get("barcode/:barcode")
  findByBarcode(@Param("barcode") barcode: string) {
    return this.prisma.masterProduct.findUnique({
      where: { barcode },
    });
  }

  @Get(":id")
  findOne(@Param("id") id: string) {
    return this.prisma.masterProduct.findUnique({ where: { id } });
  }

  // The global catalogue is curated by platform admins only. Tenant users may
  // read/lookup products but must never create, edit or delete them.
  @Post()
  @Roles("platform_admin")
  create(@Body() body: any) {
    const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...data } = body || {};
    return this.prisma.masterProduct.create({ data });
  }

  @Put(":id")
  @Roles("platform_admin")
  update(@Param("id") id: string, @Body() body: any) {
    const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...data } = body || {};
    return this.prisma.masterProduct.update({ where: { id }, data });
  }

  @Delete(":id")
  @Roles("platform_admin")
  delete(@Param("id") id: string) {
    return this.prisma.masterProduct.delete({ where: { id } });
  }
}
