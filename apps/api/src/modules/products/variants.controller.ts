import { Controller, Get, Post, Put, Delete, Param, Body, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { PrismaService } from "../../common/prisma.service";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { CreateVariantDto } from "./dto/create-variant.dto";

@Controller("variants")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class VariantsController {
  constructor(private prisma: PrismaService) {}

  @Get("product/:productId")
  findByProduct(@Param("productId") productId: string, @Req() req: AuthenticatedRequest) {
    return this.prisma.productVariant.findMany({
      where: { productId, product: { tenantId: req.tenantId } },
      orderBy: { name: "asc" },
    });
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Post("product/:productId")
  async create(@Param("productId") productId: string, @Body() body: CreateVariantDto, @Req() req: AuthenticatedRequest) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, tenantId: req.tenantId },
    });
    if (!product) throw new Error("Product not found");
    return this.prisma.productVariant.create({
      data: {
        ...body,
        productId,
        tenantId: req.tenantId,
      },
    });
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Put(":id")
  update(@Param("id") id: string, @Body() body: Partial<CreateVariantDto>, @Req() req: AuthenticatedRequest) {
    return this.prisma.productVariant.updateMany({
      where: { id, tenantId: req.tenantId },
      data: body,
    });
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Delete(":id")
  delete(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.prisma.productVariant.deleteMany({
      where: { id, tenantId: req.tenantId },
    });
  }
}
