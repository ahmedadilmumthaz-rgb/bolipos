import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";

@Injectable()
export class SupplierPortalGuard implements CanActivate {
  constructor(private prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user?.supplierId) {
      throw new ForbiddenException("Supplier portal access required");
    }

    const supplierUser = await this.prisma.supplierUser.findUnique({
      where: { id: user.id },
      include: { supplier: true },
    });
    if (!supplierUser) throw new ForbiddenException("Supplier account not found");
    if (!supplierUser.isActive) throw new ForbiddenException("Supplier account suspended");

    request.supplierId = supplierUser.supplierId;
    request.supplierUserId = supplierUser.id;
    request.tenantId = supplierUser.supplier.tenantId;

    return true;
  }
}