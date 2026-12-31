import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Req,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { CustomersService } from "./customers.service";
import { CreateCustomerDto } from "./dto/create-customer.dto";
import { UpdateCustomerDto } from "./dto/update-customer.dto";
import { ReceivePaymentDto } from "./dto/receive-payment.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Controller("customers")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class CustomersController {
  constructor(private customersService: CustomersService) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest) {
    return this.customersService.findAll(req.tenantId);
  }

  @Get("paginated")
  findAllPaginated(
    @Req() req: AuthenticatedRequest,
    @Query("search") search?: string,
    @Query("skip") skip?: string,
    @Query("take") take?: string,
  ) {
    return this.customersService.findAllPaginated(req.tenantId, search, skip ? parseInt(skip, 10) : undefined, take ? parseInt(take, 10) : undefined);
  }

  @Get(":id/credit-transactions")
  getCreditTransactions(
    @Param("id") id: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Req() req?: AuthenticatedRequest
  ) {
    return this.customersService.getCreditTransactions(id, req!.tenantId, { from, to });
  }

  @Get(":id/sales")
  getSales(
    @Param("id") id: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Req() req?: AuthenticatedRequest
  ) {
    return this.customersService.getSales(id, req!.tenantId, { from, to });
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_CUSTOMERS)
  @Post(":id/receive-payment")
  receivePayment(
    @Param("id") id: string,
    @Body() body: ReceivePaymentDto,
    @Req() req: AuthenticatedRequest
  ) {
    return this.customersService.receivePayment(req.tenantId, id, body);
  }

  @Get("stats")
  getStats(@Req() req: AuthenticatedRequest) {
    return this.customersService.getStats(req.tenantId);
  }

  @Get(":id/profile")
  getProfile(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.customersService.getProfile(id, req.tenantId);
  }

  @Get(":id/bills")
  getBills(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.customersService.getBills(id, req.tenantId);
  }

  @Get(":id/timeline")
  getTimeline(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.customersService.getTimeline(id, req.tenantId);
  }

  @Get(":id")
  findOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.customersService.findOne(id, req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_CUSTOMERS)
  @Post()
  create(@Body() body: CreateCustomerDto, @Req() req: AuthenticatedRequest) {
    return this.customersService.create(req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_CUSTOMERS)
  @Put(":id")
  update(@Param("id") id: string, @Body() body: UpdateCustomerDto, @Req() req: AuthenticatedRequest) {
    return this.customersService.update(id, req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_CUSTOMERS)
  @Delete(":id")
  remove(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.customersService.remove(id, req.tenantId);
  }
}
