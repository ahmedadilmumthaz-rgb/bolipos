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
import { TenantGuard } from "../../common/tenant.guard";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { AccountingService } from "./accounting.service";
import { CreateAccountDto } from "./dto/create-account.dto";
import { UpdateAccountDto } from "./dto/update-account.dto";
import { CreateJournalEntryDto } from "./dto/create-journal-entry.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Controller()
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class AccountingController {
  constructor(private accountingService: AccountingService) {}

  @Get("accounts")
  @Permissions(PERMISSIONS.CAN_VIEW_ACCOUNTING)
  findAllAccounts(@Req() req: AuthenticatedRequest) {
    return this.accountingService.findAllAccounts(req.tenantId);
  }

  @Post("accounts")
  createAccount(@Body() body: CreateAccountDto, @Req() req: AuthenticatedRequest) {
    return this.accountingService.createAccount(req.tenantId, body);
  }

  @Put("accounts/:id")
  updateAccount(@Param("id") id: string, @Body() body: UpdateAccountDto, @Req() req: AuthenticatedRequest) {
    return this.accountingService.updateAccount(id, req.tenantId, body);
  }

  @Delete("accounts/:id")
  removeAccount(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.accountingService.removeAccount(id, req.tenantId);
  }

  @Get("journal-entries")
  findAllEntries(@Req() req: AuthenticatedRequest) {
    return this.accountingService.findAllEntries(req.tenantId);
  }

  @Post("journal-entries")
  createEntry(@Body() body: CreateJournalEntryDto, @Req() req: AuthenticatedRequest) {
    return this.accountingService.createEntry(req.tenantId, body);
  }

  @Get("reports/income-statement")
  incomeStatement(
    @Query("from") from: string,
    @Query("to") to: string,
    @Req() req: AuthenticatedRequest
  ) {
    return this.accountingService.incomeStatement(req.tenantId, from, to);
  }

  @Get("reports/balance-sheet")
  balanceSheet(@Req() req: AuthenticatedRequest) {
    return this.accountingService.balanceSheet(req.tenantId);
  }

  @Get("reports/cash-flow")
  cashFlow(
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Req() req?: AuthenticatedRequest
  ) {
    return this.accountingService.cashFlow(req!.tenantId, from, to);
  }
}
