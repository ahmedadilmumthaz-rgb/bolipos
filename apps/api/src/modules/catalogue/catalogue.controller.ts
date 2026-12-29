import { Controller, Get, Post, Put, Delete, Param, Body, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { PrismaService } from "../../common/prisma.service";
import { AuthenticatedRequest } from "../../common/authenticated-request";

const DEFAULT_UNITS = [
  "pcs", "g", "kg", "ml", "l", "oz", "lb", "cup", "tbsp", "tsp",
  "box", "pack", "bottle", "can", "glass", "plate", "dozen", "carton", "bag",
];

const DEFAULT_TAX_GROUPS = [
  { name: "GST 8%", rate: 8 },
  { name: "Zero-rated (0%)", rate: 0 },
];

@Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
@Controller()
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class CatalogueController {
  constructor(private prisma: PrismaService) {}

  // ── Brands ───────────────────────────────────────────────
  @Get("brands")
  findAllBrands(@Req() req: AuthenticatedRequest) {
    return this.prisma.brand.findMany({ where: { tenantId: req.tenantId }, orderBy: { name: "asc" } });
  }

  @Post("brands")
  createBrand(@Body("name") name: string, @Req() req: AuthenticatedRequest) {
    return this.prisma.brand.create({ data: { tenantId: req.tenantId, name } });
  }

  @Put("brands/:id")
  updateBrand(@Param("id") id: string, @Body("name") name: string, @Req() req: AuthenticatedRequest) {
    return this.prisma.brand.updateMany({ where: { id, tenantId: req.tenantId }, data: { name } });
  }

  @Delete("brands/:id")
  deleteBrand(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.prisma.brand.deleteMany({ where: { id, tenantId: req.tenantId } });
  }

  // ── Units ────────────────────────────────────────────────
  @Get("units")
  async findAllUnits(@Req() req: AuthenticatedRequest) {
    const existing = await this.prisma.unit.findMany({ where: { tenantId: req.tenantId }, orderBy: { name: "asc" } });
    if (existing.length > 0) return existing;
    // Every tenant starts with the standard unit list so product forms are
    // immediately usable (editable/deletable in Settings → Catalogue).
    await this.prisma.unit.createMany({
      data: DEFAULT_UNITS.map((name) => ({ tenantId: req.tenantId, name })),
    });
    return this.prisma.unit.findMany({ where: { tenantId: req.tenantId }, orderBy: { name: "asc" } });
  }

  @Post("units")
  createUnit(@Body("name") name: string, @Req() req: AuthenticatedRequest) {
    return this.prisma.unit.create({ data: { tenantId: req.tenantId, name } });
  }

  @Put("units/:id")
  updateUnit(@Param("id") id: string, @Body("name") name: string, @Req() req: AuthenticatedRequest) {
    return this.prisma.unit.updateMany({ where: { id, tenantId: req.tenantId }, data: { name } });
  }

  @Delete("units/:id")
  deleteUnit(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.prisma.unit.deleteMany({ where: { id, tenantId: req.tenantId } });
  }

  // ── Tax Groups ───────────────────────────────────────────
  @Get("tax-groups")
  async findAllTaxGroups(@Req() req: AuthenticatedRequest) {
    const existing = await this.prisma.taxGroup.findMany({ where: { tenantId: req.tenantId }, orderBy: { name: "asc" } });
    if (existing.length > 0) return existing;
    // Seed sensible defaults so the product form has tax groups to choose from.
    await this.prisma.taxGroup.createMany({
      data: DEFAULT_TAX_GROUPS.map((g) => ({ tenantId: req.tenantId, name: g.name, rate: g.rate })),
    });
    return this.prisma.taxGroup.findMany({ where: { tenantId: req.tenantId }, orderBy: { name: "asc" } });
  }

  @Post("tax-groups")
  createTaxGroup(@Body() body: { name: string; rate: number }, @Req() req: AuthenticatedRequest) {
    return this.prisma.taxGroup.create({ data: { tenantId: req.tenantId, name: body.name, rate: body.rate ?? 0 } });
  }

  @Put("tax-groups/:id")
  updateTaxGroup(@Param("id") id: string, @Body() body: { name?: string; rate?: number }, @Req() req: AuthenticatedRequest) {
    return this.prisma.taxGroup.updateMany({ where: { id, tenantId: req.tenantId }, data: body });
  }

  @Delete("tax-groups/:id")
  deleteTaxGroup(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.prisma.taxGroup.deleteMany({ where: { id, tenantId: req.tenantId } });
  }

  // ── Customer Groups ─────────────────────────────────────
  @Get("customer-groups")
  findAllCustomerGroups(@Req() req: AuthenticatedRequest) {
    return this.prisma.customerGroup.findMany({ where: { tenantId: req.tenantId }, orderBy: { name: "asc" } });
  }

  @Post("customer-groups")
  createCustomerGroup(@Body() body: { name: string; description?: string; discountPct?: number }, @Req() req: AuthenticatedRequest) {
    return this.prisma.customerGroup.create({ data: { tenantId: req.tenantId, name: body.name, description: body.description, discountPct: body.discountPct ?? 0 } });
  }

  @Put("customer-groups/:id")
  updateCustomerGroup(@Param("id") id: string, @Body() body: { name?: string; description?: string; discountPct?: number }, @Req() req: AuthenticatedRequest) {
    return this.prisma.customerGroup.updateMany({ where: { id, tenantId: req.tenantId }, data: body });
  }

  @Delete("customer-groups/:id")
  deleteCustomerGroup(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.prisma.customerGroup.deleteMany({ where: { id, tenantId: req.tenantId } });
  }
}
