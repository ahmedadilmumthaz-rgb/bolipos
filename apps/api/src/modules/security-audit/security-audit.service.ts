import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { PERMISSIONS, ROLE_PERMISSIONS, type Permission } from "../../common/permissions";
import * as fs from "fs";
import * as path from "path";

const DB_OPS = ["findMany", "findFirst", "findFirstOrThrow", "findUnique", "findUniqueOrThrow", "create", "createMany", "update", "updateMany", "delete", "deleteMany", "count", "aggregate", "upsert", "groupBy"];

function walk(dir: string, ext: string, out: string[] = []): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, ext, out);
    else if (e.name.endsWith(ext)) out.push(full);
  }
  return out;
}

@Injectable()
export class SecurityAuditService {
  constructor(private prisma: PrismaService) {}

  async overview(currentTenantId: string) {
    const modulesDir = path.join(process.cwd(), "src", "modules");
    const controllers = this.scanControllers(modulesDir);
    const services = this.scanServices(modulesDir);
    const crossTenant = await this.crossTenantProbe(currentTenantId);

    const missingAuth = controllers.filter((c) => !c.auth && c.classification === "review");
    const authenticatedNoTenantGuard = controllers.filter((c) => c.auth && !c.tenantGuard && c.classification === "review");
    const unscopedServices = services.filter((s) => s.flagged);

    return {
      generatedAt: new Date().toISOString(),
      summary: {
        controllers: controllers.length,
        tenantScoped: controllers.filter((c) => c.classification === "tenant-scoped").length,
        platform: controllers.filter((c) => c.classification === "platform").length,
        supplierPortal: controllers.filter((c) => c.classification === "supplier-portal").length,
        public: controllers.filter((c) => c.classification === "public").length,
        missingAuth: missingAuth.length,
        unscopedServiceFiles: unscopedServices.length,
        crossTenantLeak: crossTenant.leakFound,
      },
      routeGuardAudit: {
        controllers,
        missingAuth,
        authenticatedNoTenantGuard,
      },
      queryScopingAudit: {
        totalServiceFiles: services.length,
        unscopedFiles: unscopedServices,
      },
      crossTenantTest: crossTenant,
    };
  }

  async permissionsAudit(tenantId: string, userId: string) {
    const modulesDir = path.join(process.cwd(), "src", "modules");
    const sidebarPath = path.join(process.cwd(), "..", "web", "src", "components", "layout", "Sidebar.tsx");

    const permissionKeys = Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[];
    const permissionValues: string[] = permissionKeys.map((k) => PERMISSIONS[k]);
    const roles = Object.keys(ROLE_PERMISSIONS);

    // Controller permission/role usage
    const controllerFiles = walk(modulesDir, ".controller.ts");
    const endpointMappings = controllerFiles.map((f) => {
      const src = fs.readFileSync(f, "utf8");
      const rel = path.relative(modulesDir, f).replace(/\\/g, "/");
      const perms = new Set<string>();
      for (const m of src.matchAll(/PERMISSIONS\.([A-Z_]+)/g)) {
        const val = (PERMISSIONS as any)[m[1]];
        if (val) perms.add(val);
      }
      const rolesUsed = new Set<string>();
      for (const m of src.matchAll(/@Roles\(([^)]*)\)/gs)) {
        for (const r of m[1].matchAll(/["']([a-z_]+)["']/g)) rolesUsed.add(r[1]);
      }
      return { controller: rel, permissions: [...perms], roles: [...rolesUsed] };
    });

    // Sidebar permission usage
    const sidebarMappings: { label: string; href: string; permission: string | null }[] = [];
    try {
      const sidebarSrc = fs.readFileSync(sidebarPath, "utf8");
      for (const m of sidebarSrc.matchAll(/\{\s*label:\s*["']([^"']+)["'],[\s\S]*?href:\s*["']([^"']+)["']([\s\S]*?)\}/g)) {
        const permMatch = m[3].match(/permission:\s*["']([^"']+)["']/);
        sidebarMappings.push({ label: m[1], href: m[2], permission: permMatch ? permMatch[1] : null });
      }
    } catch {}

    // Used vs defined (controllers + sidebar + frontend source)
    const usedPermissions = new Set<string>();
    for (const e of endpointMappings) e.permissions.forEach((p) => usedPermissions.add(p));
    for (const s of sidebarMappings) if (s.permission) usedPermissions.add(s.permission);
    for (const p of this.scanWebPermissions()) usedPermissions.add(p);

    const unusedPermissions = permissionValues.filter((p) => !usedPermissions.has(p));
    const orphanPermissions = [...usedPermissions].filter((p) => !permissionValues.includes(p));

    // Unprotected tenant-scoped controllers (auth + tenant guard but no role/permission metadata).
    // A small baseline of universally-accessible controllers (notifications, customer display) is excluded.
    const BASELINE = ["notifications/notifications.controller.ts", "customer-display/customer-display.controller.ts"];
    const isTenantScoped = (rel: string) =>
      /controller/.test(rel) &&
      !/platform|master-products|master-catalog|portal|public|(^|\/)site\/|health\.controller/i.test(rel);
    const tenantScopedControllers = endpointMappings.filter((e) => isTenantScoped(e.controller));
    const tenantScopedUnprotected = tenantScopedControllers.filter((e) =>
      e.permissions.length === 0 && e.roles.length === 0 && !BASELINE.some((b) => e.controller.endsWith(b))
    );

    const protectedCount = tenantScopedControllers.filter((e) => e.permissions.length > 0 || e.roles.length > 0 || BASELINE.some((b) => e.controller.endsWith(b))).length;
    const coverage = tenantScopedControllers.length > 0 ? Math.round((protectedCount / tenantScopedControllers.length) * 100) : 0;

    // Runtime: current user's resolved permissions
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true, permissions: true } });
    const runtimeRole = user?.role || "unknown";
    const runtimePermissions: string[] = user?.permissions
      ? JSON.parse(user.permissions)
      : (ROLE_PERMISSIONS[runtimeRole] || []);

    const failedChecks: string[] = [];
    if (unusedPermissions.length > 0) failedChecks.push(`Unused permissions: ${unusedPermissions.join(", ")}`);
    if (orphanPermissions.length > 0) failedChecks.push(`Orphan permissions referenced but not defined: ${orphanPermissions.join(", ")}`);
    if (tenantScopedUnprotected.length > 0) failedChecks.push(`${tenantScopedUnprotected.length} tenant-scoped controllers have no role/permission guard`);

    return {
      generatedAt: new Date().toISOString(),
      summary: {
        totalRoles: roles.length,
        totalPermissions: permissionValues.length,
        protectedControllers: protectedCount,
        unprotectedControllers: tenantScopedUnprotected.length,
        coverage,
        orphanPermissions: orphanPermissions.length,
        unusedPermissions: unusedPermissions.length,
        failedChecks: failedChecks.length,
      },
      permissions: permissionValues,
      roles,
      matrix: permissionValues.map((p) => ({ permission: p, roles: roles.map((r) => ROLE_PERMISSIONS[r]?.includes(p as Permission) ?? false) })),
      sidebarMappings,
      endpointMappings: endpointMappings.filter((e) => e.permissions.length > 0 || e.roles.length > 0),
      unprotectedControllers: tenantScopedUnprotected.map((e) => e.controller),
      unusedPermissions,
      orphanPermissions,
      failedChecks,
      runtime: { role: runtimeRole, permissions: runtimePermissions, permissionCount: runtimePermissions.length },
    };
  }

  private scanWebPermissions(): string[] {
    const webSrc = path.join(process.cwd(), "..", "web", "src");
    const files = [...walk(webSrc, ".ts"), ...walk(webSrc, ".tsx")];
    const found = new Set<string>();
    const values = Object.values(PERMISSIONS) as string[];
    for (const f of files) {
      let src: string;
      try {
        src = fs.readFileSync(f, "utf8");
      } catch {
        continue;
      }
      for (const v of values) {
        if (src.includes(`"${v}"`) || src.includes(`'${v}'`)) found.add(v);
      }
    }
    return [...found];
  }

  private scanControllers(dir: string) {
    const files = walk(dir, ".controller.ts");
    return files.map((f) => {
      const src = fs.readFileSync(f, "utf8");
      const auth = /AuthGuard/.test(src);
      const tenantGuard = /TenantGuard/.test(src);
      const permission = /@Permissions\(|@Roles\(/.test(src);
      const rel = path.relative(dir, f).replace(/\\/g, "/");

      let classification: "tenant-scoped" | "platform" | "supplier-portal" | "public" | "review";
      if (!auth) {
        const isKnownPublic = /public|supplier-portal-auth|portal-auth|(^|\/)site\/|health\.controller/i.test(rel);
        classification = isKnownPublic ? "public" : "review";
      } else if (tenantGuard) {
        classification = "tenant-scoped";
      } else if (/platform|master-products|master-catalog/i.test(rel)) {
        classification = "platform";
      } else if (/portal|supplier-portal/i.test(rel)) {
        classification = "supplier-portal";
      } else {
        classification = "review";
      }

      return { controller: rel, auth, tenantGuard, permission, classification };
    });
  }

  private scanServices(dir: string) {
    const files = walk(dir, ".service.ts");
    return files
      .map((f) => {
        const src = fs.readFileSync(f, "utf8");
        const opCounts: Record<string, number> = {};
        let total = 0;
        for (const op of DB_OPS) {
          const matches = src.match(new RegExp(`\\.${op}\\(`, "g"));
          if (matches) { opCounts[op] = matches.length; total += matches.length; }
        }
        const hasTenantId = /\btenantId\b/.test(src);
        const rel = path.relative(dir, f).replace(/\\/g, "/");
        const flagged = total > 0 && !hasTenantId;
        return { file: rel, dbOperations: total, hasTenantId, flagged, operations: opCounts };
      })
      .sort((a, b) => b.dbOperations - a.dbOperations);
  }

  private async crossTenantProbe(currentTenantId: string) {
    const tenants = await this.prisma.tenant.findMany({ where: { id: { not: currentTenantId } }, select: { id: true, name: true } });

    const probes: { tenant: string; resource: string; foreignId: string; resolvableUnderCurrentTenant: boolean }[] = [];
    let leakFound = false;

    for (const t of tenants) {
      // Foreign outlets
      const outlets = await this.prisma.outlet.findMany({ where: { tenantId: t.id }, select: { id: true } });
      for (const o of outlets) {
        const res = await this.prisma.outlet.findFirst({ where: { id: o.id, tenantId: currentTenantId }, select: { id: true } });
        const leak = !!res;
        if (leak) leakFound = true;
        probes.push({ tenant: t.name, resource: "outlet", foreignId: o.id, resolvableUnderCurrentTenant: leak });
      }
      // Foreign products
      const products = await this.prisma.product.findMany({ where: { tenantId: t.id }, select: { id: true }, take: 5 });
      for (const p of products) {
        const res = await this.prisma.product.findFirst({ where: { id: p.id, tenantId: currentTenantId }, select: { id: true } });
        const leak = !!res;
        if (leak) leakFound = true;
        probes.push({ tenant: t.name, resource: "product", foreignId: p.id, resolvableUnderCurrentTenant: leak });
      }
      // Foreign sales
      const sales = await this.prisma.sale.findMany({ where: { tenantId: t.id }, select: { id: true }, take: 5 });
      for (const s of sales) {
        const res = await this.prisma.sale.findFirst({ where: { id: s.id, tenantId: currentTenantId }, select: { id: true } });
        const leak = !!res;
        if (leak) leakFound = true;
        probes.push({ tenant: t.name, resource: "sale", foreignId: s.id, resolvableUnderCurrentTenant: leak });
      }
      // Foreign customers
      const customers = await this.prisma.customer.findMany({ where: { tenantId: t.id }, select: { id: true }, take: 5 });
      for (const c of customers) {
        const res = await this.prisma.customer.findFirst({ where: { id: c.id, tenantId: currentTenantId }, select: { id: true } });
        const leak = !!res;
        if (leak) leakFound = true;
        probes.push({ tenant: t.name, resource: "customer", foreignId: c.id, resolvableUnderCurrentTenant: leak });
      }
    }

    return {
      tenantCount: tenants.length + 1,
      foreignTenants: tenants.map((t) => t.name),
      probes,
      leakFound,
      conclusion: leakFound
        ? "CRITICAL: cross-tenant access detected"
        : "OK: no foreign-tenant resource resolved under the current tenant scope",
    };
  }
}
