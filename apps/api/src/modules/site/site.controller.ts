import { Controller, Get } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { FEATURE_MATRIX } from "../../common/feature-matrix";
import { BUSINESS_PRESETS } from "../onboarding/onboarding.service";

@Controller("public/site")
export class SiteController {
  constructor(private prisma: PrismaService) {}

  @Get()
  async get() {
    const plans = await this.prisma.plan.findMany({ orderBy: { monthlyPrice: "asc" } });
    const businessTypes = Object.entries(BUSINESS_PRESETS).map(([key, p]) => ({ key, label: p.label, description: p.description, modules: p.modules }));
    return { plans, features: FEATURE_MATRIX, businessTypes };
  }
}
