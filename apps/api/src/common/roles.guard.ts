import { Injectable, CanActivate, ExecutionContext, ForbiddenException, SetMetadata } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { PrismaService } from "./prisma.service";
import { ROLE_PERMISSIONS, Permission } from "./permissions";

export const ROLES_KEY = "roles";
export const PERMISSIONS_KEY = "permissions";
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
export const Permissions = (...perms: Permission[]) => SetMetadata(PERMISSIONS_KEY, perms);

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private prisma: PrismaService
  ) {}

  private async getRolePermissions(tenantId: string, role: string): Promise<string[]> {
    const settings = await this.prisma.tenantSettings.findUnique({
      where: { tenantId },
      select: { rolePermissions: true },
    });
    if (settings?.rolePermissions) {
      try {
        const overrides = JSON.parse(settings.rolePermissions);
        if (overrides[role]) return overrides[role];
      } catch {}
    }
    return ROLE_PERMISSIONS[role] || [];
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const requiredPermissions = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // No restrictions — allow
    if ((!requiredRoles || requiredRoles.length === 0) && (!requiredPermissions || requiredPermissions.length === 0)) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const userId = request.user?.id;
    // If user not yet authenticated (global guard runs before AuthGuard), skip check
    if (!userId) return true;

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, permissions: true, isActive: true, tenantId: true },
    });
    if (!user) throw new ForbiddenException("User not found");
    if (!user.isActive) throw new ForbiddenException("Account suspended");

    // Platform admin bypasses all role/permission checks
    if (user.role === "platform_admin") return true;

    // Session role comes from the JWT — for store-switched sessions this is the
    // per-store role (TenantUser.role); for home-tenant sessions it equals user.role.
    const sessionRole: string = request.user?.role || user.role;
    const sessionTenantId: string = request.user?.tenantId || user.tenantId;

    // Check role-based access
    if (requiredRoles && requiredRoles.length > 0) {
      if (!requiredRoles.includes(sessionRole)) {
        throw new ForbiddenException(`Requires one of roles: ${requiredRoles.join(", ")}`);
      }
      return true;
    }

    // Check permission-based access
    if (requiredPermissions && requiredPermissions.length > 0) {
      const userPermissions: string[] = user.permissions
        ? JSON.parse(user.permissions)
        : await this.getRolePermissions(sessionTenantId, sessionRole);

      const hasAll = requiredPermissions.every((p) => userPermissions.includes(p));
      if (!hasAll) {
        throw new ForbiddenException(`Missing required permissions: ${requiredPermissions.join(", ")}`);
      }
    }

    return true;
  }
}
