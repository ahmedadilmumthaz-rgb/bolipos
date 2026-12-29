import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Roles, RolesGuard } from "../../common/roles.guard";
import { PrismaService } from "../../common/prisma.service";
import { barcodesEquivalent, canonicalBarcode, trimBarcode } from "../../common/barcode.util";

@Controller("global-products")
@UseGuards(AuthGuard("jwt"), RolesGuard)
export class MasterProductsController {
  constructor(private prisma: PrismaService) {}

  @Get()
  async findAll(@Query("search") search?: string, @Query("skip") skip?: string, @Query("take") take?: string) {
    const where: any = {};
    const term = (search || "").trim();
    if (term) {
      const or: any[] = [
        { name: { contains: term, mode: "insensitive" } },
        { barcode: { contains: term, mode: "insensitive" } },
        { sku: { contains: term, mode: "insensitive" } },
        { brand: { contains: term, mode: "insensitive" } },
        { category: { contains: term, mode: "insensitive" } },
        { unit: { contains: term, mode: "insensitive" } },
        { tags: { contains: term, mode: "insensitive" } },
      ];
      // Tolerate leading-zero padding from barcode scanners ("00123" ↔ "123").
      const stripped = term.replace(/^0+/, "");
      if (stripped && stripped !== term) {
        or.push({ barcode: { contains: stripped, mode: "insensitive" } });
      }
      where.OR = or;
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
  async findByBarcode(@Param("barcode") barcode: string) {
    const code = trimBarcode(barcode);
    if (!code) return null;
    const exact = await this.prisma.masterProduct.findUnique({ where: { barcode: code } });
    if (exact) return exact;
    // Tolerate leading-zero padding from scanner hardware ("00123" ↔ "123").
    const canonical = canonicalBarcode(code);
    const suffix = canonical === "0" ? "" : canonical;
    const candidates = await this.prisma.masterProduct.findMany({
      where: suffix ? { barcode: { endsWith: suffix, mode: "insensitive" } } : {},
    });
    return candidates.find((p) => barcodesEquivalent(p.barcode, code)) || null;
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
