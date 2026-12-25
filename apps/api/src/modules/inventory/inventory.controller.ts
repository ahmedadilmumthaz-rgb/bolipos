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
import { InventoryService } from "./inventory.service";
import { CreateTransferDto } from "./dto/create-transfer.dto";
import { CreateBatchDto } from "./dto/create-batch.dto";
import { CreateStockCountDto } from "./dto/create-stock-count.dto";
import { WastageDto } from "./dto/wastage.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Controller("inventory")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class InventoryController {
  constructor(private inventoryService: InventoryService) {}

  // ── Stock ──────────────────────────────────────────────
  @Get("stock")
  getStock(@Req() req: AuthenticatedRequest) {
    return this.inventoryService.getStock(req.tenantId, req.outletId);
  }

  @Get("stock-alerts")
  getStockAlerts(@Req() req: AuthenticatedRequest) {
    return this.inventoryService.getStockAlerts(req.tenantId, req.outletId);
  }

  @Get("forecast")
  getForecast(@Req() req: AuthenticatedRequest) {
    return this.inventoryService.getForecast(req.tenantId, req.outletId);
  }

  @Get("expiring")
  getExpiringBatches(@Req() req: AuthenticatedRequest, @Query("days") days?: string) {
    return this.inventoryService.getExpiringBatches(req.tenantId, days ? parseInt(days, 10) : 30);
  }

  @Get("movements")
  getMovements(
    @Req() req: AuthenticatedRequest,
    @Query("productId") productId?: string,
    @Query("from") from?: string,
    @Query("to") to?: string
  ) {
    return this.inventoryService.getMovements(req.tenantId, productId, undefined, from, to);
  }

  @Post("adjust")
  @Permissions(PERMISSIONS.CAN_ADJUST_INVENTORY)
  adjustStock(
    @Body() body: { productId: string; quantity: number; type: string; notes?: string },
    @Req() req: AuthenticatedRequest
  ) {
    return this.inventoryService.adjustStock(req.tenantId, body.productId, body.quantity, body.type, body.notes, req.outletId);
  }

  // ── Transfers ──────────────────────────────────────────
  @Get("transfers")
  getTransfers(@Req() req: AuthenticatedRequest) {
    return this.inventoryService.getTransfers(req.tenantId);
  }

  @Post("transfers")
  createTransfer(@Body() body: CreateTransferDto, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.createTransfer(req.tenantId, body);
  }

  @Put("transfers/:id/accept")
  acceptTransfer(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.acceptTransfer(req.tenantId, id);
  }

  @Put("transfers/:id/cancel")
  cancelTransfer(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.cancelTransfer(req.tenantId, id);
  }

  // ── Batches ────────────────────────────────────────────
  @Get("batches")
  getBatches(
    @Req() req: AuthenticatedRequest,
    @Query("productId") productId?: string
  ) {
    return this.inventoryService.getBatches(req.tenantId, productId);
  }

  @Post("batches")
  createBatch(@Body() body: CreateBatchDto, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.createBatch(req.tenantId, body);
  }

  @Delete("batches/:id")
  deleteBatch(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.deleteBatch(req.tenantId, id);
  }

  // ── Stock Counts ───────────────────────────────────────
  @Get("stock-counts")
  getStockCounts(@Req() req: AuthenticatedRequest) {
    return this.inventoryService.getStockCounts(req.tenantId);
  }

  @Get("stock-counts/:id")
  getStockCount(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.getStockCount(req.tenantId, id);
  }

  @Post("stock-counts")
  createStockCount(@Body() body: CreateStockCountDto, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.createStockCount(req.tenantId, body);
  }

  @Put("stock-counts/:id/complete")
  completeStockCount(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.completeStockCount(req.tenantId, id);
  }

  @Put("stock-counts/:id/cancel")
  cancelStockCount(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.cancelStockCount(req.tenantId, id);
  }

  // ── Wastage ────────────────────────────────────────────
  @Post("wastage")
  logWastage(@Body() body: WastageDto, @Req() req: AuthenticatedRequest) {
    return this.inventoryService.logWastage(req.tenantId, body, req.outletId);
  }
}
