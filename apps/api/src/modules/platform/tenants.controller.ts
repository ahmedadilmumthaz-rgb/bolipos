import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards, NotFoundException, BadRequestException, ConflictException, Req } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { AuthGuard } from "@nestjs/passport";
import * as bcrypt from "bcrypt";
import { Permissions, RolesGuard } from "../../common/roles.guard";
import { PERMISSIONS, isTenantRole } from "../../common/permissions";
import { PrismaService } from "../../common/prisma.service";
import { MailService } from "../../common/mail.service";
import { TenantStatsService } from "./tenant-stats.service";
import { UpdateTenantDto } from "./dto/update-tenant.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { generateUniqueOutletCode, seedOutletSettings, isSwitchableRole } from "../../common/outlet.util";
import { sendUserInviteEmail } from "../../common/user-invite";

@Controller("platform/tenants")
@UseGuards(AuthGuard("jwt"), RolesGuard)
export class TenantsController {
  constructor(
    private prisma: PrismaService,
    private stats: TenantStatsService,
    private jwtService: JwtService,
    private mailService: MailService,
  ) {}

  private async log(action: string, targetId: string, targetName: string, metadata: any, req: any) {
    // The JWT payload carries no name â€” resolve it for readable audit logs.
    const admin = req.user?.id
      ? await this.prisma.user.findUnique({ where: { id: req.user.id }, select: { name: true } }).catch(() => null)
      : null;
    await this.prisma.platformAuditLog.create({
      data: {
        adminId: req.user?.id,
        adminName: admin?.name || req.user?.name || req.user?.id || "system",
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
  async create(
    @Body() body: { name: string; status?: string; planId?: string; adminName?: string; adminEmail?: string; adminPassword?: string },
    @Req() req: any,
  ) {
    if (!body.name?.trim()) throw new BadRequestException("Tenant name is required");
    const baseSlug = body.name.toLowerCase().trim().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
    let slug = baseSlug || `store-${Date.now()}`;
    // Slug must be unique â€” append a suffix on collision.
    for (let i = 2; await this.prisma.tenant.findUnique({ where: { slug } }); i++) {
      slug = `${baseSlug}-${i}`;
    }
    let storeId = "";
    do {
      storeId = String(Math.floor(100000 + Math.random() * 900000));
    } while (await this.prisma.tenant.findUnique({ where: { storeId } }));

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

    // Default outlet so the tenant is immediately usable
    const outlet = await this.prisma.outlet.create({
      data: {
        tenantId: tenant.id,
        name: `${tenant.name} Main`,
        type: "retail",
        code: await generateUniqueOutletCode(this.prisma),
      },
    });
    await seedOutletSettings(this.prisma, outlet.id, tenant.id).catch(() => {});

    // Optional initial admin user (the tenant cannot be logged into without a user)
    let adminUser: { id: string; email: string; name: string; role: string; outletId: string | null } | null = null;
    if (body.adminEmail?.trim() && body.adminPassword) {
      const email = body.adminEmail.trim().toLowerCase();
      if (body.adminPassword.length < 6) throw new BadRequestException("Admin password must be at least 6 characters");
      const hashed = await bcrypt.hash(body.adminPassword, 12);
      const created = await this.prisma.user.create({
        data: {
          tenantId: tenant.id,
          name: body.adminName?.trim() || "Administrator",
          email,
          password: hashed,
          role: "administrator",
          outletId: outlet.id,
          emailVerified: true,
        },
        select: { id: true, email: true, name: true, role: true, outletId: true },
      });
      adminUser = created;
      sendUserInviteEmail(this.prisma, this.mailService, tenant.id, created, req.user?.id)
        .catch((err) => console.error("Failed to send admin invite email:", err));
    }

    this.log("tenant_created", tenant.id, tenant.name, { slug, storeId, adminEmail: adminUser?.email || null }, req);
    return { ...tenant, adminUser };
  }

  @Get(":id")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async findOne(@Param("id") id: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id },
      include: {
        assignedPlan: true,
        _count: { select: { users: true, outlets: true, products: true, customers: true, sales: true } },
        users: { select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true, outletId: true, outlet: { select: { name: true } } } },
        outlets: { select: { id: true, name: true, code: true, isActive: true } },
        settings: true,
      },
    });
    if (!tenant) throw new NotFoundException("Tenant not found");
    const settings = tenant.settings ? (() => { const { smtpPass, mailgunApiKey, ...rest } = tenant.settings as any; return { ...rest, smtpConfigured: !!smtpPass, mailgunConfigured: !!mailgunApiKey }; })() : null;
    return { ...tenant, settings, counts: tenant._count };
  }

  // â”€â”€â”€ Tenant user management â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  @Post(":id/users")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async createUser(
    @Param("id") id: string,
    @Body() body: { name: string; email: string; password: string; role?: string; outletId?: string },
    @Req() req: any,
  ) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new NotFoundException("Tenant not found");
    if (!body.name?.trim() || !body.email?.trim()) throw new BadRequestException("Name and email are required");
    if (!body.password || body.password.length < 6) throw new BadRequestException("Password must be at least 6 characters");
    const role = body.role || "cashier";
    if (!isTenantRole(role)) throw new BadRequestException("Invalid role");
    const email = body.email.trim().toLowerCase();
    const existing = await this.prisma.user.findFirst({ where: { tenantId: id, email } });
    if (existing) throw new ConflictException("Email already in use for this tenant");
    if (body.outletId) {
      const outlet = await this.prisma.outlet.findFirst({ where: { id: body.outletId, tenantId: id } });
      if (!outlet) throw new BadRequestException("Outlet does not belong to this tenant");
    }
    // Non-switchable roles are scoped to a single outlet â€” without one they can't sign in.
    if (!isSwitchableRole(role) && !body.outletId) {
      throw new BadRequestException("An outlet is required for this role");
    }
    const hashed = await bcrypt.hash(body.password, 12);
    const user = await this.prisma.user.create({
      data: {
        tenantId: id,
        name: body.name.trim(),
        email,
        password: hashed,
        role,
        outletId: body.outletId || null,
        emailVerified: true,
      },
      select: { id: true, name: true, email: true, role: true, isActive: true, outletId: true, createdAt: true },
    });
    this.log("tenant_user_created", id, tenant.name, { userId: user.id, email, role: user.role }, req);
    sendUserInviteEmail(this.prisma, this.mailService, id, user, req.user?.id).catch((err) => console.error("Failed to send user invite email:", err));
    return user;
  }

  @Put(":id/users/:userId")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async updateUser(
    @Param("id") id: string,
    @Param("userId") userId: string,
    @Body() body: { name?: string; email?: string; role?: string; isActive?: boolean; password?: string; outletId?: string | null },
    @Req() req: any,
  ) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new NotFoundException("Tenant not found");
    const user = await this.prisma.user.findFirst({ where: { id: userId, tenantId: id } });
    if (!user) throw new NotFoundException("User not found in this tenant");

    const data: any = {};
    if (body.name !== undefined) data.name = body.name.trim();
    if (body.email !== undefined) {
      const email = body.email.trim().toLowerCase();
      if (email !== user.email) {
        const dup = await this.prisma.user.findFirst({ where: { tenantId: id, email, id: { not: userId } } });
        if (dup) throw new ConflictException("Email already in use for this tenant");
      }
      data.email = email;
    }
    if (body.role !== undefined) {
      if (!isTenantRole(body.role)) throw new BadRequestException("Invalid role");
      // Never allow removing the last administrator/owner of the tenant.
      if (["administrator", "owner"].includes(user.role) && !["administrator", "owner"].includes(body.role)) {
        const otherAdmins = await this.prisma.user.count({ where: { tenantId: id, role: { in: ["administrator", "owner"] }, id: { not: userId } } });
        if (otherAdmins === 0) throw new BadRequestException("Cannot change the role of the last administrator of this tenant");
      }
      data.role = body.role;
    }
    if (body.isActive !== undefined) data.isActive = body.isActive;
    if (body.outletId !== undefined) {
      if (body.outletId) {
        const outlet = await this.prisma.outlet.findFirst({ where: { id: body.outletId, tenantId: id } });
        if (!outlet) throw new BadRequestException("Outlet does not belong to this tenant");
      }
      data.outletId = body.outletId || null;
    }
    // Non-switchable roles are scoped to a single outlet â€” without one they can't sign in.
    const finalRole = body.role ?? user.role;
    const finalOutletId = body.outletId !== undefined ? body.outletId || null : user.outletId;
    if (!isSwitchableRole(finalRole) && !finalOutletId) {
      throw new BadRequestException("An outlet is required for this role");
    }
    if (body.password) {
      if (body.password.length < 6) throw new BadRequestException("Password must be at least 6 characters");
      data.password = await bcrypt.hash(body.password, 12);
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data,
      select: { id: true, name: true, email: true, role: true, isActive: true, outletId: true, createdAt: true },
    });
    this.log(
      body.password ? "tenant_user_password_reset" : "tenant_user_updated",
      id, tenant.name,
      { userId, email: updated.email, ...(body.password ? { passwordReset: true } : {}), ...(body.role !== undefined ? { role: updated.role } : {}), ...(body.isActive !== undefined ? { isActive: updated.isActive } : {}) },
      req,
    );
    return updated;
  }

  @Delete(":id/users/:userId")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async deleteUser(@Param("id") id: string, @Param("userId") userId: string, @Req() req: any) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new NotFoundException("Tenant not found");
    const user = await this.prisma.user.findFirst({ where: { id: userId, tenantId: id } });
    if (!user) throw new NotFoundException("User not found in this tenant");
    // Never delete the last administrator of a tenant â€” lock them out otherwise.
    if (["administrator", "owner"].includes(user.role)) {
      const otherAdmins = await this.prisma.user.count({ where: { tenantId: id, role: { in: ["administrator", "owner"] }, id: { not: userId } } });
      if (otherAdmins === 0) throw new BadRequestException("Cannot delete the last administrator of this tenant");
    }
    await this.prisma.user.delete({ where: { id: userId } });
    this.log("tenant_user_deleted", id, tenant.name, { userId, email: user.email }, req);
    return { message: "User deleted" };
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
