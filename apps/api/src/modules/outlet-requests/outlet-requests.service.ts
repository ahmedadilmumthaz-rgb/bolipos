import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { InventoryService } from "../inventory/inventory.service";
import { ReplenishmentService } from "../replenishment/replenishment.service";
import { CreateOutletStockRequestDto } from "./dto/create-outlet-request.dto";

@Injectable()
export class OutletRequestsService {
  constructor(
    private prisma: PrismaService,
    private inventoryService: InventoryService,
    private replenishmentService: ReplenishmentService,
  ) {}

  private include() {
    return {
      requestingOutlet: { select: { id: true, name: true, code: true } },
      supplyingOutlet: { select: { id: true, name: true, code: true } },
      items: {
        include: { product: { select: { id: true, name: true, sku: true } } },
      },
    };
  }

  async list(tenantId: string, status?: string) {
    return this.prisma.outletStockRequest.findMany({
      where: { tenantId, ...(status ? { status } : {}) },
      include: this.include(),
      orderBy: { createdAt: "desc" },
    });
  }

  async findOne(tenantId: string, id: string) {
    const req = await this.prisma.outletStockRequest.findFirst({
      where: { id, tenantId },
      include: this.include(),
    });
    if (!req) throw new NotFoundException("Request not found");
    return req;
  }

  async create(tenantId: string, dto: CreateOutletStockRequestDto, userId: string, defaultRequestingOutletId?: string) {
    const requestingOutletId = dto.requestingOutletId || defaultRequestingOutletId;
    if (!requestingOutletId) throw new BadRequestException("A requesting outlet is required");
    if (dto.supplyingOutletId === requestingOutletId) throw new BadRequestException("Requesting and supplying outlets must differ");
    if (!dto.items?.length) throw new BadRequestException("At least one item is required");

    const ids = dto.items.map((i) => i.productId);
    const products = await this.prisma.product.findMany({ where: { id: { in: ids }, tenantId } });
    if (products.length !== ids.length) throw new NotFoundException("One or more products not found");

    const requestNumber = await this.nextRequestNumber(tenantId);
    return this.prisma.outletStockRequest.create({
      data: {
        tenantId,
        requestNumber,
        requestingOutletId,
        supplyingOutletId: dto.supplyingOutletId,
        notes: dto.notes,
        requestedById: userId,
        items: { create: dto.items.map((i) => ({ productId: i.productId, quantity: i.quantity })) },
      },
      include: this.include(),
    });
  }

  async update(tenantId: string, id: string, dto: CreateOutletStockRequestDto) {
    const existing = await this.findOne(tenantId, id);
    if (existing.status !== "draft") throw new BadRequestException("Only draft requests can be edited");

    if (dto.supplyingOutletId === existing.requestingOutletId) throw new BadRequestException("Requesting and supplying outlets must differ");

    return this.prisma.$transaction(async (tx) => {
      if (dto.items?.length) {
        await tx.outletStockRequestItem.deleteMany({ where: { requestId: id } });
      }
      return tx.outletStockRequest.update({
        where: { id },
        data: {
          supplyingOutletId: dto.supplyingOutletId,
          notes: dto.notes,
          ...(dto.items?.length
            ? { items: { create: dto.items.map((i) => ({ productId: i.productId, quantity: i.quantity })) } }
            : {}),
        },
        include: this.include(),
      });
    });
  }

  async submit(tenantId: string, id: string) {
    const existing = await this.findOne(tenantId, id);
    if (existing.status !== "draft") throw new BadRequestException("Only draft requests can be submitted");
    return this.prisma.outletStockRequest.update({ where: { id }, data: { status: "submitted" }, include: this.include() });
  }

  async approve(tenantId: string, id: string, userId: string) {
    const existing = await this.findOne(tenantId, id);
    if (existing.status !== "submitted") throw new BadRequestException("Only submitted requests can be approved");

    const items = existing.items.map((i) => ({ productId: i.productId, quantity: i.quantity }));

    const transfer = await this.inventoryService.createTransfer(tenantId, {
      sourceOutletId: existing.supplyingOutletId,
      destOutletId: existing.requestingOutletId,
      items,
      notes: `Auto-generated from request ${existing.requestNumber}`,
    });

    return this.prisma.outletStockRequest.update({
      where: { id },
      data: { status: "approved", approvedById: userId, approvedAt: new Date(), transferId: transfer.id },
      include: this.include(),
    });
  }

  async reject(tenantId: string, id: string, userId: string) {
    const existing = await this.findOne(tenantId, id);
    if (existing.status !== "submitted") throw new BadRequestException("Only submitted requests can be rejected");
    return this.prisma.outletStockRequest.update({
      where: { id },
      data: { status: "rejected", approvedById: userId, rejectedAt: new Date() },
      include: this.include(),
    });
  }

  async fulfill(tenantId: string, id: string) {
    const existing = await this.findOne(tenantId, id);
    if (existing.status !== "approved") throw new BadRequestException("Only approved requests can be fulfilled");
    if (!existing.transferId) throw new BadRequestException("No linked transfer to fulfill");

    await this.inventoryService.acceptTransfer(tenantId, existing.transferId);

    return this.prisma.outletStockRequest.update({
      where: { id },
      data: { status: "fulfilled", fulfilledAt: new Date() },
      include: this.include(),
    });
  }

  async cancel(tenantId: string, id: string) {
    const existing = await this.findOne(tenantId, id);
    if (!["draft", "submitted"].includes(existing.status)) throw new BadRequestException("Only draft or submitted requests can be cancelled");
    return this.prisma.outletStockRequest.update({ where: { id }, data: { status: "cancelled" }, include: this.include() });
  }

  /** Deterministic cross-outlet transfer suggestions, derived from the replenishment plan. */
  async suggestions(tenantId: string) {
    const plan = await this.replenishmentService.getPlan(tenantId, null);
    return {
      generatedAt: plan.generatedAt,
      outlets: plan.outlets,
      opportunities: plan.transferOpportunities,
      insights: plan.insights.filter((i) => i.id === "replenishment-transfer-first"),
    };
  }

  private async nextRequestNumber(tenantId: string): Promise<string> {
    const count = await this.prisma.outletStockRequest.count({ where: { tenantId } });
    return `REQ-${String(count + 1).padStart(5, "0")}`;
  }
}
