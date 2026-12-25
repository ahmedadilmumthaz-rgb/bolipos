import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards, NotFoundException, BadRequestException, Req } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { PrismaService } from "../../common/prisma.service";
import { TenantStatsService } from "./tenant-stats.service";
import { UpdateTenantDto } from "./dto/update-tenant.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Controller("platform/tenants")
@UseGuards(AuthGuard("jwt"))
export class TenantsController {
  constructor(
    private prisma: PrismaService,
    private stats: TenantStatsService,
    private jwtService: JwtService,
  ) {}

  private async log(action: string, targetId: string, targetName: string, metadata: any, req: any) {
    await this.prisma.platformAuditLog.create({
      data: {
        adminId: req.user?.id,
        adminName: req.user?.name || req.user?.id,
        action,
        targetId,
        targetName,
        metadata: metadata || undefined,
      },
    }).catch(() => {});
  }

  @Get()
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async findAll(@Query("search") search?: string, @Query("status") status?: string, @Query("planId") planId?: string, @Query("skip") skip?: string, @Query("take") take?: string) {
    const where: any = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { slug: { contains: search, mode: "insensitive" } },
        { storeId: { contains: search } },
      ];
    }
    if (status) where.status = status;
    if (planId) where.planId = planId;

    const page = parseInt(skip || "0", 10);
    const limit = Math.min(parseInt(take || "50", 10), 100);

    const [data, total] = await Promise.all([
      this.prisma.tenant.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: page,
        take: limit,
        include: {
          assignedPlan: { select: { id: true, name: true, maxOutlets: true } },
          _count: { select: { users: true, outlets: true } },
        },
      }),
      this.prisma.tenant.count({ where }),
    ]);

    return {
      data: data.map((t) => ({
        id: t.id,
        name: t.name,
        slug: t.slug,
        storeId: t.storeId,
        status: t.status,
        plan: t.plan,
        planName: t.assignedPlan?.name || null,
        outletLimit: t.assignedPlan?.maxOutlets ?? null,
        modules: t.modules,
        userCount: t._count.users,
        outletCount: t._count.outlets,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
        expiryDate: t.expiryDate,
      })),
      total,
    };
  }

  @Post()
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async create(@Body() body: { name: string; status?: string; planId?: string }, @Req() req: any) {
    if (!body.name?.trim()) throw new BadRequestException("Tenant name is required");
    const slug = body.name.toLowerCase().trim().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
    const storeId = String(Math.floor(100000 + Math.random() * 900000));
    const tenant = await this.prisma.tenant.create({
      data: {
        name: body.name.trim(),
        slug,
        storeId,
        status: body.status || "trial",
        planId: body.planId || null,
        modules: ["pos", "inventory", "customers", "payments"],
      },
    });
    // Create default settings
    await this.prisma.tenantSettings.create({ data: { tenantId: tenant.id } }).catch(() => {});
    this.log("tenant_created", tenant.id, tenant.name, { slug, storeId }, req);
    return tenant;
  }

  @Get(":id")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async findOne(@Param("id") id: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id },
      include: {
        assignedPlan: true,
        _count: { select: { users: true, outlets: true, products: true, customers: true, sales: true } },
        users: { select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true } },
        settings: true,
      },
    });
    if (!tenant) throw new NotFoundException("Tenant not found");
    const settings = tenant.settings ? (() => { const { smtpPass, mailgunApiKey, ...rest } = tenant.settings as any; return { ...rest, smtpConfigured: !!smtpPass, mailgunConfigured: !!mailgunApiKey }; })() : null;
    return { ...tenant, settings, counts: tenant._count };
  }

  @Put(":id")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async update(@Param("id") id: string, @Body() body: UpdateTenantDto, @Req() req: any) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new NotFoundException("Tenant not found");

    const data: any = {};
    if (body.name !== undefined) data.name = body.name;
    if (body.status !== undefined) {
      data.status = body.status;
      this.log(`tenant_${body.status}`, id, tenant.name, { previousStatus: tenant.status }, req);
    }
    if (body.planId !== undefined) {
      data.planId = body.planId;
      const newPlan = body.planId ? await this.prisma.plan.findUnique({ where: { id: body.planId } }) : null;
      this.log("plan_changed", id, tenant.name, { previousPlanId: tenant.planId, newPlanId: body.planId, newPlanName: newPlan?.name }, req);
    }
    if (body.modules !== undefined) {
      data.modules = body.modules;
      this.log("module_toggled", id, tenant.name, { modules: body.modules }, req);
    }
    if (body.expiryDate !== undefined) data.expiryDate = body.expiryDate ? new Date(body.expiryDate) : null;

    return this.prisma.tenant.update({ where: { id }, data });
  }

  @Delete(":id")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async remove(@Param("id") id: string, @Req() req: any) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new NotFoundException("Tenant not found");
    this.log("tenant_archived", id, tenant.name, {}, req);
    return this.prisma.tenant.update({ where: { id }, data: { status: "archived" } });
  }

  @Post(":id/impersonate")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async impersonate(@Param("id") id: string, @Req() req: any) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new NotFoundException("Tenant not found");

    // Find the first admin user in this tenant
    const adminUser = await this.prisma.user.findFirst({
      where: { tenantId: id, isActive: true },
      orderBy: { role: "asc" },
    });
    if (!adminUser) throw new BadRequestException("No active user found in this tenant");

    // Generate a short-lived impersonation token (30 minutes)
    const token = this.jwtService.sign(
      { sub: adminUser.id, tenantId: id, outletId: adminUser.outletId, imp: true, adminId: req.user?.id },
      { expiresIn: "30m" },
    );

    this.log("impersonation_started", id, tenant.name, { impersonatedUserId: adminUser.id, impersonatedUserEmail: adminUser.email }, req);

    return {
      accessToken: token,
      tenant: { name: tenant.name, slug: tenant.slug, storeId: tenant.storeId },
      user: { id: adminUser.id, name: adminUser.name, email: adminUser.email, role: adminUser.role },
    };
  }

  @Post(":id/compute-metrics")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async computeMetrics(@Param("id") id: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new NotFoundException("Tenant not found");

    const [sales, customers, products, outlets, users] = await Promise.all([
      this.prisma.sale.count({ where: { tenantId: id } }),
      this.prisma.customer.count({ where: { tenantId: id } }),
      this.prisma.product.count({ where: { tenantId: id } }),
      this.prisma.outlet.count({ where: { tenantId: id } }),
      this.prisma.user.count({ where: { tenantId: id } }),
    ]);

    const metric = await this.prisma.tenantMetric.create({
      data: { tenantId: id, totalSales: sales, totalCustomers: customers, totalProducts: products, totalOutlets: outlets, totalUsers: users },
    });

    return metric;
  }

  @Get(":id/metrics")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async getMetrics(@Param("id") id: string) {
    return this.prisma.tenantMetric.findMany({
      where: { tenantId: id },
      orderBy: { recordedAt: "desc" },
      take: 30,
    });
  }
}
