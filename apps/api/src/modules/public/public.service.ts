import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { applyProductOverrides, getProductOverrides, getSettingsForContext } from "../../common/outlet.util";
import { getTaxConfig, productTaxRate, roundMoney } from "../../common/tax.util";
import { EventsGateway } from "../../common/events.gateway";
import { CreateBookingDto } from "./dto/create-booking.dto";

@Injectable()
export class PublicService {
  constructor(
    private prisma: PrismaService,
    private events: EventsGateway
  ) {}

  async getInvoice(id: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id },
      include: { customer: true, items: true, sales: { include: { sale: { select: { id: true, total: true, createdAt: true } } } } },
    });
    if (!invoice) throw new NotFoundException("Invoice not found");

    const settings = await this.prisma.tenantSettings.findUnique({
      where: { tenantId: invoice.tenantId },
    });

    return { invoice, settings: { businessName: settings?.businessName, businessAddress: settings?.businessAddress, businessPhone: settings?.businessPhone, businessEmail: settings?.businessEmail, gstRegNo: settings?.gstRegNo, businessRegNo: settings?.businessRegNo, taxName: settings?.taxName, gstRate: settings?.gstRate, defaultTaxRate: settings?.defaultTaxRate, taxInclusivePricing: settings?.taxInclusivePricing, receiptLogo: settings?.receiptLogo, currency: settings?.currency || "MVR", defaultTerms: settings?.defaultTerms, publicNotes: settings?.publicNotes, documentFooter: settings?.documentFooter, documentShowQR: settings?.documentShowQR } };
  }

  async getQuote(id: string) {
    const quote = await this.prisma.quote.findUnique({
      where: { id },
      include: { customer: true, items: true },
    });
    if (!quote) throw new NotFoundException("Quote not found");

    const settings = await this.prisma.tenantSettings.findUnique({
      where: { tenantId: quote.tenantId },
    });

    return { quote, settings: { businessName: settings?.businessName, businessAddress: settings?.businessAddress, businessPhone: settings?.businessPhone, businessEmail: settings?.businessEmail, gstRegNo: settings?.gstRegNo, businessRegNo: settings?.businessRegNo, taxName: settings?.taxName, gstRate: settings?.gstRate, defaultTaxRate: settings?.defaultTaxRate, taxInclusivePricing: settings?.taxInclusivePricing, receiptLogo: settings?.receiptLogo, currency: settings?.currency || "MVR", defaultTerms: settings?.defaultTerms, publicNotes: settings?.publicNotes, documentFooter: settings?.documentFooter, documentShowQR: settings?.documentShowQR } };
  }

  async getReceipt(slug: string) {
    const sale = await this.prisma.sale.findUnique({
      where: { receiptSlug: slug },
      include: { items: true, customer: true },
    });
    if (!sale) throw new NotFoundException("Receipt not found");

    const settings = await getSettingsForContext(this.prisma, sale.tenantId, sale.outletId);

    return {
      businessName: settings?.businessName || "",
      businessAddress: settings?.businessAddress || "",
      businessPhone: settings?.businessPhone || "",
      businessEmail: settings?.businessEmail || "",
      gstRegNo: settings?.gstRegNo || "",
      taxName: settings?.taxName || "GST",
      taxInclusivePricing: !!settings?.taxInclusivePricing,
      businessRegNo: settings?.businessRegNo || "",
      receiptHeader: settings?.receiptHeader || "",
      receiptFooter: settings?.receiptFooter || "",
      receiptLogo: settings?.receiptLogo || "",
      receiptColor: settings?.receiptColor || "#6366f1",
      currency: settings?.currency || "MVR",
      sale: {
        id: sale.id,
        receiptSlug: sale.receiptSlug,
        customerName: sale.customer?.name || null,
        createdAt: sale.createdAt,
        items: sale.items.map((i) => ({
          productName: i.productName,
          quantity: i.quantity,
          totalPrice: i.totalPrice,
        })),
        subtotal: sale.subtotal,
        discount: sale.discount,
        tax: sale.tax,
        total: sale.total,
        paymentMethod: sale.paymentMethod,
      },
    };
  }

  async getMenu(slug: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { slug } });
    if (!tenant || tenant.status === "archived")
      throw new NotFoundException("Tenant not found");

    const [categories, products] = await Promise.all([
      this.prisma.category.findMany({
        where: { tenantId: tenant.id },
        orderBy: { sortOrder: "asc" },
      }),
      this.prisma.product.findMany({
        where: { tenantId: tenant.id },
        include: {
          modifierGroups: {
            include: { modifiers: true },
            orderBy: { sortOrder: "asc" },
          },
        },
        orderBy: { name: "asc" },
      }),
    ]);

    return {
      tenant: { name: tenant.name, slug: tenant.slug },
      categories,
      products,
    };
  }

  async submitOrder(body: {
    tenantSlug: string;
    tableHash: string;
    items: { productId: string; quantity: number; modifiers?: string }[];
    customerName?: string;
    note?: string;
  }) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug: body.tenantSlug },
    });
    if (!tenant || tenant.status === "archived")
      throw new NotFoundException("Tenant not found");

    const table = await this.prisma.restaurantTable.findUnique({
      where: { qrHash: body.tableHash },
    });
    if (!table || table.tenantId !== tenant.id)
      throw new NotFoundException("Table not found");

    if (!body.items || body.items.length === 0)
      throw new BadRequestException("Order must contain at least one item");

    const user = await this.prisma.user.findFirst({
      where: { tenantId: tenant.id, isActive: true },
      orderBy: { createdAt: "asc" },
    });
    if (!user) throw new NotFoundException("No active user found for tenant");

    const productIds = [...new Set(body.items.map((i) => i.productId))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, tenantId: tenant.id },
      include: { taxGroup: true },
    });
    const overrides = await getProductOverrides(this.prisma, tenant.id, table.outletId);
    applyProductOverrides(products as any, overrides);
    const productMap = new Map(products.map((p) => [p.id, p]));
    const taxCfg = await getTaxConfig(this.prisma, tenant.id, table.outletId);

    let subtotal = 0;
    let tax = 0;
    const saleItems: {
      productId: string;
      productName: string;
      quantity: number;
      unitPrice: number;
      totalPrice: number;
      modifiers?: string;
    }[] = [];

    for (const item of body.items) {
      const product = productMap.get(item.productId);
      if (!product)
        throw new NotFoundException(`Product ${item.productId} not found`);
      const totalPrice = product.sellingPrice * item.quantity;
      subtotal += totalPrice;
      const rate = productTaxRate(product as any, taxCfg.rate);
      if (rate) tax += taxCfg.inclusive ? (totalPrice * rate) / (100 + rate) : (totalPrice * rate) / 100;
      saleItems.push({
        productId: product.id,
        productName: product.name,
        quantity: item.quantity,
        unitPrice: product.sellingPrice,
        totalPrice,
        modifiers: item.modifiers || undefined,
      });
    }

    subtotal = roundMoney(subtotal);
    tax = roundMoney(tax);
    // Inclusive prices already contain tax — never add it on top.
    const total = roundMoney(taxCfg.inclusive ? subtotal : subtotal + tax);

    const sale = await this.prisma.sale.create({
      data: {
        tenantId: tenant.id,
        outletId: table.outletId,
        userId: user.id,
        tableId: table.id,
        subtotal,
        discount: 0,
        tax,
        total,
        status: "pending",
        paymentMethod: "cash",
        note: body.note || "Ordered via QR",
        items: { create: saleItems },
      },
    });

    await this.prisma.restaurantTable.update({
      where: { id: table.id },
      data: { status: "occupied" },
    });

    const kitchenItems = saleItems.map((i) => ({
      name: i.productName,
      qty: i.quantity,
      modifiers: i.modifiers || "",
      status: "new",
    }));

    const kitchenOrder = await this.prisma.kitchenOrder.create({
      data: {
        tenantId: tenant.id,
        saleId: sale.id,
        tableName: table.name,
        items: JSON.stringify(kitchenItems),
        status: "new",
        note: body.customerName
          ? `Customer: ${body.customerName}`
          : undefined,
      },
    });

    const updatedTable = await this.prisma.restaurantTable.findUnique({
      where: { id: table.id },
    });
    if (updatedTable) {
      this.events.emitTableUpdate(tenant.id, updatedTable);
    }

    return { sale, kitchenOrder };
  }

  async submitDeliveryOrder(body: {
    tenantSlug: string;
    items: { productId: string; quantity: number }[];
    customerName: string;
    phone: string;
    address: string;
    note?: string;
  }) {
    const tenant = await this.prisma.tenant.findUnique({ where: { slug: body.tenantSlug } });
    if (!tenant || tenant.status === "archived") throw new NotFoundException("Tenant not found");
    if (!body.items || body.items.length === 0) throw new BadRequestException("Order must contain at least one item");

    const productIds = [...new Set(body.items.map((i) => i.productId))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, tenantId: tenant.id },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    const orderItems: { name: string; qty: number; price: number }[] = [];
    let subtotal = 0;

    for (const item of body.items) {
      const product = productMap.get(item.productId);
      if (!product) throw new NotFoundException(`Product ${item.productId} not found`);
      const lineTotal = product.sellingPrice * item.quantity;
      subtotal += lineTotal;
      orderItems.push({ name: product.name, qty: item.quantity, price: product.sellingPrice });
    }

    const deliveryFee = Math.max(10, subtotal * 0.05);
    const total = subtotal + deliveryFee;

    const orderCount = await this.prisma.deliveryOrder.count({ where: { tenantId: tenant.id } });
    const deliveryNumber = `DO-${String(orderCount + 1).padStart(5, "0")}`;

    const order = await this.prisma.deliveryOrder.create({
      data: {
        tenantId: tenant.id,
        deliveryNumber,
        customerName: body.customerName,
        phone: body.phone,
        address: body.address,
        items: JSON.stringify(orderItems),
        total,
        deliveryFee,
        note: body.note,
        status: "pending",
      },
    });

    return order;
  }

  private toMinutes(time: string): number {
    const [h, m] = (time || "00:00").split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  private formatMinutes(min: number): string {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }

  async getBookingInfo(slug: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { slug } });
    if (!tenant || tenant.status === "archived")
      throw new NotFoundException("Tenant not found");

    const outlets = await this.prisma.outlet.findMany({
      where: { tenantId: tenant.id, isActive: true },
      orderBy: { name: "asc" },
    });
    const settings = await this.prisma.outletSettings.findMany({
      where: { outletId: { in: outlets.map((o) => o.id) } },
    });
    const settingsMap = new Map(settings.map((s) => [s.outletId, s]));

    return {
      tenant: { name: tenant.name, slug: tenant.slug },
      outlets: outlets.map((o) => ({
        id: o.id,
        name: o.name,
        businessName: settingsMap.get(o.id)?.businessName || o.name,
        openingHour: settingsMap.get(o.id)?.openingHour || "11:00",
        closingHour: settingsMap.get(o.id)?.closingHour || "23:00",
      })),
    };
  }

  async getBookingSlots(
    slug: string,
    opts: { date?: string; guests?: number; outletId?: string }
  ) {
    const tenant = await this.prisma.tenant.findUnique({ where: { slug } });
    if (!tenant || tenant.status === "archived")
      throw new NotFoundException("Tenant not found");

    if (!opts.date) throw new BadRequestException("date is required");
    const g = Math.max(1, Math.min(opts.guests || 2, 50));
    const todayIso = new Date().toISOString().split("T")[0];

    let outletIds: string[];
    if (opts.outletId) {
      const outlet = await this.prisma.outlet.findFirst({
        where: { id: opts.outletId, tenantId: tenant.id, isActive: true },
      });
      if (!outlet) throw new NotFoundException("Outlet not found");
      outletIds = [outlet.id];
    } else {
      const outlets = await this.prisma.outlet.findMany({
        where: { tenantId: tenant.id, isActive: true },
      });
      outletIds = outlets.map((o) => o.id);
    }

    const settings = await this.prisma.outletSettings.findMany({
      where: { outletId: { in: outletIds } },
    });
    const settingsMap = new Map(settings.map((s) => [s.outletId, s]));

    const tables = await this.prisma.restaurantTable.findMany({
      where: {
        tenantId: tenant.id,
        OR: [{ outletId: { in: outletIds } }, { outletId: null }],
        seats: { gte: g },
        status: { notIn: ["disabled", "closed"] },
      },
      include: { floor: true, section: true },
    });

    const start = new Date(opts.date + "T00:00:00.000Z");
    start.setHours(0, 0, 0, 0);
    const end = new Date(opts.date + "T00:00:00.000Z");
    end.setHours(23, 59, 59, 999);
    const reservations = await this.prisma.reservation.findMany({
      where: {
        tenantId: tenant.id,
        date: { gte: start, lte: end },
        status: { notIn: ["cancelled", "completed"] },
      },
    });
    const resByTable = new Map<string, typeof reservations>();
    for (const r of reservations) {
      if (!r.tableId) continue;
      const arr = resByTable.get(r.tableId) || [];
      arr.push(r);
      resByTable.set(r.tableId, arr);
    }

    const blockMin = 120;
    const conflicts = (tableId: string, slotStartMin: number) => {
      const slotEnd = slotStartMin + blockMin;
      for (const r of resByTable.get(tableId) || []) {
        const rs = this.toMinutes(r.time);
        const re = rs + blockMin;
        if (slotStartMin < re && slotEnd > rs) return true;
      }
      return false;
    };

    const inUseStatuses = ["occupied", "food_preparing", "waiting_payment", "bill_requested", "cleaning", "reserved"];
    const usableTables = tables.filter((t) => {
      if (opts.date === todayIso && inUseStatuses.includes(t.status)) return false;
      return true;
    });

    const slots: {
      time: string;
      availableTables: { id: string; name: string; seats: number; section?: string | null; floor?: string | null }[];
    }[] = [];
    const slotMinutes = 30;

    for (const outletId of outletIds) {
      const s = settingsMap.get(outletId);
      const open = s?.openingHour ? this.toMinutes(s.openingHour) : 11 * 60;
      const close = s?.closingHour ? this.toMinutes(s.closingHour) : 23 * 60;
      for (let t = open; t + blockMin <= close; t += slotMinutes) {
        const time = this.formatMinutes(t);
        const available = usableTables
          .filter((tb) => (tb.outletId === outletId || tb.outletId === null) && !conflicts(tb.id, t))
          .map((tb) => ({
            id: tb.id,
            name: tb.name,
            seats: tb.seats,
            section: tb.section?.name || null,
            floor: tb.floor?.name || null,
          }));
        const existing = slots.find((sl) => sl.time === time);
        if (existing) existing.availableTables.push(...available);
        else slots.push({ time, availableTables: available });
      }
    }
    slots.sort((a, b) => (a.time < b.time ? -1 : 1));

    return { tenant: { name: tenant.name, slug: tenant.slug }, date: opts.date, guests: g, slots };
  }

  async createBooking(body: CreateBookingDto) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug: body.tenantSlug },
    });
    if (!tenant || tenant.status === "archived")
      throw new NotFoundException("Tenant not found");

    const table = await this.prisma.restaurantTable.findUnique({
      where: { id: body.tableId },
    });
    if (!table || table.tenantId !== tenant.id)
      throw new NotFoundException("Table not found");
    if (table.seats < body.guestCount)
      throw new BadRequestException("Table cannot seat this party size");
    if (table.status === "disabled" || table.status === "closed")
      throw new BadRequestException("Table is not bookable");

    const outlet = await this.prisma.outlet.findFirst({
      where: { id: body.outletId, tenantId: tenant.id, isActive: true },
    });
    if (!outlet) throw new NotFoundException("Outlet not found");
    if (table.outletId && table.outletId !== outlet.id)
      throw new BadRequestException("Table does not belong to this outlet");

    const date = /^\d{4}-\d{2}-\d{2}$/.test(body.date)
      ? new Date(body.date + "T00:00:00.000Z")
      : new Date(body.date);
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(date);
    end.setHours(23, 59, 59, 999);

    const requestedStart = this.toMinutes(body.time);
    const requestedEnd = requestedStart + 120;

    const settings = await this.prisma.outletSettings.findUnique({
      where: { outletId: outlet.id },
    });
    const open = settings?.openingHour ? this.toMinutes(settings.openingHour) : 11 * 60;
    const close = settings?.closingHour ? this.toMinutes(settings.closingHour) : 23 * 60;
    if (requestedStart < open || requestedEnd > close)
      throw new BadRequestException("Selected time is outside opening hours");

    const existing = await this.prisma.reservation.findMany({
      where: {
        tenantId: tenant.id,
        tableId: body.tableId,
        date: { gte: start, lte: end },
        status: { notIn: ["cancelled", "completed"] },
      },
    });
    for (const r of existing) {
      const rs = this.toMinutes(r.time);
      const re = rs + 120;
      if (requestedStart < re && requestedEnd > rs) {
        throw new BadRequestException("That table is already booked at this time");
      }
    }

    const reservation = await this.prisma.reservation.create({
      data: {
        tenantId: tenant.id,
        outletId: outlet.id,
        tableId: body.tableId,
        customerName: body.customerName,
        customerPhone: body.customerPhone,
        guestCount: body.guestCount,
        date: date.toISOString(),
        time: body.time,
        status: "confirmed",
        note: body.note ? `Online booking: ${body.note}` : "Online booking",
      },
    });

    this.events.emitReservationUpdate(tenant.id, reservation);

    return {
      id: reservation.id,
      status: reservation.status,
      date: reservation.date,
      time: reservation.time,
      tableName: table.name,
      customerName: reservation.customerName,
    };
  }
}
