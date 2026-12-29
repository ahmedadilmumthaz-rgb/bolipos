import { Controller, Get, Post, Put, Delete, Param, Body, UseGuards, NotFoundException } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions, RolesGuard } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { PrismaService } from "../../common/prisma.service";
import { CreatePlanDto } from "./dto/update-tenant.dto";

@Controller("platform/plans")
@UseGuards(AuthGuard("jwt"), RolesGuard)
export class PlansController {
  constructor(private prisma: PrismaService) {}

  @Get()
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async findAll() {
    return this.prisma.plan.findMany({ orderBy: { monthlyPrice: "asc" } });
  }

  @Post()
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async create(@Body() body: CreatePlanDto) {
    return this.prisma.plan.create({ data: body });
  }

  @Put(":id")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async update(@Param("id") id: string, @Body() body: any) {
    const plan = await this.prisma.plan.findUnique({ where: { id } });
    if (!plan) throw new NotFoundException("Plan not found");
    return this.prisma.plan.update({ where: { id }, data: body });
  }

  @Delete(":id")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async remove(@Param("id") id: string) {
    const plan = await this.prisma.plan.findUnique({ where: { id } });
    if (!plan) throw new NotFoundException("Plan not found");
    // Unlink tenants first
    await this.prisma.tenant.updateMany({ where: { planId: id }, data: { planId: null } });
    return this.prisma.plan.delete({ where: { id } });
  }
}
