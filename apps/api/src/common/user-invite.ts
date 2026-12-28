import { PrismaService } from "./prisma.service";
import { MailService } from "./mail.service";

export interface InviteUserInput {
  name: string;
  email: string;
  role: string;
  outletId?: string | null;
}

/**
 * Email a newly added user their sign-in details: store name, store ID,
 * outlet + outlet code, role, and who added them. Tries the tenant's own
 * mail config first and falls back to platform mail.
 */
export async function sendUserInviteEmail(
  prisma: PrismaService,
  mailService: MailService,
  tenantId: string,
  user: InviteUserInput,
  addedById?: string,
) {
  const [tenant, outlet, actor] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, storeId: true } }),
    user.outletId
      ? prisma.outlet.findFirst({ where: { id: user.outletId, tenantId }, select: { name: true, code: true } })
      : Promise.resolve(null),
    addedById
      ? prisma.user.findUnique({ where: { id: addedById }, select: { name: true } })
      : Promise.resolve(null),
  ]);
  if (!tenant) return;

  const vars = {
    name: user.name,
    email: user.email,
    role: user.role.replace(/_/g, " "),
    storeName: tenant.name,
    storeId: tenant.storeId,
    outletName: outlet?.name || "All outlets",
    outletCode: outlet?.code || "—",
    addedBy: actor?.name || "An administrator",
    loginUrl: `${process.env.FRONTEND_URL || "http://localhost:3000"}/login`,
  };

  try {
    await mailService.sendTenantTemplate(tenantId, "user-invite", user.email, vars);
  } catch {
    // Tenant mail not configured — fall back to the platform mail provider.
    await mailService.sendPlatformTemplate("user-invite", user.email, vars);
  }
}
