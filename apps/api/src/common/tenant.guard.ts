import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from "@nestjs/common";
import { PrismaService } from "./prisma.service";
import { isSwitchableRole } from "./outlet.util";
import { moduleForPath, planModules } from "./feature-matrix";

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    // Platform admin operates cross-tenant and has no outlet context. Scope any
    // tenant-scoped lookup to its own platform tenant so services never receive
    // an undefined tenantId (Prisma validation error).
    if (user?.role === "platform_admin") {
      request.tenantId = user.tenantId;
      request.outletId = undefined;
      return true;
    }

    if (!user?.tenantId) {
      throw new ForbiddenException("Tenant context required");
    }

    request.tenantId = user.tenantId;

    // Outlet context. The web client sends its current outlet as X-Outlet-Id.
    // - Same as the user's own assigned outlet → always allowed (not a switch).
    // - A different outlet → only switchable roles (administrator/owner/manager).
    // - No header → the user's assigned outlet (null for switchable roles = all outlets).
    const rawHeader = request.headers["x-outlet-id"];
    const headerOutletId = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    if (headerOutletId && headerOutletId !== user.outletId) {
      if (!isSwitchableRole(user?.role)) {
        throw new ForbiddenException("Your role cannot switch outlets");
      }
      const outlet = await this.prisma.outlet.findFirst({
        where: { id: headerOutletId, tenantId: user.tenantId },
        select: { id: true },
      });
      if (!outlet) {
        throw new ForbiddenException("Outlet not found in your store");
      }
      request.outletId = outlet.id;
    } else {
      request.outletId = user.outletId;
    }

    // Plan-level feature enforcement (skip for platform admin).
    const module = moduleForPath(request.path || request.url?.split("?")[0] || "");
    if (module) {
      const tenant = await this.prisma.tenant.findUnique({
        where: { id: user.tenantId },
        select: { assignedPlan: { select: { name: true } } },
      });
      const allowed = planModules(tenant?.assignedPlan?.name);
      if (!allowed.includes(module)) {
        throw new ForbiddenException(`The "${module}" module requires a higher plan.`);
      }
    }

    return true;
  }
}
