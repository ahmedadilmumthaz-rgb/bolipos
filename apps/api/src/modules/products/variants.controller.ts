import { Controller, Get, Post, Put, Delete, Param, Body, UseGuards, Req, ConflictException } from "@nestjs/common";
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

  /** Variant barcodes share the tenant-wide barcode namespace with products. */
  private async assertBarcodeAvailable(tenantId: string, barcode: string | null | undefined, excludeVariantId?: string): Promise<string | null> {
    const code = (barcode ?? "").trim();
    if (!code) return null;
    const product = await this.prisma.product.findFirst({ where: { tenantId, barcode: code }, select: { name: true } });
    if (product) throw new ConflictException(`Barcode "${code}" is already used by product "${product.name}"`);
    const variant = await this.prisma.productVariant.findFirst({
      where: { tenantId, barcode: code, ...(excludeVariantId ? { id: { not: excludeVariantId } } : {}) },
      select: { name: true },
    });
    if (variant) throw new ConflictException(`Barcode "${code}" is already used by variant "${variant.name}"`);
    return code;
  }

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
    const barcode = await this.assertBarcodeAvailable(req.tenantId, body.barcode);
    return this.prisma.productVariant.create({
      data: {
        ...body,
        barcode,
        productId,
        tenantId: req.tenantId,
      },
    });
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Put(":id")
  async update(@Param("id") id: string, @Body() body: Partial<CreateVariantDto>, @Req() req: AuthenticatedRequest) {
    const data: any = { ...body };
    if (data.barcode !== undefined) {
      data.barcode = await this.assertBarcodeAvailable(req.tenantId, data.barcode, id);
    }
    return this.prisma.productVariant.updateMany({
      where: { id, tenantId: req.tenantId },
      data,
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
