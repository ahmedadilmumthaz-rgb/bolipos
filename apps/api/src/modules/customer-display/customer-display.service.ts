import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";

@Injectable()
export class CustomerDisplayService {
  constructor(private prisma: PrismaService) {}

  async generateToken(tenantId: string) {
    const { randomUUID } = await import("crypto");
    const token = randomUUID();
    await this.prisma.tenantSettings.upsert({
      where: { tenantId },
      update: { displayToken: token, displayEnabled: true },
      create: { tenantId, displayToken: token, displayEnabled: true },
    });
    return { token };
  }

  async getSettings(tenantId: string) {
    const settings = await this.prisma.tenantSettings.findUnique({
      where: { tenantId },
      select: { displayToken: true, displayEnabled: true, businessName: true, gstRegNo: true },
    });
    if (!settings) throw new NotFoundException("Settings not found");
    return settings;
  }

  async verifyToken(token: string) {
    const settings = await this.prisma.tenantSettings.findUnique({
      where: { displayToken: token },
      select: { tenantId: true, businessName: true, gstRegNo: true, displayEnabled: true },
    });
    if (!settings || !settings.displayEnabled) throw new NotFoundException("Invalid or disabled token");
    return { tenantId: settings.tenantId, businessName: settings.businessName || "Store", gstRegNo: settings.gstRegNo || "" };
  }
}
