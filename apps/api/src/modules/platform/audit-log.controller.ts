import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions, RolesGuard } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { PrismaService } from "../../common/prisma.service";

@Controller("platform/audit-log")
@UseGuards(AuthGuard("jwt"), RolesGuard)
export class AuditLogController {
  constructor(private prisma: PrismaService) {}

  @Get()
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async findAll(@Query("skip") skip?: string, @Query("take") take?: string) {
    const page = parseInt(skip || "0", 10);
    const limit = Math.min(parseInt(take || "100", 10), 200);

    const [data, total] = await Promise.all([
      this.prisma.platformAuditLog.findMany({
        orderBy: { createdAt: "desc" },
        skip: page,
        take: limit,
      }),
      this.prisma.platformAuditLog.count(),
    ]);
    return { data, total };
  }
}
