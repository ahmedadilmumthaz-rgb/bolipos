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

    // Platform admin operates cross-tenant — skip tenant scoping
    if (user?.role === "platform_admin") {
      return true;
    }

    if (!user?.tenantId) {
      throw new ForbiddenException("Tenant context required");
    }

    request.tenantId = user.tenantId;

    // Admin/Owner may switch outlet context via X-Outlet-Id header
    const headerOutletId = request.headers["x-outlet-id"];
    if (headerOutletId) {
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
      return true;
    }

    request.outletId = user.outletId;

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
