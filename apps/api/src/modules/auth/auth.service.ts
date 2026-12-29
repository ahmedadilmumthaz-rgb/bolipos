import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcrypt";
import * as crypto from "crypto";
import { PrismaService } from "../../common/prisma.service";
import { MailService } from "../../common/mail.service";
import { generateUniqueOutletCode, seedOutletSettings, isSwitchableRole } from "../../common/outlet.util";
import { isTenantRole } from "../../common/permissions";
import { sendUserInviteEmail } from "../../common/user-invite";
import { BUSINESS_PRESETS } from "../onboarding/onboarding.service";

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private mailService: MailService,
  ) {}

  async registerTenant(data: {
    tenantName: string;
    email: string;
    password: string;
    name: string;
    businessType?: string;
  }) {

    const hashedPassword = await bcrypt.hash(data.password, 12);

    // Every tenant gets the Trial plan by default (outlet limit enforced per tier)
    const trialPlan = await this.prisma.plan.upsert({
      where: { name: "Trial" },
      update: {},
      create: {
        name: "Trial",
        maxUsers: 2,
        maxOutlets: 1,
        modules: ["pos", "inventory", "customers", "payments", "reporting"],
        monthlyPrice: 0,
      },
    });

    // Generate unique 6-digit store ID
    let storeId = "";
    let idExists = true;
    while (idExists) {
      storeId = String(Math.floor(100000 + Math.random() * 900000));
      idExists = !!(await this.prisma.tenant.findUnique({ where: { storeId } }).catch(() => null));
    }
    const tenant = await this.prisma.tenant.create({
      data: {
        name: data.tenantName,
        slug: data.tenantName.toLowerCase().replace(/\s+/g, "-"),
        storeId,
        plan: "trial",
        planId: trialPlan.id,
        modules: ["pos", "inventory", "customers", "payments", "reporting"],
        status: "trial",
        businessType: data.businessType || null,
        expiryDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      },
    });

    // Auto-provision a trial subscription record
    await this.prisma.subscription.create({
      data: { tenantId: tenant.id, planId: trialPlan.id, status: "trial", amount: 0, paymentMethod: null },
    });

    const verificationToken = crypto.randomUUID();
    const user = await this.prisma.user.create({
      data: {
        tenantId: tenant.id,
        email: data.email,
        password: hashedPassword,
        name: data.name,
        role: "administrator",
        verificationToken,
        verificationTokenExpires: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
      },
    });

    // Send welcome + verification email (fire-and-forget)
    const verificationLink = `${process.env.FRONTEND_URL || "http://localhost:3000"}/verify-email?token=${verificationToken}`;
    this.mailService.sendPlatformTemplate("welcome", data.email, { name: data.name, storeName: tenant.name, storeId, verificationLink })
      .catch((err) => console.error("Failed to send welcome email:", err));

    const initialMode = data.businessType && BUSINESS_PRESETS[data.businessType]
      ? BUSINESS_PRESETS[data.businessType].businessMode
      : "retail";
    const outlet = await this.prisma.outlet.create({
      data: {
        tenantId: tenant.id,
        name: `${tenant.name} Main`,
        type: initialMode,
        code: await generateUniqueOutletCode(this.prisma),
      },
    });

    // Seed default chart of accounts
    const defaultAccounts = [
      { code: "1100", name: "Cash", type: "asset" },
      { code: "1200", name: "Bank Accounts", type: "asset" },
      { code: "1300", name: "Accounts Receivable", type: "asset" },
      { code: "1400", name: "Inventory", type: "asset" },
      { code: "2100", name: "Accounts Payable", type: "liability" },
      { code: "2200", name: "Customer Credit", type: "liability" },
      { code: "3100", name: "Owner's Equity", type: "equity" },
      { code: "4100", name: "Sales Revenue", type: "income" },
      { code: "4200", name: "Service Revenue", type: "income" },
      { code: "5100", name: "Cost of Goods Sold", type: "expense" },
      { code: "5200", name: "Salaries & Wages", type: "expense" },
      { code: "5300", name: "Rent & Utilities", type: "expense" },
      { code: "5400", name: "Food & Beverage Costs", type: "expense" },
      { code: "5500", name: "Marketing", type: "expense" },
      { code: "5600", name: "Other Expenses", type: "expense" },
      // Fixed Assets
      { code: "1500", name: "Fixed Assets (Cost)", type: "asset" },
      { code: "1501", name: "Accumulated Depreciation", type: "asset" },
      { code: "5700", name: "Depreciation Expense", type: "expense" },
      { code: "8100", name: "Gain on Disposal", type: "income" },
      { code: "8200", name: "Loss on Disposal", type: "expense" },
    ];
    await this.prisma.account.createMany({
      data: defaultAccounts.map((a) => ({ ...a, tenantId: tenant.id })),
    });

    // Seed default tenant settings
    await this.prisma.tenantSettings.create({
      data: {
        tenantId: tenant.id,
        ...(data.businessType && BUSINESS_PRESETS[data.businessType]
          ? {
              businessMode: BUSINESS_PRESETS[data.businessType].businessMode,
              enabledModules: JSON.stringify(BUSINESS_PRESETS[data.businessType].modules),
            }
          : {}),
      },
    });

    // Seed per-outlet settings (isolated environment, starts from tenant defaults)
    await seedOutletSettings(this.prisma, outlet.id, tenant.id);

    // Seed welcome notifications
    await this.prisma.notification.createMany({
      data: [
        {
          tenantId: tenant.id,
          type: "info",
          title: "Welcome to BoliPOS!",
          message: "Get started by adding your products and configuring settings.",
          link: "/settings",
        },
        {
          tenantId: tenant.id,
          type: "payment_pending",
          title: "Demo mode active",
          message: "Explore all features in demo mode. Add real data when ready.",
        },
      ],
    });

    // Seed default asset categories
    const defaultAssetCategories = [
      { code: "BUILD", name: "Buildings", defaultUsefulLifeYears: 40, miraAssetClass: "building", capitalAllowanceRate: 4 },
      { code: "FURN", name: "Furniture & Fixtures", defaultUsefulLifeYears: 10, miraAssetClass: "furniture", capitalAllowanceRate: 10 },
      { code: "OFFICEQ", name: "Office Equipment", defaultUsefulLifeYears: 5, miraAssetClass: "office_equipment", capitalAllowanceRate: 20 },
      { code: "COMP", name: "Computers", defaultUsefulLifeYears: 3, miraAssetClass: "computer_software", capitalAllowanceRate: 33.33 },
      { code: "VEH", name: "Vehicles", defaultUsefulLifeYears: 5, miraAssetClass: "motor_vehicle", capitalAllowanceRate: 20 },
      { code: "MACH", name: "Machinery", defaultUsefulLifeYears: 10, miraAssetClass: "other", capitalAllowanceRate: 10 },
      { code: "SOFT", name: "Software", defaultUsefulLifeYears: 3, miraAssetClass: "computer_software", capitalAllowanceRate: 33.33 },
      { code: "LEASE", name: "Leasehold Improvements", defaultUsefulLifeYears: 5, miraAssetClass: "building", capitalAllowanceRate: 4 },
    ];
    await this.prisma.assetCategory.createMany({
      data: defaultAssetCategories.map((c) => ({ ...c, tenantId: tenant.id })),
    });

    return this.generateToken(user.id, tenant.id, outlet.id);
  }

  async login(email: string, password: string, storeId?: string, outletCode?: string) {
    let user;
    if (storeId) {
      // Accept either 6-digit storeId or legacy slug
      const tenant = await this.prisma.tenant.findFirst({
        where: { OR: [{ storeId }, { slug: storeId }] },
      });
      if (!tenant) throw new UnauthorizedException("Store not found");
      user = await this.prisma.user.findFirst({ where: { email, tenantId: tenant.id } });
    } else {
      user = await this.prisma.user.findFirst({ where: { email } });
    }
    if (!user) throw new UnauthorizedException("Invalid credentials");

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) throw new UnauthorizedException("Invalid credentials");

    if (!user.isActive) throw new UnauthorizedException("Account suspended");

    // Resolve the outlet this session is scoped to
    let outletId = user.outletId;
    if (user.role === "platform_admin") {
      // Platform admins operate cross-tenant and require no outlet context.
      outletId = null;
    } else if (outletCode) {
      const outlet = await this.prisma.outlet.findFirst({
        where: { tenantId: user.tenantId, code: outletCode.trim().toUpperCase() },
      });
      if (!outlet) throw new UnauthorizedException("Outlet not found");
      if (!isSwitchableRole(user.role) && user.outletId && user.outletId !== outlet.id) {
        throw new UnauthorizedException("You do not have access to this outlet");
      }
      outletId = outlet.id;
    } else if (!outletId && !isSwitchableRole(user.role)) {
      throw new UnauthorizedException("Outlet code required");
    }

    const result = await this.generateToken(user.id, user.tenantId, outletId);
    return { ...result, emailVerified: user.emailVerified, outletId };
  }

  private async generateToken(
    userId: string,
    tenantId: string,
    outletId?: string | null,
    roleOverride?: string | null
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, tenantId: true, outletId: true, name: true, email: true, role: true, permissions: true, emailVerified: true },
    });
    const role = roleOverride || user?.role || "cashier";
    const payload = { sub: userId, tenantId, outletId, role };
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        slug: true,
        name: true,
        modules: true,
        storeId: true,
        planId: true,
        assignedPlan: { select: { name: true, maxOutlets: true, maxUsers: true } },
      },
    });
    return {
      accessToken: this.jwtService.sign(payload),
      user: user ? { ...user, role } : null,
      tenant,
    };
  }

  async verifyEmail(token: string) {
    const user = await this.prisma.user.findFirst({
      where: { verificationToken: token, verificationTokenExpires: { gte: new Date() } },
    });
    if (!user) throw new BadRequestException("Invalid or expired verification link");
    await this.prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: true, verificationToken: null, verificationTokenExpires: null },
    });
    return { message: "Email verified successfully" };
  }

  async resendVerification(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException("User not found");
    if (user.emailVerified) throw new BadRequestException("Email already verified");
    const verificationToken = crypto.randomUUID();
    await this.prisma.user.update({
      where: { id: userId },
      data: { verificationToken, verificationTokenExpires: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
    });
    const tenant = await this.prisma.tenant.findUnique({ where: { id: user.tenantId } });
    const verificationLink = `${process.env.FRONTEND_URL || "http://localhost:3000"}/verify-email?token=${verificationToken}`;
    this.mailService.sendPlatformTemplate("welcome", user.email, { name: user.name, storeName: tenant?.name || "", storeId: tenant?.storeId || tenant?.slug || "", verificationLink })
      .catch((err) => console.error("Failed to resend verification email:", err));
    return { message: "Verification email sent" };
  }

  async getProfile(userId: string, tenantId?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, tenantId: true, outletId: true, name: true, email: true, role: true, permissions: true, isActive: true, emailVerified: true },
    });
    if (!user) throw new NotFoundException("User not found");
    const ctxTenantId = tenantId || user.tenantId;
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: ctxTenantId },
      select: {
        slug: true,
        name: true,
        modules: true,
        plan: true,
        storeId: true,
        planId: true,
        assignedPlan: { select: { name: true, maxOutlets: true, maxUsers: true } },
      },
    });
    // Resolve effective permissions: user overrides → role overrides from settings → code defaults
    let effectivePermissions: string[] | null = null;
    if (user.permissions) {
      try { effectivePermissions = JSON.parse(user.permissions); } catch {}
    }
    if (!effectivePermissions) {
      const settings = await this.prisma.tenantSettings.findUnique({
        where: { tenantId: ctxTenantId },
        select: { rolePermissions: true },
      });
      if (settings?.rolePermissions) {
        try {
          const overrides = JSON.parse(settings.rolePermissions);
          effectivePermissions = overrides[user.role] || null;
        } catch {}
      }
    }
    return { user, tenant, effectivePermissions };
  }

  async findAllUsers(tenantId: string) {
    return this.prisma.user.findMany({
      where: { tenantId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        permissions: true,
        outletId: true,
        isActive: true,
        createdAt: true,
        outlet: { select: { id: true, name: true, code: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async createUser(
    tenantId: string,
    data: { name: string; email: string; password: string; role: string; outletId?: string; permissions?: string },
    addedById?: string,
  ) {
    const role = data.role || "cashier";
    if (!isTenantRole(role)) throw new BadRequestException("Invalid role");
    if (data.outletId) {
      const outlet = await this.prisma.outlet.findFirst({ where: { id: data.outletId, tenantId } });
      if (!outlet) throw new BadRequestException("Outlet not found in this store");
    }
    // Non-switchable roles are scoped to a single outlet — without one they can't sign in.
    if (!isSwitchableRole(role) && !data.outletId) {
      throw new BadRequestException("An outlet is required for this role");
    }
    const existing = await this.prisma.user.findFirst({ where: { email: data.email, tenantId } });
    if (existing) throw new ConflictException("Email already in use for this store");
    const hashed = await bcrypt.hash(data.password, 12);
    const user = await this.prisma.user.create({
      data: {
        tenantId,
        name: data.name,
        email: data.email,
        password: hashed,
        role,
        permissions: data.permissions,
        outletId: data.outletId || null,
      },
      select: { id: true, name: true, email: true, role: true, permissions: true, outletId: true, isActive: true },
    });
    // Send sign-in details (store name, store ID, outlet + code, who added them).
    sendUserInviteEmail(this.prisma, this.mailService, tenantId, user, addedById).catch((err) => console.error("Failed to send user invite email:", err));
    return user;
  }

  async updateUser(tenantId: string, id: string, data: { name?: string; email?: string; role?: string; permissions?: string; password?: string; isActive?: boolean; outletId?: string }) {
    const user = await this.prisma.user.findFirst({ where: { id, tenantId } });
    if (!user) throw new NotFoundException("User not found");
    const updateData: any = {};
    if (data.name !== undefined) updateData.name = data.name;
    if (data.email !== undefined) updateData.email = data.email;
    if (data.role !== undefined) {
      if (!isTenantRole(data.role)) throw new BadRequestException("Invalid role");
      // Never allow removing the last administrator/owner of a store.
      if (["administrator", "owner"].includes(user.role) && !["administrator", "owner"].includes(data.role)) {
        const otherAdmins = await this.prisma.user.count({
          where: { tenantId, role: { in: ["administrator", "owner"] }, id: { not: id } },
        });
        if (otherAdmins === 0) throw new BadRequestException("Cannot change the role of the last administrator");
      }
      updateData.role = data.role;
    }
    if (data.permissions !== undefined) updateData.permissions = data.permissions;
    if (data.password !== undefined) updateData.password = await bcrypt.hash(data.password, 12);
    if (data.isActive !== undefined) updateData.isActive = data.isActive;
    if (data.outletId !== undefined) {
      if (data.outletId) {
        const outlet = await this.prisma.outlet.findFirst({ where: { id: data.outletId, tenantId } });
        if (!outlet) throw new BadRequestException("Outlet not found in this store");
        updateData.outletId = data.outletId;
      } else {
        updateData.outletId = null;
      }
    }
    // Non-switchable roles are scoped to a single outlet — without one they can't sign in.
    const finalRole = data.role ?? user.role;
    const finalOutletId = data.outletId !== undefined ? data.outletId || null : user.outletId;
    if (!isSwitchableRole(finalRole) && !finalOutletId) {
      throw new BadRequestException("An outlet is required for this role");
    }
    return this.prisma.user.update({
      where: { id },
      data: updateData,
      select: { id: true, name: true, email: true, role: true, permissions: true, outletId: true, isActive: true },
    });
  }

  async removeUser(tenantId: string, id: string) {
    const user = await this.prisma.user.findFirst({ where: { id, tenantId } });
    if (!user) throw new NotFoundException("User not found");
    if (["administrator", "owner"].includes(user.role)) {
      const otherAdmins = await this.prisma.user.count({
        where: { tenantId, role: { in: ["administrator", "owner"] }, id: { not: id } },
      });
      if (otherAdmins === 0) throw new BadRequestException("Cannot delete the last administrator of this store");
    }
    await this.prisma.user.delete({ where: { id } });
    return { message: "User deleted" };
  }

  /** Self-service password change — any authenticated user (incl. platform admin). */
  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    if (!currentPassword || !newPassword) throw new BadRequestException("Current and new password are required");
    if (newPassword.length < 6) throw new BadRequestException("New password must be at least 6 characters");
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException("User not found");
    const valid = await bcrypt.compare(currentPassword, user.password);
    if (!valid) throw new UnauthorizedException("Current password is incorrect");
    const hashed = await bcrypt.hash(newPassword, 12);
    await this.prisma.user.update({ where: { id: userId }, data: { password: hashed } });
    return { message: "Password changed successfully" };
  }

  /** Self-service profile update (name only) — allowed for every role. */
  async updateOwnProfile(userId: string, data: { name?: string }) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException("User not found");
    const name = data.name?.trim();
    if (!name) throw new BadRequestException("Name is required");
    return this.prisma.user.update({
      where: { id: userId },
      data: { name },
      select: { id: true, name: true, email: true, role: true },
    });
  }

  // ── Multi-tenant store access ────────────────────────────

  // List every store a user can access: their primary tenant + linked stores.
  async myTenants(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { tenantId: true, role: true },
    });
    if (!user) throw new NotFoundException("User not found");

    const primary = await this.prisma.tenant.findUnique({
      where: { id: user.tenantId },
      select: { id: true, name: true, slug: true, storeId: true, modules: true },
    });

    const linked = await this.prisma.tenantUser.findMany({
      where: { userId },
      include: { tenant: { select: { id: true, name: true, slug: true, storeId: true, modules: true } } },
    });

    const list = [];
    if (primary) list.push({ ...primary, role: user.role, isPrimary: true });
    for (const l of linked) {
      if (l.tenantId === user.tenantId) continue;
      list.push({ ...l.tenant, role: l.role, isPrimary: false });
    }
    return list;
  }

  // Mint a JWT for a store the user belongs to (primary or linked).
  async switchTenant(userId: string, tenantId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException("User not found");

    let role: string;
    if (tenantId === user.tenantId) {
      role = user.role;
    } else {
      const member = await this.prisma.tenantUser.findUnique({
        where: { userId_tenantId: { userId, tenantId } },
      });
      if (!member) throw new ForbiddenException("You do not have access to this store");
      role = member.role;
    }

    const result = await this.generateToken(userId, tenantId, null, role);
    const outlets = await this.prisma.outlet.findMany({
      where: { tenantId, isActive: true },
      select: { id: true, name: true, type: true, isActive: true },
    });
    return { ...result, outletId: null, outlets };
  }

  // Grant an existing user (from another store) access to the current store.
  async linkUser(tenantId: string, actorId: string, data: { email: string; role?: string }) {
    const email = data.email?.trim().toLowerCase();
    if (!email) throw new BadRequestException("Email is required");
    const role = data.role || "manager";
    if (!isTenantRole(role)) throw new BadRequestException("Invalid role");

    // Find a user row for this email that is NOT already in this store.
    const crossTenantUser = await this.prisma.user.findFirst({
      where: { email, tenantId: { not: tenantId } },
      select: { id: true, tenantId: true, name: true, email: true },
    });

    if (!crossTenantUser) {
      const existing = await this.prisma.user.findFirst({ where: { email, tenantId } });
      if (existing) return { message: "User is already a member of this store", alreadyMember: true };
      throw new NotFoundException("No account found with that email");
    }

    const existingMember = await this.prisma.tenantUser.findUnique({
      where: { userId_tenantId: { userId: crossTenantUser.id, tenantId } },
    });
    if (existingMember) return { message: "User is already linked to this store", alreadyMember: true };

    await this.prisma.tenantUser.create({
      data: { userId: crossTenantUser.id, tenantId, role },
    });

    return {
      message: `${crossTenantUser.name} can now access this store`,
      user: { id: crossTenantUser.id, name: crossTenantUser.name, email: crossTenantUser.email },
      role,
    };
  }
}
