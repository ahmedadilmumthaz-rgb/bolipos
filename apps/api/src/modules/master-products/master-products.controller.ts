import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions, RolesGuard } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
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
        { brand: { contains: search, mode: "insensitive" } },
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

  @Post()
  @Permissions(PERMISSIONS.CAN_MANAGE_GLOBAL_CATALOG)
  create(@Body() body: any) {
    return this.prisma.masterProduct.create({ data: body });
  }

  @Put(":id")
  @Permissions(PERMISSIONS.CAN_MANAGE_GLOBAL_CATALOG)
  update(@Param("id") id: string, @Body() body: any) {
    return this.prisma.masterProduct.update({ where: { id }, data: body });
  }

  @Delete(":id")
  @Permissions(PERMISSIONS.CAN_MANAGE_GLOBAL_CATALOG)
  delete(@Param("id") id: string) {
    return this.prisma.masterProduct.delete({ where: { id } });
  }
}
