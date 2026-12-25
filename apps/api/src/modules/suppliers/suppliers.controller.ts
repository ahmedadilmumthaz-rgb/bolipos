import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  Req,
  BadRequestException,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import * as bcrypt from "bcrypt";
import { TenantGuard } from "../../common/tenant.guard";
import { PrismaService } from "../../common/prisma.service";
import { SuppliersService } from "./suppliers.service";
import { CreateSupplierDto } from "./dto/create-supplier.dto";
import { UpdateSupplierDto } from "./dto/update-supplier.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Permissions(PERMISSIONS.CAN_MANAGE_PURCHASING)
@Controller("suppliers")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class SuppliersController {
  constructor(
    private suppliersService: SuppliersService,
    private prisma: PrismaService,
  ) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest) {
    return this.suppliersService.findAll(req.tenantId);
  }

  @Get(":id")
  findOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.suppliersService.findOne(id, req.tenantId);
  }

  @Post()
  create(@Body() body: CreateSupplierDto, @Req() req: AuthenticatedRequest) {
    return this.suppliersService.create(req.tenantId, body);
  }

  @Put(":id")
  update(
    @Param("id") id: string,
    @Body() body: UpdateSupplierDto,
    @Req() req: AuthenticatedRequest
  ) {
    return this.suppliersService.update(id, req.tenantId, body);
  }

  @Delete(":id")
  remove(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.suppliersService.remove(id, req.tenantId);
  }

  @Post(":id/portal-users")
  async createPortalUser(
    @Param("id") id: string,
    @Body() body: { email: string; password: string },
    @Req() req: AuthenticatedRequest
  ) {
    if (!body.email?.trim() || !body.password) {
      throw new BadRequestException("Email and password are required");
    }
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, tenantId: req.tenantId },
    });
    if (!supplier) throw new BadRequestException("Supplier not found");
    return this.prisma.supplierUser.create({
      data: {
        supplierId: id,
        email: body.email.trim().toLowerCase(),
        password: await bcrypt.hash(body.password, 12),
        isActive: true,
      },
      select: { id: true, email: true, isActive: true, createdAt: true },
    });
  }

  @Get(":id/portal-users")
  async listPortalUsers(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, tenantId: req.tenantId },
    });
    if (!supplier) throw new BadRequestException("Supplier not found");
    return this.prisma.supplierUser.findMany({
      where: { supplierId: id },
      select: { id: true, email: true, isActive: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    });
  }

  @Delete(":id/portal-users/:userId")
  async removePortalUser(
    @Param("id") id: string,
    @Param("userId") userId: string,
    @Req() req: AuthenticatedRequest
  ) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, tenantId: req.tenantId },
    });
    if (!supplier) throw new BadRequestException("Supplier not found");
    const user = await this.prisma.supplierUser.findFirst({
      where: { id: userId, supplierId: id },
    });
    if (!user) throw new BadRequestException("Portal user not found");
    await this.prisma.supplierUser.delete({ where: { id: userId } });
    return { message: "Portal user removed" };
  }
}
