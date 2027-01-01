"use client";

import { useEffect, useState, useCallback } from "react";
import {api, cachedGet} from "@/lib/api";
import {useToast} from "@/components/Toast";
import {localDB} from "@/lib/db";
import {socketClient} from "@/lib/socket";

interface HeldSaleItem {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  unitName?: string | null;
  unitScale?: number | null;
}

export interface HeldSale {
  id: string;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paymentMethod: string;
  paymentReference?: string | null;
  customerId?: string;
  note?: string;
  createdAt: string;
  items: HeldSaleItem[];
  customer?: { id: string; name: string } | null;
}

export interface Modifier {
  id: string;
  name: string;
  price: number;
}

export interface ModifierGroup {
  id: string;
  name: string;
  required: boolean;
  maxSelect: number;
  productId: string;
  modifiers: Modifier[];
}

export interface Variant {
  id: string;
  name: string;
  sku?: string;
  barcode?: string;
  priceAdjustment: number;
  stock: number;
  trackStock: boolean;
}

export interface Product {
  id: string;
  name: string;
  sellingPrice: number;
  image?: string;
  fallbackColor?: string;
  tags?: string;
  category?: { name: string };
  type: string;
  sku?: string;
  barcode?: string;
  isActive?: boolean;
  isFavorite?: boolean;
  isPopular?: boolean;
  isTaxable?: boolean;
  isWeighted?: boolean;
  tax?: number;
  taxGroup?: { rate: number };
  modifierGroups?: ModifierGroup[];
  variants?: Variant[];
  units?: ProductUnit[];
  stock?: number;
  trackStock?: boolean;
  unit?: { id?: string; name?: string } | null;
}

export interface ProductUnit {
  id: string;
  name: string;
  scale: number;
  /** Optional selling price for this unit; null/undefined = scale × base selling price. */
  price?: number | null;
  /** Optional unit-specific barcode (e.g. the barcode on a case or box). */
  barcode?: string | null;
  isBase: boolean;
  isDefault: boolean;
}

/** Selling price for a product unit (e.g. 1 case = 24 base units with its own price). */
export function unitSellingPrice(product: Product, unit?: ProductUnit | null): number {
  if (!unit || unit.isBase) return product.sellingPrice;
  if (unit.price != null && Number.isFinite(Number(unit.price))) return Number(unit.price);
  return Math.round(product.sellingPrice * (unit.scale || 1) * 100) / 100;
}

export interface CartItem {
  productId: string;
  name: string;
  basePrice: number;
  qty: number;
  modifiers: { id: string; name: string; price: number }[];
  totalPrice: number;
  /** Explicit product tax rate (%); null means fall back to the store's configured rate. */
  taxRate: number | null;
  /** Selling unit selected (e.g. "case"); base unit leaves these undefined. */
  unitName?: string;
  unitScale?: number;
  /** True for products sold by weight/volume — quantity can be decimal. */
  allowDecimal?: boolean;
  /** Label shown next to the quantity (e.g. "kg", "g", "case"). */
  unitLabel?: string;
  note?: string;
  course?: string;
  seatNumber?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone?: string;
  loyaltyPoints: number;
  outstandingBalance: number;
  creditLimit: number;
  tier?: { redeemRate: number } | null;
}

export interface Waiter {
  id: string;
  name: string;
}

interface TaxSettings {
  rate: number;
  name: string;
  inclusive: boolean;
  regNo: string;
}

/**
 * Product-specific tax rate. Returns:
 * - 0 if the product is explicitly non-taxable
 * - the product's own rate or tax-group rate when configured
 * - null when the store's configured default rate should apply
 */
function productExplicitTaxRate(product: Product): number | null {
  if (product.isTaxable === false) return 0;
  if (product.tax && product.tax > 0) return Number(product.tax);
  if (product.taxGroup) return Number(product.taxGroup.rate) || 0;
  return null;
}

export function usePOS() {
  const {toast} = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [taxSettings, setTaxSettings] = useState<TaxSettings>({ rate: 0, name: "GST", inclusive: false, regNo: "" });
  const [saleLoading, setSaleLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [posView, setPosView] = useState<"grid" | "invoice">("grid");

  const [discount, setDiscount] = useState(0);
  const [discountType, setDiscountType] = useState<"percent" | "fixed">("fixed");
  const [showDiscount, setShowDiscount] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("cash");

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const [pointsToRedeem, setPointsToRedeem] = useState(0);
  const [redeemValue, setRedeemValue] = useState(0);
  const [waiters, setWaiters] = useState<Waiter[]>([]);

  const [showCheckout, setShowCheckout] = useState(false);
  const [showSplit, setShowSplit] = useState(false);
  const [completedSale, setCompletedSale] = useState<{
    id?: string;
    items: { name: string; qty: number; totalPrice: number }[];
    subtotal: number;
    discount: number;
    tax: number;
    total: number;
    paymentMethod: string;
    customerName?: string;
    tableName?: string;
  } | null>(null);

  const [heldSales, setHeldSales] = useState<HeldSale[]>([]);
  const [showHeldSales, setShowHeldSales] = useState(false);
  const [heldSaleId, setHeldSaleId] = useState<string | null>(null);
  const [variantModal, setVariantModal] = useState<{ product: Product } | null>(null);
  const [unitModal, setUnitModal] = useState<{ product: Product } | null>(null);
  const [tableId, setTableId] = useState<string | null>(null);

  const fetchHeldSales = useCallback(() => {
    api.get<HeldSale[]>("/sales?status=held").then(setHeldSales).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      api.get<Product[]>("/products/pos").catch(() => localDB.getProducts()),
      api.get<ModifierGroup[]>("/modifiers/groups").catch(() => localDB.getModifierGroups()),
      api.get<Customer[]>("/customers").catch(() => localDB.getCustomers()),
      api.get<Waiter[]>("/waiters").catch(() => []),
      cachedGet<any>("/settings").catch(() => ({})),
    ])
      .then(([productsData, modifierGroups, customersData, waitersData, settingsData]) => {
        if (cancelled) return;
        const gstRate = Number((settingsData as any)?.gstRate) || 0;
        const defaultRate = Number((settingsData as any)?.defaultTaxRate) || 0;
        setTaxSettings({
          rate: gstRate > 0 ? gstRate : defaultRate,
          name: ((settingsData as any)?.taxName || "GST").trim() || "GST",
          inclusive: !!(settingsData as any)?.taxInclusivePricing,
          regNo: (settingsData as any)?.gstRegNo || "",
        });
        setPosView((settingsData as any)?.posView === "invoice" ? "invoice" : "grid");
        if (Array.isArray(productsData) && productsData.length > 0) {
          const groups = Array.isArray(modifierGroups) ? modifierGroups : [];
          // Index modifier groups by product once instead of scanning the
          // groups array for every product (matters with large catalogs).
          const groupsByProduct = new Map<string, ModifierGroup[]>();
          for (const g of groups) {
            if (!g.productId) continue;
            const list = groupsByProduct.get(g.productId);
            if (list) list.push(g);
            else groupsByProduct.set(g.productId, [g]);
          }
          setProducts(
            productsData
              // Raw materials are ingredients only — they are not sold at POS.
              .filter((p) => p.type !== "raw_material")
              .map((p) => {
                const productGroups = groupsByProduct.get(p.id);
                return productGroups ? { ...p, modifierGroups: productGroups } : p;
              })
          );
        }
        if (Array.isArray(customersData) && customersData.length > 0) {
          setCustomers(customersData as Customer[]);
        }
        if (Array.isArray(waitersData) && waitersData.length > 0) {
          setWaiters(waitersData as Waiter[]);
        }
        setLoading(false);
      })
      .catch((err) => {
        console.warn("POS product fetch failed:", err?.message || err);
        if (!cancelled) { setLoading(false); setFetchError("Failed to load products. Please check your connection."); }
      });
    fetchHeldSales();

    return () => { cancelled = true; };
  }, [fetchHeldSales]);

  const [modifierModal, setModifierModal] = useState<{
    product: Product;
    tempModifiers: { groupId: string; selections: Modifier[] }[];
  } | null>(null);

  const openModifierModal = useCallback((product: Product) => {
    const tempModifiers = (product.modifierGroups || []).map((g) => ({
      groupId: g.id,
      selections: g.required && g.modifiers.length > 0 ? [g.modifiers[0]] : [],
    }));
    setModifierModal({ product, tempModifiers });
  }, []);

  const toggleModifier = useCallback(
    (groupId: string, modifier: Modifier) => {
      if (!modifierModal) return;
      const updated = modifierModal.tempModifiers.map((group) => {
        if (group.groupId !== groupId) return group;
        const groupDef = modifierModal.product.modifierGroups?.find(
          (g) => g.id === groupId
        );
        const isSelected = group.selections.find((s) => s.id === modifier.id);
        if (isSelected) {
          if (groupDef?.required && group.selections.length <= 1) return group;
          return {
            ...group,
            selections: group.selections.filter((s) => s.id !== modifier.id),
          };
        }
        if (
          groupDef &&
          groupDef.maxSelect > 0 &&
          group.selections.length >= groupDef.maxSelect
        ) {
          return { ...group, selections: [...group.selections.slice(1), modifier] };
        }
        return { ...group, selections: [...group.selections, modifier] };
      });
      setModifierModal({ ...modifierModal, tempModifiers: updated });
    },
    [modifierModal]
  );

  const addToCartWithModifiers = useCallback(() => {
    if (!modifierModal) return;
    const { product, tempModifiers } = modifierModal;
    const selectedMods = tempModifiers.flatMap((g) => g.selections);
    const modPrice = selectedMods.reduce((sum, m) => sum + m.price, 0);
    const totalPrice = product.sellingPrice + modPrice;
    const taxRate = productExplicitTaxRate(product);
    setCart((prev) => {
      const existing = prev.find(
        (c) =>
          c.productId === product.id &&
          !c.unitName &&
          JSON.stringify(c.modifiers) === JSON.stringify(selectedMods)
      );
      if (existing) {
        return prev.map((c) =>
          c === existing
            ? { ...c, qty: c.qty + 1, totalPrice: c.totalPrice + totalPrice }
            : c
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          basePrice: product.sellingPrice,
          qty: 1,
          modifiers: selectedMods,
          totalPrice,
          taxRate,
          allowDecimal: !!product.isWeighted,
          unitLabel: product.unit?.name || undefined,
        },
      ];
    });
    setModifierModal(null);
  }, [modifierModal]);

  const addUnitToCart = useCallback((product: Product, unit?: ProductUnit | null) => {
    const isExtraUnit = !!unit && !unit.isBase;
    const price = unitSellingPrice(product, unit);
    const taxRate = productExplicitTaxRate(product);
    const unitName = isExtraUnit ? unit!.name : undefined;
    const unitScale = isExtraUnit ? Number(unit!.scale) || 1 : undefined;
    const displayName = unitName ? `${product.name} (${unitName})` : product.name;
    const allowDecimal = !!product.isWeighted && !isExtraUnit;
    const unitLabel = isExtraUnit ? unit!.name : (product.unit?.name || undefined);
    setCart((prev) => {
      const existing = prev.find(
        (c) => c.productId === product.id && (c.unitName || undefined) === unitName && c.modifiers.length === 0
      );
      if (existing) {
        const qty = Math.round((existing.qty + 1) * 1000) / 1000;
        return prev.map((c) =>
          c === existing
            ? { ...c, qty, totalPrice: Math.round((c.basePrice + c.modifiers.reduce((s, m) => s + m.price, 0)) * qty * 100) / 100 }
            : c
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: displayName,
          basePrice: price,
          qty: 1,
          modifiers: [],
          totalPrice: price,
          taxRate,
          unitName,
          unitScale,
          allowDecimal,
          unitLabel,
        },
      ];
    });
  }, []);

  const quickAdd = useCallback(
    (product: Product) => {
      if (product.variants && product.variants.length > 0) {
        setVariantModal({product});
        return;
      }
      if (product.modifierGroups && product.modifierGroups.length > 0) {
        openModifierModal(product);
        return;
      }
      // Products with configured selling units let the cashier pick the unit
      // (e.g. piece vs case of 24) — each unit can have its own price.
      const units = product.units || [];
      if (units.length > 1) {
        setUnitModal({ product });
        return;
      }
      if (units.length === 1 && !units[0].isBase) {
        addUnitToCart(product, units[0]);
        return;
      }
      addUnitToCart(product, null);
    },
    [openModifierModal, addUnitToCart]
  );

  const quickAddWithModifier = useCallback((product: Product, modifier: Modifier) => {
    const selectedMods = [{ id: modifier.id, name: modifier.name, price: modifier.price }];
    const totalPrice = product.sellingPrice + modifier.price;
    const taxRate = productExplicitTaxRate(product);
    setCart((prev) => {
      const existing = prev.find(
        (c) =>
          c.productId === product.id &&
          !c.unitName &&
          JSON.stringify(c.modifiers) === JSON.stringify(selectedMods)
      );
      if (existing) {
        return prev.map((c) =>
          c === existing
            ? { ...c, qty: c.qty + 1, totalPrice: c.totalPrice + totalPrice }
            : c
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          basePrice: product.sellingPrice,
          qty: 1,
          modifiers: selectedMods,
          totalPrice,
          taxRate,
          allowDecimal: !!product.isWeighted,
          unitLabel: product.unit?.name || undefined,
        },
      ];
    });
  }, []);

  const updateQty = useCallback((index: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((c, i) => {
          if (i !== index) return c;
          let qty = c.qty + delta;
          qty = c.allowDecimal ? Math.round(qty * 1000) / 1000 : Math.round(qty);
          qty = Math.max(0, qty);
          const unitPrice = c.basePrice + c.modifiers.reduce((s, m) => s + m.price, 0);
          return { ...c, qty, totalPrice: Math.round(unitPrice * qty * 100) / 100 };
        })
        .filter((c) => c.qty > 0)
    );
  }, []);

  /** Directly set a cart line quantity (manual entry for weight/loose items). */
  const setQty = useCallback((index: number, value: number) => {
    setCart((prev) =>
      prev
        .map((c, i) => {
          if (i !== index) return c;
          if (!Number.isFinite(value)) return c;
          let qty = c.allowDecimal ? Math.round(value * 1000) / 1000 : Math.round(value);
          qty = Math.max(0, qty);
          const unitPrice = c.basePrice + c.modifiers.reduce((s, m) => s + m.price, 0);
          return { ...c, qty, totalPrice: Math.round(unitPrice * qty * 100) / 100 };
        })
        .filter((c) => c.qty > 0)
    );
  }, []);

  /** Change the selling unit of an existing cart line. */
  const setItemUnit = useCallback((index: number, product: Product, unit?: ProductUnit | null) => {
    setCart((prev) =>
      prev.map((c, i) => {
        if (i !== index) return c;
        const isExtra = !!unit && !unit.isBase;
        const price = unitSellingPrice(product, unit);
        const unitName = isExtra ? unit!.name : undefined;
        const unitScale = isExtra ? Number(unit!.scale) || 1 : undefined;
        const displayName = unitName ? `${product.name} (${unitName})` : product.name;
        const unitPrice = price + c.modifiers.reduce((s, m) => s + m.price, 0);
        return {
          ...c,
          name: displayName,
          basePrice: price,
          unitName,
          unitScale,
          allowDecimal: !!product.isWeighted && !isExtra,
          unitLabel: isExtra ? unit!.name : (product.unit?.name || undefined),
          totalPrice: Math.round(unitPrice * c.qty * 100) / 100,
        };
      })
    );
  }, []);

  /** Update the selling price of a cart line (invoice/table POS view). */
  const setItemPrice = useCallback((index: number, price: number) => {
    setCart((prev) =>
      prev.map((c, i) => {
        if (i !== index) return c;
        const basePrice = Math.max(0, Math.round((Number(price) || 0) * 100) / 100);
        const unitPrice = basePrice + c.modifiers.reduce((s, m) => s + m.price, 0);
        return { ...c, basePrice, totalPrice: Math.round(unitPrice * c.qty * 100) / 100 };
      })
    );
  }, []);

  const setItemNote = useCallback((index: number, note: string) => {
    setCart((prev) =>
      prev.map((c, i) => (i === index ? { ...c, note: note || undefined } : c))
    );
  }, []);

  const setItemCourse = useCallback((index: number, course: string) => {
    setCart((prev) =>
      prev.map((c, i) => (i === index ? { ...c, course: course || undefined } : c))
    );
  }, []);

  const setItemSeat = useCallback((index: number, seat: string) => {
    setCart((prev) =>
      prev.map((c, i) => (i === index ? { ...c, seatNumber: seat || undefined } : c))
    );
  }, []);

  const addToCartWithVariant = useCallback((product: Product, variant: Variant) => {
    const price = product.sellingPrice + variant.priceAdjustment;
    const taxRate = productExplicitTaxRate(product);
    setCart((prev) => {
      const key = `${product.id}-${variant.id}`;
      const existing = prev.find((c) => c.productId === key);
      if (existing) {
        return prev.map((c) =>
          c.productId === key
            ? { ...c, qty: c.qty + 1, totalPrice: c.totalPrice + price }
            : c
        );
      }
      return [
        ...prev,
        {
          productId: key,
          name: `${product.name} (${variant.name})`,
          basePrice: price,
          qty: 1,
          modifiers: [],
          totalPrice: price,
          taxRate,
          allowDecimal: !!product.isWeighted,
          unitLabel: product.unit?.name || undefined,
        },
      ];
    });
    setVariantModal(null);
  }, []);

  const subtotal = cart.reduce((sum, c) => sum + c.totalPrice, 0);
  const computedDiscount = Math.min(subtotal, Math.max(0, discountType === "percent" ? subtotal * (discount / 100) : discount));
  // Tax is computed on the discounted amount. The store's configured tax rate
  // applies to every taxable product that doesn't define its own rate/group.
  const taxableGross = Math.max(0, subtotal - computedDiscount);
  const discountRatio = subtotal > 0 ? taxableGross / subtotal : 1;
  let rawTax = 0;
  for (const c of cart) {
    const rate = c.taxRate ?? taxSettings.rate;
    if (!rate) continue;
    const line = c.totalPrice * discountRatio;
    rawTax += taxSettings.inclusive ? (line * rate) / (100 + rate) : (line * rate) / 100;
  }
  const totalTax = Math.round((rawTax + Number.EPSILON) * 100) / 100;
  // Inclusive pricing: tax is already part of the price, so don't add it again.
  const grandTotal = Math.max(
    0,
    (taxSettings.inclusive ? subtotal : subtotal + totalTax) - computedDiscount - redeemValue
  );

  // Broadcast cart to customer display via WebSocket
  useEffect(() => {
    socketClient.emit("cart:update", {
      items: cart.map((c) => ({ name: c.name, price: c.basePrice, quantity: c.qty })),
      subtotal, discount, totalTax, total: grandTotal,
      customerName: selectedCustomer?.name || null,
      status: cart.length === 0 ? "empty" : "active",
    });
  }, [cart, subtotal, discount, totalTax, grandTotal, selectedCustomer]);

  const postSaleOrQueue = async (body: Record<string, any>): Promise<{ ok: boolean; id?: string; localId?: number; error?: string }> => {
    const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
    if (isOffline) {
      console.warn("Offline, queuing sale");
      return queueSaleOffline(body);
    }
    try {
      const sale = await api.post<any>("/sales", body);
      return { ok: true, id: sale.id };
    } catch (err: any) {
      const msg = err?.message || "";
      const isNetworkError =
        err instanceof TypeError ||
        msg.includes("Failed to fetch") ||
        msg.includes("NetworkError") ||
        msg.includes("Service Unavailable") ||
        msg.includes("HTTP 503");
      if (isNetworkError) {
        console.warn("Offline, queuing sale:", err);
        return queueSaleOffline(body);
      }
      return { ok: false, error: msg };
    }
  };

  const queueSaleOffline = async (body: Record<string, any>): Promise<{ ok: boolean; id?: string; localId?: number; error?: string }> => {
    try {
      const localId = await localDB.enqueueSale(body);
      for (const item of body.items || []) {
        if (item.productId && item.quantity) {
          await localDB.reserveStock(item.productId, item.quantity).catch(() => {});
        }
      }
      toast("Sale saved offline — will sync", "success");
      return { ok: true, localId };
    } catch (queueErr) {
      console.error("Failed to queue sale offline:", queueErr);
      return { ok: false, error: "Failed to save sale offline" };
    }
  };

  const handleCheckout = useCallback(async (pm: string, amountTendered?: number, tip?: number, waiterId?: string, paymentReference?: string): Promise<boolean> => {
    if (cart.length === 0 || saleLoading) return false;
    setSaleLoading(true);
    const saleSnapshot: any = {
      items: cart.map((c) => ({
        name: c.name,
        qty: c.qty,
        totalPrice: c.totalPrice,
      })),
      subtotal,
      discount,
      tax: totalTax,
      total: grandTotal,
      paymentMethod: pm,
      customerName: selectedCustomer?.name,
    };
    const body: Record<string, any> = {
      items: cart.map((c) => ({
        productId: c.productId,
        productName: c.name,
        quantity: c.qty,
        unitPrice: c.basePrice,
        totalPrice: c.totalPrice,
        modifiers: c.modifiers.map((m) => m.name).join(", "),
        note: c.note,
        course: c.course,
        seatNumber: c.seatNumber,
        unitName: c.unitName,
        unitScale: c.unitScale,
      })),
      subtotal,
      discount,
      tax: totalTax,
      total: grandTotal,
      paymentMethod: pm,
      paymentReference: paymentReference?.trim() || null,
      status: "completed",
      customerId: selectedCustomer?.id || null,
      tableId: tableId || undefined,
      tip: tip || 0,
      waiterId: waiterId || undefined,
      outletId: typeof window !== "undefined" ? localStorage.getItem("currentOutletId") || undefined : undefined,
    };
    if (pm === "cash" && amountTendered !== undefined) {
      body.amountTendered = amountTendered;
      body.changeDue = Math.max(0, amountTendered - grandTotal);
    }

    let ok = false;
    if (heldSaleId) {
      try {
        const completed = await api.put<any>(`/sales/${heldSaleId}/complete`, body);
        setHeldSaleId(null);
        fetchHeldSales();
        ok = true;
        saleSnapshot.id = completed?.id || heldSaleId;
      } catch (err: any) {
        toast(err?.message || "Sale failed", "error");
      }
    } else {
      const result = await postSaleOrQueue(body);
      ok = result.ok;
      if (result.id) saleSnapshot.id = result.id;
      if (!ok && result.error) {
        toast(result.error, "error");
      }
    }

    if (ok) {
      if (pointsToRedeem > 0 && selectedCustomer) {
        try {
          await api.post("/loyalty/redeem", {
            customerId: selectedCustomer.id,
            points: pointsToRedeem,
          });
        } catch (pointsErr) {
          console.warn("Points redemption failed (sale went through):", pointsErr);
        }
      }
      setCompletedSale(saleSnapshot);
      toast("Sale completed!", "success");
    }
    setSaleLoading(false);
    return ok;
  }, [cart, saleLoading, subtotal, discount, totalTax, grandTotal, selectedCustomer, pointsToRedeem, heldSaleId]);

  const dismissCompletedSale = useCallback(() => {
    setCompletedSale(null);
    resetSale();
  }, []);

  const handleSplitComplete = useCallback(
    async (splits: { method: string; amount: number }[]) => {
      setShowSplit(false);
      setSaleLoading(true);
      try {
        // Pre-compute exact quantities per item per split to avoid over-decrement.
        // Integer products are distributed as whole units; weighted/decimal
        // products are distributed to 3 decimal places so the sum matches exactly.
        const itemQuantities = cart.map((c) => {
          if (c.allowDecimal) {
            const dist = splits.map((s) => Math.round(c.qty * (s.amount / grandTotal) * 1000) / 1000);
            const sum = dist.reduce((a, b) => a + b, 0);
            const diff = Math.round((c.qty - sum) * 1000) / 1000;
            if (dist.length > 0) dist[dist.length - 1] = Math.round((dist[dist.length - 1] + diff) * 1000) / 1000;
            return dist;
          }
          const qty = Math.max(0, Math.round(c.qty));
          const dist = splits.map((s) => Math.floor(qty * (s.amount / grandTotal)));
          const distributed = dist.reduce((a, b) => a + b, 0);
          const remainder = qty - distributed;
          const fractions = splits.map((s) => (qty * (s.amount / grandTotal)) % 1);
          for (let r = 0; r < remainder; r++) {
            const maxIdx = fractions.indexOf(Math.max(...fractions));
            dist[maxIdx]++;
            fractions[maxIdx] = 0;
          }
          return dist;
        });

        for (let s = 0; s < splits.length; s++) {
          const split = splits[s];
          const ratio = split.amount / grandTotal;
          const body: Record<string, any> = {
            items: cart
              .map((c, i) => ({
                productId: c.productId,
                productName: c.name,
                quantity: itemQuantities[i][s],
                unitPrice: c.basePrice,
                totalPrice: Math.round(c.totalPrice * ratio * 100) / 100,
                modifiers: c.modifiers.map((m) => m.name).join(", "),
                note: c.note,
                unitName: c.unitName,
                unitScale: c.unitScale,
              }))
              .filter((item) => item.quantity > 0),
            subtotal: subtotal * ratio,
            discount: discount * ratio,
            tax: totalTax * ratio,
            total: split.amount,
            paymentMethod: split.method,
            status: "completed",
            note: `Split payment (${splits.length} ways)`,
            outletId: typeof window !== "undefined" ? localStorage.getItem("currentOutletId") || undefined : undefined,
          };
          if (split.method === "credit" && selectedCustomer?.id) {
            body.customerId = selectedCustomer.id;
          }
          const ok = await postSaleOrQueue(body);
          if (!ok) throw new Error("Split sale failed");
        }
        resetSale();
        toast("Split bill completed!", "success");
      } catch (err) {
        console.error("Split bill failed:", err);
        toast("Split bill failed", "error");
      } finally {
        setSaleLoading(false);
      }
    },
    [cart, grandTotal, subtotal, discount, totalTax, selectedCustomer]
  );

  const holdSale = useCallback(async (paymentReference?: string): Promise<boolean> => {
    if (cart.length === 0) return false;
    try {
      const body: Record<string, any> = {
        items: cart.map((c) => ({
          productId: c.productId,
          productName: c.name,
          quantity: c.qty,
          unitPrice: c.basePrice,
          totalPrice: c.totalPrice,
          modifiers: c.modifiers.map((m) => m.name).join(", "),
          note: c.note,
          course: c.course,
          seatNumber: c.seatNumber,
          unitName: c.unitName,
          unitScale: c.unitScale,
        })),
        subtotal,
        discount,
        tax: totalTax,
        total: grandTotal,
        paymentMethod: "cash",
        paymentReference: paymentReference?.trim() || null,
        status: "held",
        customerId: selectedCustomer?.id || null,
        outletId: typeof window !== "undefined" ? localStorage.getItem("currentOutletId") || undefined : undefined,
      };
      const saved = heldSaleId
        ? await api.put<HeldSale>(`/sales/${heldSaleId}/held`, body)
        : await api.post<HeldSale>("/sales", body);
      if (saved?.id) {
        setHeldSales((prev) => {
          const exists = prev.some((s) => s.id === saved.id);
          return exists ? prev.map((s) => (s.id === saved.id ? saved : s)) : [saved, ...prev];
        });
      }
      toast(heldSaleId ? "Sale updated on hold!" : "Sale held!", "success");
      resetSale();
      fetchHeldSales();
      return true;
    } catch (err: any) {
      toast(err?.message || "Failed to hold sale", "error");
      return false;
    }
  }, [cart, subtotal, discount, totalTax, grandTotal, selectedCustomer, heldSaleId]);

  const loadHeldSale = useCallback((sale: HeldSale) => {
    setCart(
      sale.items.map((item) => {
        const product = products.find((p) => p.id === item.productId);
        return {
          productId: item.productId || "",
          name: item.productName,
          basePrice: item.unitPrice || (item.quantity > 0 ? item.totalPrice / item.quantity : 0),
          qty: item.quantity,
          modifiers: [],
          totalPrice: item.totalPrice,
          taxRate: product ? productExplicitTaxRate(product) : null,
          unitName: item.unitName || undefined,
          unitScale: item.unitScale || undefined,
        };
      })
    );
    setDiscount(sale.discount);
    setDiscountType("fixed");
    setPointsToRedeem(0);
    setRedeemValue(0);
    setPaymentMethod(sale.paymentMethod || "cash");
    if (sale.customerId && sale.customer) {
      setSelectedCustomer({ id: sale.customerId, name: sale.customer.name, phone: "", loyaltyPoints: 0, outstandingBalance: 0, creditLimit: 0, tier: null });
    } else {
      setSelectedCustomer(null);
    }
    setCustomerSearch("");
    setHeldSaleId(sale.id);
    setShowHeldSales(false);
  }, [products]);

  const discardHeldSale = useCallback(async (id: string) => {
    try {
      await api.delete(`/sales/${id}`);
      toast("Held sale discarded", "success");
      fetchHeldSales();
    } catch {
      toast("Failed to discard", "error");
    }
  }, []);

  const resetSale = () => {
    setCart([]);
    setDiscount(0);
    setDiscountType("fixed");
    setPaymentMethod("cash");
    setSelectedCustomer(null);
    setPointsToRedeem(0);
    setRedeemValue(0);
    setCustomerSearch("");
    setShowCheckout(false);
    setShowSplit(false);
    setHeldSaleId(null);
  };

  const quickAddCustomer = useCallback(async (name: string, phone?: string) => {
    const cleanName = name.trim();
    if (!cleanName) {
      toast("Customer name is required", "error");
      return false;
    }
    try {
      const created = await api.post<any>("/customers", {
        name: cleanName,
        phone: phone?.trim() || null,
        creditLimit: 0,
      });
      setCustomers((prev) => [created, ...prev]);
      setSelectedCustomer(created);
      setCustomerSearch(cleanName);
      toast("Customer added", "success");
      return true;
    } catch (err: any) {
      toast(err?.message || "Failed to add customer", "error");
      return false;
    }
  }, [toast]);

  return {
    products,
    cart,
    loading,
    saleLoading,
    fetchError,
    posView,
    discount,
    setDiscount,
    discountType,
    setDiscountType,
    showDiscount,
    setShowDiscount,
    totalTax,
    taxName: taxSettings.name,
    taxInclusive: taxSettings.inclusive,
    taxRate: taxSettings.rate,
    paymentMethod,
    setPaymentMethod,
    customers,
    selectedCustomer,
    setSelectedCustomer,
    customerSearch,
    setCustomerSearch,
    customerDropdownOpen,
    setCustomerDropdownOpen,
    pointsToRedeem,
    setPointsToRedeem,
    redeemValue,
    setRedeemValue,
    modifierModal,
    variantModal,
    setVariantModal,
    unitModal,
    setUnitModal,
    addToCartWithUnit: addUnitToCart,
    openModifierModal,
    toggleModifier,
    addToCartWithModifiers,
    setModifierModal,
    addToCartWithVariant,
    quickAdd,
    quickAddWithModifier,
    updateQty,
    setQty,
    setItemUnit,
    setItemPrice,
    setItemNote,
    setItemCourse,
    setItemSeat,
    subtotal,
    grandTotal,
    handleCheckout,
    showCheckout,
    setShowCheckout,
    showSplit,
    setShowSplit,
    handleSplitComplete,
    resetSale,
    completedSale,
    dismissCompletedSale,
    heldSales,
    showHeldSales,
    setShowHeldSales,
    heldSaleId,
    holdSale,
    loadHeldSale,
    discardHeldSale,
    fetchHeldSales,
    quickAddCustomer,
    tableId,
    setTableId,
    waiters,
  };
}
