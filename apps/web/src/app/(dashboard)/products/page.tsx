"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { Banknote, Bookmark, Camera, Check, Download, FileSpreadsheet, Folder, Package } from "lucide-react";

import {api, cachedGet, assetUrl} from "@/lib/api";
import {useToast} from "@/components/Toast";
import Pagination from "@/components/Pagination";
import BarcodeScannerModal from "@/components/BarcodeScannerModal";
import {barcodeMatchesQuery, barcodesMatch} from "@/lib/barcode";
import {formatCurrency} from "@/lib/currency";
import {
  Button, Badge, Input, Select, Label, Modal, Card, CardBody, Field, EmptyState, Tabs, FilterChip,
  Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td,
} from "@/components/ui";

interface Product {
  id: string;
  name: string;
  category?: { id: string; name: string };
  sellingPrice: number;
  stock: number;
  trackStock: boolean;
  type: string;
  isWeighted?: boolean;
  costPrice: number;
  sku: string;
  barcode?: string;
  isActive?: boolean;
  isTaxable?: boolean;
  tax?: number;
  description?: string;
  brandId?: string;
  unitId?: string;
  taxGroupId?: string;
  image?: string;
  units?: ProductUnit[];
}

interface ProductUnit {
  id: string; name: string; scale: number; price?: number | null; barcode?: string | null; isBase: boolean; isDefault: boolean;
}

interface UnitFormState {
  name: string; scale: number; price: string; barcode: string; isBase: boolean; isDefault: boolean;
}

interface Category {
  id: string;
  name: string;
}

interface Ingredient {
  id: string;
  name: string;
  sku: string;
  unit: string;
  costPrice: number;
  isActive: boolean;
}

interface RecipeItem {
  id: string;
  ingredient: Ingredient;
  quantity: number;
}

const PRODUCT_TYPES = [
  {
    key: "standard", label: "Standard", desc: "Regular product",
    tracksStock: true, forceStock: false, hasBarcode: true, hasUnits: true, allowsWeighted: true,
    hint: "Physical product sold at POS. It can have selling units (piece, dozen, case) with their own prices and barcodes, or be sold by weight/volume.",
  },
  {
    key: "variant", label: "Variant", desc: "Multiple options",
    tracksStock: false, forceStock: false, hasBarcode: true, hasUnits: false, allowsWeighted: false,
    hint: "Save the product first, then add its variants (options, prices, stock and barcodes) from the Variants button in the product list.",
  },
  {
    key: "serialized", label: "Serialized", desc: "Track by serial",
    tracksStock: true, forceStock: true, hasBarcode: true, hasUnits: false, allowsWeighted: false,
    hint: "Each item is tracked individually by serial number. Stock tracking is required.",
  },
  {
    key: "kit", label: "Kit/Assembly", desc: "Bundled items",
    tracksStock: true, forceStock: false, hasBarcode: true, hasUnits: true, allowsWeighted: false,
    hint: "A kit is assembled from component products. Add its components in Recipe after saving.",
  },
  {
    key: "service", label: "Service", desc: "Non-physical",
    tracksStock: false, forceStock: false, hasBarcode: false, hasUnits: true, allowsWeighted: false,
    hint: "Services are not stock-tracked. Selling units such as hour or session can still be added.",
  },
  {
    key: "raw_material", label: "Raw Material", desc: "Ingredient only",
    tracksStock: true, forceStock: true, hasBarcode: false, hasUnits: false, allowsWeighted: true,
    hint: "Raw materials are used in recipes and stock — they are hidden from POS so they cannot be sold directly.",
  },
  {
    key: "digital", label: "Digital/Voucher", desc: "Code based",
    tracksStock: false, forceStock: false, hasBarcode: true, hasUnits: false, allowsWeighted: false,
    hint: "Digital products and vouchers are not stock-tracked. The barcode can be used as the voucher code.",
  },
];

const WEIGHT_UNITS = ["g", "gram", "grams", "kg", "kilogram", "kilograms", "ml", "l", "liter", "liters", "litre", "litres"];

const COLOR_OPTIONS = ["#6366f1", "#22c55e", "#f97316", "#ef4444", "#8b5cf6", "#ec4899", "#06b6d4", "#eab308", "#14b8a6", "#f59e0b"];

export default function ProductsPage() {
  const {toast} = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [units, setUnits] = useState<{ id: string; name: string }[]>([]);
  const [taxGroups, setTaxGroups] = useState<{ id: string; name: string; rate: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState({
    name: "",
    categoryId: "",
    sellingPrice: 0,
    stock: 0,
    costPrice: 0,
    sku: "",
    barcode: "",
    image: "",
    description: "",
    isActive: true,
    isTaxable: true,
    brandId: "",
    brandName: "",
    unitId: "",
    unitName: "",
    categoryName: "",
    taxGroupId: "",
    tax: 0,
    trackStock: false,
    type: "standard",
    isWeighted: false,
    fallbackColor: "",
    tags: "",
    reorderLevel: 0,
    targetStock: 0,
    minimumOrderQty: 0,
    orderMultiple: 0,
    preferredSupplierId: "",
    masterProductId: "",
  });
  const [businessMode, setBusinessMode] = useState<string>("retail");
  const [storeTax, setStoreTax] = useState<{ name: string; rate: number }>({ name: "GST", rate: 0 });
  const [search, setSearch] = useState("");
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [barcodeFound, setBarcodeFound] = useState<{ name: string; brand?: string; category?: string; imageUrl?: string; details?: string[] } | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const [skuGenerating, setSkuGenerating] = useState(false);
  const [importPreview, setImportPreview] = useState<{ duplicates: { row: number; barcode: string; name: string; existingName: string; reason: "exists" | "file"; duplicateOfRow?: number }[]; total: number; valid: number } | null>(null);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importApplying, setImportApplying] = useState<"merge" | "skip" | null>(null);
  const [barcodeTaken, setBarcodeTaken] = useState<{ usedBy: string; type: string } | null>(null);
  const [barcodeChecking, setBarcodeChecking] = useState(false);
  const [scannerFor, setScannerFor] = useState<null | "search" | "form" | "sku" | "unit-draft" | "unit-edit" | "variant-sku" | "variant-barcode">(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [showBulkPrice, setShowBulkPrice] = useState(false);
  const [bulkCategory, setBulkCategory] = useState("");
  const [bulkMode, setBulkMode] = useState<"pct" | "fixed">("pct");
  const [bulkValue, setBulkValue] = useState(0);
  const [bulkAction, setBulkAction] = useState<"increase" | "decrease" | "set">("increase");
  const [bulkRunning, setBulkRunning] = useState(false);
  const [importResult, setImportResult] = useState<{ created: number; updated?: number; skipped?: number; errors: { row: number; message: string }[]; total: number } | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const isRecipeMode = ["restaurant", "cafe", "hybrid"].includes(businessMode);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const generateSku = () => `PRD-${String(products.length + 1).padStart(5, "0")}`;

  // Variant modal state
  const [variantProduct, setVariantProduct] = useState<Product | null>(null);
  const [variants, setVariants] = useState<any[]>([]);
  const [editVariant, setEditVariant] = useState<any | null>(null);
  const [vForm, setVForm] = useState({ name: "", sku: "", barcode: "", priceAdjustment: 0, stock: 0, trackStock: true });

  // Per-product selling units (1 base unit = N pieces), saved with the form.
  const [productUnits, setProductUnits] = useState<ProductUnit[]>([]);
  const emptyUnitDraft = (): UnitFormState => ({ name: "", scale: 1, price: "", barcode: "", isBase: false, isDefault: false });
  const [unitDraft, setUnitDraft] = useState<UnitFormState>(emptyUnitDraft());
  const [unitEditId, setUnitEditId] = useState<string | null>(null);
  const [unitEdit, setUnitEdit] = useState<UnitFormState>(emptyUnitDraft());
  const typeMeta = PRODUCT_TYPES.find((t) => t.key === form.type) || PRODUCT_TYPES[0];

  const loadUnits = useCallback((productId: string) => {
    api.get<ProductUnit[]>(`/products/${productId}/units`)
      .then((rows) => setProductUnits((rows || []).map((u) => ({ ...u, barcode: u.barcode || null, price: u.price != null ? Number(u.price) : null }))))
      .catch(() => setProductUnits([]));
  }, []);

  useEffect(() => {
    if (editing) loadUnits(editing.id);
    else { setProductUnits([]); setUnitDraft(emptyUnitDraft()); setUnitEditId(null); }
  }, [editing, loadUnits]);

  const selectProductType = (key: string) => {
    const meta = PRODUCT_TYPES.find((t) => t.key === key) || PRODUCT_TYPES[0];
    setForm((prev) => ({
      ...prev,
      type: meta.key,
      trackStock: meta.forceStock ? true : (meta.tracksStock ? prev.trackStock : false),
      stock: meta.tracksStock ? prev.stock : 0,
      isWeighted: meta.allowsWeighted ? prev.isWeighted : false,
      ...(meta.tracksStock ? {} : { reorderLevel: 0, targetStock: 0, minimumOrderQty: 0, orderMultiple: 0 }),
    }));
  };

  useEffect(() => { setPage(1); }, [search, showArchived]);

  // Live barcode availability check while adding/editing a product.
  useEffect(() => {
    const code = form.barcode.trim();
    if (!showForm || !code) { setBarcodeTaken(null); setBarcodeChecking(false); return; }
    let cancelled = false;
    setBarcodeChecking(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.get<{ available: boolean; usedBy?: string; type?: string }>(
          `/products/check-barcode?barcode=${encodeURIComponent(code)}${editing ? `&excludeId=${encodeURIComponent(editing.id)}` : ""}`
        );
        if (!cancelled) setBarcodeTaken(res.available ? null : { usedBy: res.usedBy || "another product", type: res.type || "product" });
      } catch {
        if (!cancelled) setBarcodeTaken(null);
      } finally {
        if (!cancelled) setBarcodeChecking(false);
      }
    }, 350);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [form.barcode, editing, showForm]);

  const localUnit = (u: UnitFormState, id?: string): ProductUnit => {
    const parsedPrice = Number(u.price);
    return {
      id: id || `new-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: u.name.trim(),
      scale: Number(u.scale) > 0 ? Number(u.scale) : 1,
      price: u.isBase || u.price === "" || !Number.isFinite(parsedPrice) ? null : parsedPrice,
      barcode: u.barcode.trim() || null,
      isBase: u.isBase,
      isDefault: u.isDefault,
    };
  };

  const addUnit = () => {
    if (!unitDraft.name.trim()) { toast("Unit name is required", "error"); return; }
    setProductUnits((prev) => [
      ...prev.map((u) => ({
        ...u,
        isBase: unitDraft.isBase ? false : u.isBase,
        isDefault: unitDraft.isDefault ? false : u.isDefault,
      })),
      localUnit(unitDraft),
    ]);
    setUnitDraft(emptyUnitDraft());
    toast("Unit added — save the product to keep it", "success");
  };

  const saveUnitEdit = (unitId: string) => {
    if (!unitEdit.name.trim()) { toast("Unit name is required", "error"); return; }
    setProductUnits((prev) => prev.map((u) => {
      if (u.id === unitId) return localUnit(unitEdit, u.id);
      return {
        ...u,
        isBase: unitEdit.isBase ? false : u.isBase,
        isDefault: unitEdit.isDefault ? false : u.isDefault,
      };
    }));
    setUnitEditId(null);
    toast("Unit updated — save the product to keep it", "success");
  };

  const deleteUnit = (unitId: string) => {
    setProductUnits((prev) => prev.filter((u) => u.id !== unitId));
    toast("Unit removed — save the product to apply", "success");
  };

  const openVariants = async (product: Product) => {
    setVariantProduct(product);
    setEditVariant(null);
    setVForm({ name: "", sku: "", barcode: "", priceAdjustment: 0, stock: 0, trackStock: true });
    try {
      const data = await api.get<any[]>(`/variants/product/${product.id}`);
      setVariants(data);
    } catch { setVariants([]); }
  };

  const saveVariant = async () => {
    if (!variantProduct) return;
    try {
      if (editVariant) {
        await api.put(`/variants/${editVariant.id}`, vForm);
      } else {
        await api.post(`/variants/product/${variantProduct.id}`, vForm);
      }
      const data = await api.get<any[]>(`/variants/product/${variantProduct.id}`);
      setVariants(data);
      setEditVariant(null);
      setVForm({ name: "", sku: "", barcode: "", priceAdjustment: 0, stock: 0, trackStock: true });
    } catch (err: any) { alert(err?.message || "Failed to save variant"); }
  };

  const deleteVariant = async (id: string) => {
    if (!confirm("Delete this variant?")) return;
    try {
      await api.delete(`/variants/${id}`);
      setVariants(variants.filter((v) => v.id !== id));
    } catch { alert("Failed to delete variant"); }
  };

  // Recipe modal state
  const [recipeProduct, setRecipeProduct] = useState<Product | null>(null);
  const [recipeItems, setRecipeItems] = useState<RecipeItem[]>([]);
  const [allIngredients, setAllIngredients] = useState<Ingredient[]>([]);
  const [selectedIngredient, setSelectedIngredient] = useState("");
  const [recipeQty, setRecipeQty] = useState(1);

  useEffect(() => {
    Promise.all([
      api.get<Product[]>("/products"),
      api.get<Category[]>("/categories"),
      api.get<Ingredient[]>("/ingredients"),
      cachedGet<any>("/settings").catch(() => ({ businessMode: "retail" })),
      api.get<any[]>("/brands").catch(() => []),
      api.get<any[]>("/units").catch(() => []),
      api.get<any[]>("/tax-groups").catch(() => []),
      api.get<any[]>("/suppliers").catch(() => []),
    ]).then(([productsData, categoriesData, ingredientsData, settings, b, u, tg, supps]) => {
      setProducts(productsData);
      setCategories(categoriesData);
      setAllIngredients(ingredientsData);
      setBrands(b);
      setUnits(u);
      setTaxGroups(tg);
      setSuppliers(supps);
      if (settings?.businessMode) setBusinessMode(settings.businessMode);
      const gstRate = Number(settings?.gstRate) || 0;
      const defaultRate = Number(settings?.defaultTaxRate) || 0;
      setStoreTax({
        name: (settings?.taxName || "GST").trim() || "GST",
        rate: gstRate > 0 ? gstRate : defaultRate,
      });
    }).finally(() => setLoading(false));
  }, []);

  const resetForm = () => ({
    name: "",
    categoryId: "",
    categoryName: "",
    sellingPrice: 0,
    stock: 0,
    costPrice: 0,
    sku: "",
    barcode: "",
    image: "",
    description: "",
    isActive: true,
    isTaxable: true,
    brandId: "",
    brandName: "",
    unitId: "",
    unitName: "",
    taxGroupId: "",
    tax: 0,
    trackStock: false,
    type: "standard",
    isWeighted: false,
    fallbackColor: "",
    tags: "",
    reorderLevel: 0,
    targetStock: 0,
    minimumOrderQty: 0,
    orderMultiple: 0,
    preferredSupplierId: "",
    masterProductId: "",
  });

  const handleSave = async () => {
    const meta = PRODUCT_TYPES.find((t) => t.key === form.type) || PRODUCT_TYPES[0];
    if (meta.hasBarcode && barcodeTaken) {
      toast(`Barcode "${form.barcode.trim()}" is already used by ${barcodeTaken.type} "${barcodeTaken.usedBy}". Use a unique barcode.`, "error");
      return;
    }
    const payload = {
      ...form,
      barcode: meta.hasBarcode ? form.barcode.trim() : "",
      trackStock: meta.tracksStock ? (meta.forceStock ? true : form.trackStock) : false,
      stock: meta.tracksStock ? form.stock : 0,
      isWeighted: meta.allowsWeighted ? form.isWeighted : false,
      units: productUnits.map((u) => ({
        id: u.id && !u.id.startsWith("new-") ? u.id : undefined,
        name: u.name,
        scale: Number(u.scale) > 0 ? Number(u.scale) : 1,
        price: u.isBase ? null : (u.price != null && Number.isFinite(Number(u.price)) ? Number(u.price) : null),
        barcode: u.barcode?.trim() || null,
        isBase: !!u.isBase,
        isDefault: !!u.isDefault,
      })),
    };
    try {
      if (editing) {
        const updated = await api.put<Product>(`/products/${editing.id}`, payload);
        setProducts(products.map((p) => (p.id === editing.id ? updated : p)));
      } else {
        const created = await api.post<Product>("/products", payload);
        setProducts([created, ...products]);
      }
      setShowForm(false);
      setEditing(null);
      setProductUnits([]);
      toast(editing ? "Product updated!" : "Product created!", "success");
    } catch (err: any) {
      console.error("Failed to save product", err);
      toast(err?.message || "Failed to save product", "error");
    }
  };

  const printLabel = (product: Product) => {
    const label = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Label - ${product.name}</title>
<link href="https://fonts.googleapis.com/css2?family=Libre+Barcode+39&display=swap" rel="stylesheet">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:'Courier New',monospace;display:flex;justify-content:center;align-items:center;min-height:100vh;padding:20px}
.label{width:210px;height:110px;border:2px solid #000;border-radius:6px;padding:10px;text-align:center;display:flex;flex-direction:column;justify-content:center}
.name{font-size:16px;font-weight:bold;margin-bottom:4px}
.sku{font-size:11px;color:#666;margin-bottom:6px}
.barcode{font-family:'Libre Barcode 39','Courier New',monospace;font-size:28px;letter-spacing:2px;margin-bottom:4px;border-top:1px dashed #ccc;padding-top:6px}
.price{font-size:18px;font-weight:bold}
@media print{body{padding:0;min-height:auto}.label{border:none;border-radius:0}}
</style></head><body>
<div class="label">
<div class="name">${product.name}</div>
<div class="sku">${product.sku || ""}</div>
${product.barcode ? `<div class="barcode">*${product.barcode}*</div>` : `<div style="font-size:10px;color:#999;border-top:1px dashed #ccc;padding-top:6px">SKU: ${product.sku || "N/A"}</div>`}
<div class="price">MVR ${product.sellingPrice.toFixed(2)}</div>
</div></body></html>`;
    const frame = frameRef.current;
    if (!frame) return;
    const doc = frame.contentDocument || frame.contentWindow!.document;
    doc.open(); doc.write(label); doc.close();
    setTimeout(() => { frame.contentWindow!.focus(); frame.contentWindow!.print(); }, 250);
  };

  const printBatchLabels = () => {
    const selected = products.filter((p) => selectedIds.has(p.id));
    if (selected.length === 0) return;
    const labels = selected.map((p) => `
      <div class="label">
        <div class="name">${p.name}</div>
        <div class="sku">${p.sku || ""}</div>
        ${p.barcode ? `<div class="barcode">*${p.barcode}*</div>` : `<div style="font-size:10px;color:#999;border-top:1px dashed #ccc;padding-top:6px">SKU: ${p.sku || "N/A"}</div>`}
        <div class="price">MVR ${p.sellingPrice.toFixed(2)}</div>
      </div>`).join("");
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Labels (${selected.length})</title>
<link href="https://fonts.googleapis.com/css2?family=Libre+Barcode+39&display=swap" rel="stylesheet">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:'Courier New',monospace;padding:20px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,210px);gap:12px;justify-content:center}
.label{width:210px;height:110px;border:2px solid #000;border-radius:6px;padding:10px;text-align:center;display:flex;flex-direction:column;justify-content:center}
.name{font-size:16px;font-weight:bold;margin-bottom:4px}
.sku{font-size:11px;color:#666;margin-bottom:6px}
.barcode{font-family:'Libre Barcode 39','Courier New',monospace;font-size:28px;letter-spacing:2px;margin-bottom:4px;border-top:1px dashed #ccc;padding-top:6px}
.price{font-size:18px;font-weight:bold}
@media print{body{padding:12px}.label{border:none;border-radius:0}}
</style></head><body><div class="grid">${labels}</div></body></html>`;
    const frame = frameRef.current;
    if (!frame) return;
    const doc = frame.contentDocument || frame.contentWindow!.document;
    doc.open(); doc.write(html); doc.close();
    setTimeout(() => { frame.contentWindow!.focus(); frame.contentWindow!.print(); }, 250);
  };

  const handleDuplicate = (product: Product) => {
    setEditing(null);
    setForm({
      name: `${product.name} (Copy)`,
      categoryId: product.category?.id || "",
      categoryName: "",
      sellingPrice: product.sellingPrice,
      stock: 0,
      costPrice: product.costPrice || 0,
      sku: product.sku ? `${product.sku}-COPY` : "",
      barcode: product.barcode || "",
      image: "",
      description: "",
      isActive: true,
      isTaxable: product.isTaxable ?? true,
      brandId: (product as any).brandId || "",
      brandName: "",
      unitId: (product as any).unitId || "",
      unitName: "",
      taxGroupId: (product as any).taxGroupId || "",
      tax: product.tax || 0,
      trackStock: product.trackStock,
      type: (product as any).type || "standard",
      isWeighted: (product as any).isWeighted ?? false,
      fallbackColor: "",
      tags: "",
      reorderLevel: 0, targetStock: 0, minimumOrderQty: 0, orderMultiple: 0, preferredSupplierId: "",
      masterProductId: (product as any).masterProductId || "",
    });
    setProductUnits([]);
    setUnitDraft(emptyUnitDraft());
    setUnitEditId(null);
    setEditing(null);
    setShowForm(true);
  };

  const handleEdit = (product: Product) => {
    setEditing(product);
    setUnitEditId(null);
    setUnitDraft(emptyUnitDraft());
    setForm({
      name: product.name,
      categoryId: product.category?.id || "",
      categoryName: "",
      sellingPrice: product.sellingPrice,
      stock: product.stock,
      costPrice: product.costPrice || 0,
      sku: product.sku || "",
      barcode: product.barcode || "",
      image: (product as any).image || "",
      description: product.description || "",
      isActive: product.isActive ?? true,
      isTaxable: product.isTaxable ?? true,
      brandId: (product as any).brandId || "",
      brandName: "",
      unitId: (product as any).unitId || "",
      unitName: "",
      taxGroupId: (product as any).taxGroupId || "",
      tax: product.tax || 0,
      trackStock: product.trackStock,
      type: (product as any).type || "standard",
      isWeighted: (product as any).isWeighted ?? false,
      fallbackColor: (product as any).fallbackColor || "",
      tags: (product as any).tags || "",
      reorderLevel: (product as any).reorderLevel ?? 0,
      targetStock: (product as any).targetStock ?? 0,
      minimumOrderQty: (product as any).minimumOrderQty ?? 0,
      orderMultiple: (product as any).orderMultiple ?? 0,
      preferredSupplierId: (product as any).preferredSupplierId || "",
      masterProductId: (product as any).masterProductId || "",
    });
    setShowForm(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this product permanently?")) return;
    try {
      await api.delete(`/products/${id}`);
      setProducts(products.filter((p) => p.id !== id));
      toast("Product deleted!", "success");
    } catch (err: any) {
      console.error("Failed to delete product", err);
      toast(err?.message || "Failed to delete product", "error");
    }
  };

  const handleToggleActive = async (product: Product) => {
    const newActive = !(product.isActive ?? true);
    try {
      const updated = await api.put<Product>(`/products/${product.id}`, { isActive: newActive });
      setProducts(products.map((p) => (p.id === product.id ? updated : p)));
      toast(newActive ? "Product restored!" : "Product archived", "success");
    } catch { toast("Failed to update product", "error"); }
  };

  const handleBarcodeLookup = async (override?: string) => {
    const rawCode = (override ?? form.barcode).trim();
    if (!rawCode) return;
    setBarcodeLoading(true);
    setBarcodeFound(null);
    try {
      const gp = await api.get<any>(`/global-products/barcode/${encodeURIComponent(rawCode)}`);
      if (gp) {
        const lower = (v: any) => String(v || "").trim().toLowerCase();
        const matchedCategory = gp.category ? categories.find((c) => lower(c.name) === lower(gp.category)) : undefined;
        const matchedBrand = gp.brand ? brands.find((b) => lower(b.name) === lower(gp.brand)) : undefined;
        const matchedUnit = gp.unit ? units.find((u: any) => lower(u.name) === lower(gp.unit)) : undefined;
        const knownType = PRODUCT_TYPES.some((t) => t.key === gp.type) ? gp.type : undefined;
        // The Master Catalog only carries descriptive fields. Prices, tax,
        // stock and reorder settings remain tenant-specific and are left
        // untouched for the user to enter/edit.
        setForm((prev) => ({
          ...prev,
          name: gp.name || prev.name,
          description: gp.description || prev.description,
          // Category / brand / unit: link to an existing tenant record when the
          // name matches; otherwise keep the name so the API creates it on save.
          categoryId: gp.category ? (matchedCategory?.id || "") : prev.categoryId,
          categoryName: gp.category && !matchedCategory ? gp.category : "",
          brandId: gp.brand ? (matchedBrand?.id || "") : prev.brandId,
          brandName: gp.brand && !matchedBrand ? gp.brand : "",
          unitId: gp.unit ? (matchedUnit?.id || "") : prev.unitId,
          unitName: gp.unit && !matchedUnit ? gp.unit : "",
          image: gp.imageUrl || prev.image,
          masterProductId: gp.id || prev.masterProductId,
          type: knownType || prev.type,
          tags: gp.tags || prev.tags,
        }));
        const details: string[] = [];
        if (gp.brand) details.push("Brand");
        if (gp.category) details.push("Category");
        if (gp.unit) details.push("Unit");
        if (gp.type && gp.type !== "standard") details.push("Type");
        if (gp.imageUrl) details.push("Image");
        if (gp.description) details.push("Description");
        if (gp.tags) details.push("Tags");
        setBarcodeFound({ name: gp.name, brand: gp.brand, category: gp.category, imageUrl: gp.imageUrl ? assetUrl(gp.imageUrl) : undefined, details });
      } else {
        toast("No global product found for this barcode", "error");
      }
    } catch {
      toast("Lookup failed", "error");
    }
    setBarcodeLoading(false);
  };

  // ─── CSV import (preview duplicates → prompt merge/skip) ──
  const uploadImport = async (file: File, action?: "merge" | "skip") => {
    const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
    const token = localStorage.getItem("token");
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${API_BASE}/products/import${action ? `?duplicateAction=${action}` : ""}`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.message || "Import failed");
    return data;
  };

  const applyImport = async (file: File, action: "merge" | "skip") => {
    setImportApplying(action);
    setImportLoading(true);
    try {
      const result = await uploadImport(file, action);
      setImportResult(result);
      setImportPreview(null);
      setImportFile(null);
      if ((result.created || 0) + (result.updated || 0) > 0) {
        const refreshed = await api.get<any[]>("/products");
        setProducts(refreshed);
      }
    } catch (err: any) {
      toast(err?.message || "Import failed", "error");
    }
    setImportApplying(null);
    setImportLoading(false);
  };

  const handleImportFile = async (file: File) => {
    setImportResult(null);
    setImportPreview(null);
    setImportLoading(true);
    try {
      const preview = await uploadImport(file);
      if (preview.duplicates?.length > 0) {
        // Prompt: existing/duplicate barcodes found — let the user choose merge or skip.
        setImportFile(file);
        setImportPreview(preview);
      } else {
        await applyImport(file, "skip");
      }
    } catch (err: any) {
      toast(err?.message || "Import failed", "error");
    }
    setImportLoading(false);
  };

  // ─── Recipe management ────────────────────────────────────

  const openRecipe = async (product: Product) => {
    setRecipeProduct(product);
    setSelectedIngredient("");
    setRecipeQty(1);
    try {
      const items = await api.get<RecipeItem[]>(
        `/products/${product.id}/recipe`
      );
      setRecipeItems(items);
    } catch {
      setRecipeItems([]);
    }
  };

  const addRecipeItem = async () => {
    if (!recipeProduct || !selectedIngredient) return;
    try {
      const item = await api.post<RecipeItem>(
        `/products/${recipeProduct.id}/recipe`,
        { ingredientId: selectedIngredient, quantity: recipeQty }
      );
      setRecipeItems(
        recipeItems.some((r) => r.ingredient.id === selectedIngredient)
          ? recipeItems.map((r) =>
              r.ingredient.id === selectedIngredient ? item : r
            )
          : [...recipeItems, item]
      );
      setSelectedIngredient("");
      setRecipeQty(1);
    } catch (err) {
      console.error("Failed to add recipe item", err);
    }
  };

  const removeRecipeItem = async (ingredientId: string) => {
    if (!recipeProduct) return;
    try {
      await api.delete(
        `/products/${recipeProduct.id}/recipe/${ingredientId}`
      );
      setRecipeItems(
        recipeItems.filter((r) => r.ingredient.id !== ingredientId)
      );
    } catch (err) {
      console.error("Failed to remove recipe item", err);
    }
  };

  const recipeCost = recipeItems.reduce(
    (sum, r) => sum + r.ingredient.costPrice * r.quantity,
    0
  );

  if (loading) return <p className="text-slate-500">Loading products...</p>;

  const query = search.trim().toLowerCase();
  const visibleProducts = (showArchived
    ? products.filter((p) => p.isActive === false)
    : products.filter((p) => p.isActive !== false)
  ).filter((p) => {
    if (!query) return true;
    if (barcodeMatchesQuery(p.barcode, search)) return true;
    return [p.name, p.sku, p.category?.name, (p as any).brand?.name, (p as any).tags]
      .some((v) => String(v || "").toLowerCase().includes(query));
  });
  const totalPages = Math.ceil(visibleProducts.length / pageSize);
  const safePage = totalPages > 0 ? Math.min(page, totalPages) : 1;
  const pageData = visibleProducts.slice((safePage - 1) * pageSize, safePage * pageSize);
  const pageAllSelected = pageData.length > 0 && pageData.every((p) => selectedIds.has(p.id));

  return (
    <div>
      <div className="page-header">
        <h2 className="page-title">Products</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant={showArchived ? "warning-soft" : "secondary"} size="sm" onClick={() => setShowArchived(!showArchived)}>
            {showArchived ? <><Package className="w-4 h-4 inline-block" /> Show Active</> : <><Folder className="w-4 h-4 inline-block" /> Show Archived</>}
          </Button>
          <label className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-medium cursor-pointer transition bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 ${importLoading ? "opacity-50" : ""}`}>
            <Download className="w-4 h-4 inline-block" /> {importLoading ? "Importing..." : "Import CSV"}
            <input type="file" accept=".csv" className="hidden" disabled={importLoading} onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              await handleImportFile(file);
            }} />
          </label>
          <Button variant="secondary" size="sm" onClick={() => { setShowBulkPrice(true); setBulkCategory(""); setBulkValue(0); setBulkAction("increase"); setBulkMode("pct"); }}>
            <Banknote className="w-4 h-4 inline-block" /> Bulk Price
          </Button>
          {selectedIds.size > 0 && (
            <Button size="sm" variant="success" onClick={() => { printBatchLabels(); setSelectedIds(new Set()); }}>
              <Bookmark className="w-4 h-4 inline-block" /> Print Labels ({selectedIds.size})
            </Button>
          )}
          <Button
            onClick={() => {
              setEditing(null);
              setProductUnits([]);
              setUnitDraft(emptyUnitDraft());
              setUnitEditId(null);
              setForm({ ...resetForm(), sku: generateSku() });
              setShowForm(true);
            }}
          >
            + Add Product
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="flex items-center gap-2 flex-1 min-w-[240px] max-w-xl">
          <div className="relative flex-1">
            <Input
              type="text"
              placeholder="Search products by name, SKU, barcode, category or brand..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pr-8"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-sm"
                aria-label="Clear search"
              >
                ✕
              </button>
            )}
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setScannerFor("search")}
            title="Scan barcode with camera"
            className="shrink-0 h-10"
          >
            <Camera className="w-4 h-4" /> Scan
          </Button>
        </div>
        <span className="text-sm text-slate-400 dark:text-slate-500">
          {query ? `${visibleProducts.length} of ${products.length} products` : `${visibleProducts.length} products`}
        </span>
      </div>

      {showForm && (
        <Card className="mb-6">
          <CardBody>
            <h3 className="font-bold mb-4">
              {editing ? "Edit Product" : "New Product"}
            </h3>
            {/* Product Type */}
            <div className="mb-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">Product Type</p>
              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2">
                {PRODUCT_TYPES.map((t) => (
                  <button key={t.key} type="button" onClick={() => selectProductType(t.key)}
                    className={`text-left p-2.5 rounded-xl border-2 transition text-xs ${form.type === t.key ? "border-sales bg-sales-light dark:bg-sales/20" : "border-slate-200 hover:border-slate-300 dark:border-slate-700"}`}>
                    <p className="font-semibold text-slate-800 dark:text-slate-100 text-sm">{t.label}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{t.desc}</p>
                  </button>
                ))}
              </div>
              {typeMeta.hint && (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-700/40 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
                  <strong className="capitalize">{typeMeta.label}:</strong> {typeMeta.hint}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <Label>Name *</Label>
                <Input placeholder="Product name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <Field>
                <Select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                  <option value="">No category</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
              <Field>
                <Select value={form.brandId} onChange={(e) => setForm({ ...form, brandId: e.target.value })}>
                  <option value="">No brand</option>
                  {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </Select>
              </Field>
              <Field><Input type="number" step="0.01" placeholder={form.type === "raw_material" ? "Selling Price (0 if not sold)" : "Selling Price *"} value={form.sellingPrice || ""} onChange={(e) => setForm({ ...form, sellingPrice: Number(e.target.value) })} /></Field>
              <Field><Input type="number" step="0.01" placeholder="Cost Price" value={form.costPrice || ""} onChange={(e) => setForm({ ...form, costPrice: Number(e.target.value) })} /></Field>
              <Field>
                <Label>SKU / ALU</Label>
                <div className="flex gap-2">
                  <Input placeholder="SKU / ALU" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
                  <Button type="button" variant="secondary" size="sm" onClick={() => setScannerFor("sku")} title="Scan barcode with mobile camera to fill SKU / ALU">
                    <Camera className="w-4 h-4" />
                  </Button>
                </div>
              </Field>
              {typeMeta.hasBarcode && (
              <div>
                <Label>Barcode</Label>
                <div className="flex gap-2">
                  <Input
                    placeholder="Barcode — press Enter or Lookup"
                    value={form.barcode}
                    onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleBarcodeLookup(); } }}
                  />
                  <Button type="button" variant="secondary" size="sm" onClick={() => handleBarcodeLookup()} disabled={!form.barcode.trim() || barcodeLoading}>{barcodeLoading ? "..." : "Lookup"}</Button>
                  <Button type="button" variant="secondary" size="sm" onClick={() => setScannerFor("form")} title="Scan barcode with camera"><Camera className="w-4 h-4" /></Button>
                </div>
                {barcodeTaken && (
                  <p className="text-xs text-red-600 dark:text-red-400 mt-1 font-medium">
                    Barcode already used by {barcodeTaken.type} &ldquo;{barcodeTaken.usedBy}&rdquo;. Enter a unique barcode.
                  </p>
                )}
                {!barcodeTaken && barcodeChecking && form.barcode.trim() && (
                  <p className="text-xs text-slate-400 mt-1">Checking barcode...</p>
                )}
              </div>
              )}
              {barcodeFound && (
                <div className="sm:col-span-2 lg:col-span-3 bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 rounded-xl px-4 py-3 text-sm text-green-800 dark:text-green-400 flex items-center gap-3">
                  {barcodeFound.imageUrl && <img src={barcodeFound.imageUrl} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" />}
                  <div>
                    <div>Found: <strong>{barcodeFound.name}</strong>{barcodeFound.brand && <span> by {barcodeFound.brand}</span>}{barcodeFound.category && <span> · {barcodeFound.category}</span>}<span className="ml-2 text-xs bg-green-200 dark:bg-green-900 px-1.5 py-0.5 rounded">Form pre-filled from Global Catalog</span></div>
                    {barcodeFound.details && barcodeFound.details.length > 0 && (
                      <div className="text-xs mt-1 opacity-80">Populated: {barcodeFound.details.join(", ")}</div>
                    )}
                    {(form.categoryName || form.brandName || form.unitName) && (
                      <div className="text-xs mt-1 opacity-80">
                        Will be created on save: {[form.categoryName && `category "${form.categoryName}"`, form.brandName && `brand "${form.brandName}"`, form.unitName && `unit "${form.unitName}"`].filter(Boolean).join(", ")}
                      </div>
                    )}
                  </div>
                </div>
              )}
              {typeMeta.tracksStock && (
                <Field>
                  <Label>{form.isWeighted ? "Opening Stock (weight / volume allowed)" : "Opening Stock"}</Label>
                  <Input type="number" step={form.isWeighted ? "0.001" : "1"} placeholder="Stock" value={form.stock || ""} onChange={(e) => setForm({ ...form, stock: Number(e.target.value) })} />
                </Field>
              )}
              <Field><Input placeholder="Tags (comma separated)" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} /></Field>
              <Field>
                <Label>{form.type === "raw_material" ? "Base / Stock Unit" : "Unit"}</Label>
                <Select value={form.unitId} onChange={(e) => {
                  const unitId = e.target.value;
                  const unit = units.find((u) => u.id === unitId);
                  const isWeightUnit = !!unit && WEIGHT_UNITS.includes(unit.name.trim().toLowerCase());
                  setForm({
                    ...form,
                    unitId,
                    ...(isWeightUnit && typeMeta.allowsWeighted ? { isWeighted: true } : {}),
                  });
                }}>
                  <option value="">No unit</option>
                  {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </Select>
              </Field>
              <Field>
                <Label>Tax Group</Label>
                <Select
                  value={form.taxGroupId}
                  disabled={!form.isTaxable}
                  onChange={(e) => setForm({ ...form, taxGroupId: e.target.value, tax: e.target.value ? 0 : form.tax })}
                >
                  <option value="">
                    {storeTax.rate > 0 ? `Store default — ${storeTax.name} ${storeTax.rate}%` : "Store default — no tax"}
                  </option>
                  {taxGroups.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.rate}%)</option>)}
                </Select>
              </Field>
              <Field>
                <Label>Custom Tax Rate (%)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min={0}
                  placeholder="Use tax group / store default"
                  value={form.tax || ""}
                  onChange={(e) => setForm({ ...form, tax: Number(e.target.value) })}
                  disabled={!form.isTaxable || !!form.taxGroupId}
                />
              </Field>
              <div className="sm:col-span-2">
                <Label>Description</Label>
                <Input placeholder="Optional description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
              {typeMeta.tracksStock && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={typeMeta.forceStock ? true : form.trackStock} disabled={typeMeta.forceStock} onChange={(e) => setForm({ ...form, trackStock: e.target.checked })} className="w-4 h-4 accent-sales" />
                  Track Stock {typeMeta.forceStock && <span className="text-xs text-slate-400">(required)</span>}
                </label>
              )}
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.isTaxable}
                  onChange={(e) => setForm({ ...form, isTaxable: e.target.checked, ...(e.target.checked ? {} : { taxGroupId: "", tax: 0 }) })}
                  className="w-4 h-4 accent-sales"
                />
                Taxable
                <span className="text-xs text-slate-400">(uncheck for tax-exempt)</span>
              </label>
              {!form.isTaxable && (
                <p className="sm:col-span-2 lg:col-span-3 text-xs text-slate-500">
                  This product is marked tax-exempt — no tax will be added in POS or on documents.
                </p>
              )}
              {typeMeta.allowsWeighted && (
                <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-700/30 px-4 py-3">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input type="checkbox" checked={form.isWeighted} onChange={(e) => setForm({ ...form, isWeighted: e.target.checked })} className="w-4 h-4 accent-sales" />
                    Sold by weight / volume (allow decimal quantities)
                  </label>
                  <p className="text-[11px] text-slate-400 mt-1 ml-6">
                    Use for items sold in grams, kilograms, millilitres or litres. In POS the cashier can type a quantity like 0.25 kg or 200 g instead of pressing + repeatedly.
                  </p>
                </div>
              )}
              {typeMeta.tracksStock && (typeMeta.forceStock || form.trackStock) && (
                <div className="sm:col-span-2 lg:col-span-3 border-t pt-3 mt-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Reorder Settings</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div><Label className="text-slate-400">Reorder Level</Label><Input type="number" value={form.reorderLevel || ""} onChange={(e) => setForm({ ...form, reorderLevel: Number(e.target.value) })} /></div>
                    <div><Label className="text-slate-400">Target Stock</Label><Input type="number" value={form.targetStock || ""} onChange={(e) => setForm({ ...form, targetStock: Number(e.target.value) })} /></div>
                    <div><Label className="text-slate-400">Min Order Qty</Label><Input type="number" value={form.minimumOrderQty || ""} onChange={(e) => setForm({ ...form, minimumOrderQty: Number(e.target.value) })} /></div>
                    <div><Label className="text-slate-400">Order Multiple</Label><Input type="number" value={form.orderMultiple || ""} onChange={(e) => setForm({ ...form, orderMultiple: Number(e.target.value) })} /></div>
                    <div>
                      <Label className="text-slate-400">Preferred Supplier</Label>
                      <Select value={form.preferredSupplierId} onChange={(e) => setForm({ ...form, preferredSupplierId: e.target.value })}>
                        <option value="">None</option>
                        {suppliers.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </Select>
                    </div>
                  </div>
                </div>
              )}
              {/* Per-product selling units — saved with the product (add/edit both) */}
              {typeMeta.hasUnits && (
                <div className="sm:col-span-2 lg:col-span-3 border-t pt-3 mt-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Selling Units <span className="normal-case font-normal text-slate-400">(e.g. 1 case = 24 pcs)</span></p>
                  <p className="text-[11px] text-slate-400 mb-2">
                    Base unit sells at the product selling price. Extra units can have their own price — leave price blank to use scale × base price. Give each unit its own barcode (e.g. the case or box barcode) so scanning it in POS adds that unit directly.
                  </p>
                  <div className="space-y-2 mb-2">
                    {productUnits.map((u) => (
                      <div key={u.id} className="flex items-center gap-2 text-sm flex-wrap rounded-xl border border-slate-100 dark:border-slate-700/60 px-2.5 py-2">
                        {unitEditId === u.id ? (
                          <>
                            <Input className="!w-36" value={unitEdit.name} onChange={(e) => setUnitEdit({ ...unitEdit, name: e.target.value })} placeholder="Unit name" />
                            <Input className="!w-24" type="number" step="0.01" min={0} value={unitEdit.scale} onChange={(e) => setUnitEdit({ ...unitEdit, scale: Number(e.target.value) })} placeholder="Scale" title="Base units per unit" />
                            <Input className="!w-40" type="number" step="0.01" min={0} disabled={unitEdit.isBase}
                              value={unitEdit.price}
                              placeholder={unitEdit.isBase ? "Base price" : `Auto ${((Number(unitEdit.scale) || 1) * form.sellingPrice).toFixed(2)}`}
                              onChange={(e) => setUnitEdit({ ...unitEdit, price: e.target.value })} title="Selling price for this unit" />
                            <div className="flex items-center gap-1 flex-1 min-w-[220px] max-w-[340px]">
                              <Input className="!w-auto flex-1 min-w-0" value={unitEdit.barcode} onChange={(e) => setUnitEdit({ ...unitEdit, barcode: e.target.value })} placeholder="Unit barcode (optional)" title="Barcode option for this selling unit" />
                              <Button type="button" variant="secondary" size="xs" onClick={() => setScannerFor("unit-edit")} title="Scan barcode with mobile camera for this selling unit">
                                <Camera className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                            <label className="flex items-center gap-1 text-xs"><input type="checkbox" className="w-3.5 h-3.5 accent-sales" checked={unitEdit.isBase} onChange={(e) => setUnitEdit({ ...unitEdit, isBase: e.target.checked, ...(e.target.checked ? { price: "" } : {}) })} /> base</label>
                            <label className="flex items-center gap-1 text-xs"><input type="checkbox" className="w-3.5 h-3.5 accent-sales" checked={unitEdit.isDefault} onChange={(e) => setUnitEdit({ ...unitEdit, isDefault: e.target.checked })} /> POS default</label>
                            <Button size="xs" onClick={() => saveUnitEdit(u.id)}>Save</Button>
                            <Button size="xs" variant="secondary" onClick={() => setUnitEditId(null)}>Cancel</Button>
                          </>
                        ) : (
                          <>
                            <span className="font-medium w-32 truncate" title={u.name}>{u.name}</span>
                            <span className="text-slate-500 dark:text-slate-400 w-20 whitespace-nowrap">× {u.scale}</span>
                            <span className="text-xs text-slate-600 dark:text-slate-300 w-48 whitespace-nowrap">
                              {u.isBase
                                ? "Base price"
                                : u.price != null
                                  ? `Price ${formatCurrency(Number(u.price))}`
                                  : `Auto ${formatCurrency(u.scale * form.sellingPrice)}`}
                            </span>
                            <span className="text-xs font-mono text-slate-500 dark:text-slate-400 flex-1 min-w-[180px] truncate" title={u.barcode || ""}>
                              {u.barcode ? `Barcode ${u.barcode}` : "No barcode"}
                            </span>
                            {u.isBase && <Badge variant="neutral">base</Badge>}
                            {u.isDefault && <Badge variant="primary">POS default</Badge>}
                            <button type="button" className="text-sales text-xs font-medium" onClick={() => { setUnitEditId(u.id); setUnitEdit({ name: u.name, scale: u.scale, price: u.price != null ? String(u.price) : "", barcode: u.barcode || "", isBase: u.isBase, isDefault: u.isDefault }); }}>Edit</button>
                            <button type="button" className="text-red-500 text-xs font-medium hover:text-red-700" onClick={() => deleteUnit(u.id)}>Delete</button>
                          </>
                        )}
                      </div>
                    ))}
                    {productUnits.length === 0 && <p className="text-xs text-slate-400">No units defined — the product sells in single {form.unitId ? "base units" : "pieces"}.</p>}
                  </div>
                  <div className="flex items-center gap-2 text-sm flex-wrap">
                    <Input className="!w-36" value={unitDraft.name} onChange={(e) => setUnitDraft({ ...unitDraft, name: e.target.value })} placeholder="New unit name" />
                    <Input className="!w-24" type="number" step="0.01" min={0} value={unitDraft.scale} onChange={(e) => setUnitDraft({ ...unitDraft, scale: Number(e.target.value) })} placeholder="Scale" title="Base units per unit" />
                    <Input className="!w-40" type="number" step="0.01" min={0} disabled={unitDraft.isBase}
                      value={unitDraft.price}
                      placeholder={unitDraft.isBase ? "Base price" : `Auto ${((Number(unitDraft.scale) || 1) * form.sellingPrice).toFixed(2)}`}
                      onChange={(e) => setUnitDraft({ ...unitDraft, price: e.target.value })} title="Selling price for this unit" />
                    <div className="flex items-center gap-1 flex-1 min-w-[220px] max-w-[340px]">
                      <Input className="!w-auto flex-1 min-w-0" value={unitDraft.barcode} onChange={(e) => setUnitDraft({ ...unitDraft, barcode: e.target.value })} placeholder="Unit barcode (optional)" title="Barcode option for this selling unit" />
                      <Button type="button" variant="secondary" size="xs" onClick={() => setScannerFor("unit-draft")} title="Scan barcode with mobile camera for this selling unit">
                        <Camera className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                    <label className="flex items-center gap-1 text-xs"><input type="checkbox" className="w-3.5 h-3.5 accent-sales" checked={unitDraft.isBase} onChange={(e) => setUnitDraft({ ...unitDraft, isBase: e.target.checked, ...(e.target.checked ? { price: "" } : {}) })} /> base</label>
                    <label className="flex items-center gap-1 text-xs"><input type="checkbox" className="w-3.5 h-3.5 accent-sales" checked={unitDraft.isDefault} onChange={(e) => setUnitDraft({ ...unitDraft, isDefault: e.target.checked })} /> POS default</label>
                    <Button size="xs" onClick={addUnit}>Add unit</Button>
                  </div>
                </div>
              )}
              {/* Fallback Color */}
              <div>
                <Label>Fallback Color</Label>
                <div className="flex gap-1.5 flex-wrap">
                  {COLOR_OPTIONS.map((c) => (
                    <button key={c} type="button" onClick={() => setForm({ ...form, fallbackColor: form.fallbackColor === c ? "" : c })}
                      className={`w-7 h-7 rounded-lg transition-all ${form.fallbackColor === c ? "ring-2 ring-offset-2 ring-slate-800 scale-110" : ""}`} style={{ backgroundColor: c }} />
                  ))}
                </div>
              </div>
              <div className="sm:col-span-2">
                <Label>Product Image</Label>
                <div className="flex items-center gap-3">
                  {form.image && <img src={assetUrl(form.image)} alt="" className="w-16 h-16 rounded-lg object-cover border" />}
                  <input type="file" accept="image/*" onChange={(e) => {
                    const file = e.target.files?.[0]; if (!file) return;
                    if (editing) {
                      const fd = new FormData(); fd.append("file", file);
                      const token = localStorage.getItem("token");
                      fetch((process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000") + "/products/" + editing.id + "/upload-image", { method: "POST", headers: token ? { Authorization: "Bearer " + token } : {}, body: fd }).then(async (res) => { const updated = await res.json(); setForm({ ...form, image: updated.image }); toast("Image uploaded!", "success"); }).catch(() => toast("Upload failed", "error"));
                    } else { const reader = new FileReader(); reader.onload = () => setForm({ ...form, image: reader.result as string }); reader.readAsDataURL(file); }
                  }} className="text-sm text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-sales-light file:text-sales hover:file:bg-sales-light" />
                  {form.image && <button onClick={() => setForm({ ...form, image: "" })} className="text-xs text-red-500 hover:text-red-700">Remove</button>}
                </div>
              </div>
            </div>
            <div className="flex gap-2 mt-4">
              <Button onClick={handleSave}>
                {editing ? "Update" : "Save"}
              </Button>
              <Button variant="secondary"
                onClick={() => {
                  setShowForm(false);
                  setEditing(null);
                  setProductUnits([]);
                  setUnitDraft(emptyUnitDraft());
                  setUnitEditId(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      <TableContainer>
        {selectedIds.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 px-5 py-3 bg-sales-light dark:bg-sales/20 border-b border-sales/20 dark:border-sales/30">
            <span className="text-sm text-sales dark:text-sales font-medium">{selectedIds.size} selected</span>
            {selectedIds.size < visibleProducts.length && (
              <Button size="xs" variant="secondary" onClick={() => setSelectedIds(new Set(visibleProducts.map((p) => p.id)))}>
                Select all {visibleProducts.length} products
              </Button>
            )}
            <Button size="xs" variant="warning-soft" onClick={async () => {
              if (!confirm(`Archive ${selectedIds.size} products?`)) return;
              try { await api.post("/products/batch-archive", { ids: [...selectedIds] }); setSelectedIds(new Set()); const r = await api.get<Product[]>("/products"); setProducts(r); toast("Archived!", "success"); } catch { toast("Failed", "error"); }
            }}>Archive Selected</Button>
            <Button size="xs" variant="danger-soft" onClick={async () => {
              if (!confirm(`Permanently delete ${selectedIds.size} products? This cannot be undone. Products used in sales, inventory or purchasing records will be skipped.`)) return;
              try {
                const res = await api.post<{ count: number; skipped?: { id: string; name: string; reason: string }[] }>("/products/batch-delete", { ids: [...selectedIds] });
                setSelectedIds(new Set());
                const r = await api.get<Product[]>("/products"); setProducts(r);
                if (res.skipped && res.skipped.length > 0) {
                  toast(`Deleted ${res.count} product(s). Skipped ${res.skipped.length} used in transactions: ${res.skipped.slice(0, 3).map((s) => s.name).join(", ")}${res.skipped.length > 3 ? "…" : ""}. Archive them instead.`, "warning");
                } else {
                  toast(`Deleted ${res.count} product(s)!`, "success");
                }
              } catch (err: any) { toast(err?.message || "Failed to delete products", "error"); }
            }}>Delete Selected</Button>
            <Button size="xs" variant="secondary" className="ml-auto" onClick={() => setSelectedIds(new Set())}>Clear</Button>
          </div>
        )}
        <TableScroll>
          <Table>
            <THead>
              <Tr>
                <Th className="w-10">
                  <input type="checkbox" className="w-4 h-4 accent-sales" title="Select page"
                    checked={pageAllSelected}
                    onChange={() => {
                      const next = new Set(selectedIds);
                      if (pageAllSelected) pageData.forEach((p) => next.delete(p.id));
                      else pageData.forEach((p) => next.add(p.id));
                      setSelectedIds(next);
                    }} />
                </Th>
                <Th>Name</Th>
                <Th>SKU</Th>
                <Th>Barcode</Th>
                <Th>Type</Th>
                <Th>Brand</Th>
                <Th>Unit</Th>
                <Th>Category</Th>
                <Th>Price</Th>
                <Th>Cost</Th>
                <Th>Tax</Th>
                <Th>Stock</Th>
                <Th>Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {pageData.map((p) => (
                <Tr key={p.id} className={selectedIds.has(p.id) ? "bg-sales-light dark:bg-sales/15" : ""}>
                  <Td>
                    <input type="checkbox" className="w-4 h-4 accent-sales"
                      checked={selectedIds.has(p.id)}
                      onChange={() => {
                        const next = new Set(selectedIds);
                        if (next.has(p.id)) next.delete(p.id); else next.add(p.id);
                        setSelectedIds(next);
                      }} />
                  </Td>
                  <Td className="font-medium">{p.name}</Td>
                  <Td className="text-slate-500">{p.sku || "-"}</Td>
                  <Td className="text-slate-500 font-mono text-xs">{p.barcode || "-"}</Td>
                  <Td>
                    <Badge variant="neutral" className="capitalize">
                      {((p as any).type || "standard").replace("_", " ")}
                      {p.isWeighted ? " · weighted" : ""}
                    </Badge>
                  </Td>
                  <Td className="text-slate-500 text-sm">{(p as any).brand?.name || "-"}</Td>
                  <Td className="text-slate-500 text-sm">{(p as any).unit?.name || "-"}</Td>
                  <Td className="text-slate-500">{p.category?.name || "-"}</Td>
                  <Td>MVR {p.sellingPrice}</Td>
                  <Td>{p.costPrice ? `MVR ${p.costPrice}` : "-"}</Td>
                  <Td>
                    <Badge variant={p.isTaxable !== false ? "success" : "neutral"}>
                      {p.isTaxable !== false ? "Taxable" : "Non-tax"}
                    </Badge>
                  </Td>
                  <Td>
                    <Badge variant={!p.trackStock ? "neutral" : p.stock > 10 ? "success" : "danger"}>
                      {p.trackStock ? (Number.isInteger(Number(p.stock)) ? p.stock : Number(p.stock).toFixed(3).replace(/\.?0+$/, "")) : "N/A"}
                    </Badge>
                  </Td>
                  <Td className="space-x-3 whitespace-nowrap">
                    <Button variant="ghost" size="xs" className="text-emerald-600 hover:text-emerald-800" onClick={() => printLabel(p)}>Label</Button>
                    <Button variant="ghost" size="xs" className="text-sales hover:text-sales" onClick={() => handleEdit(p)}>Edit</Button>
                    <Button variant="ghost" size="xs" className="text-blue-600 hover:text-blue-800" onClick={() => handleDuplicate(p)}>Duplicate</Button>
                    <Button variant="ghost" size="xs" className="text-purple-600 hover:text-purple-800" onClick={() => openVariants(p)}>Variants</Button>
                    {isRecipeMode && <Button variant="ghost" size="xs" className="text-green-600 hover:text-green-800" onClick={() => openRecipe(p)}>Recipe</Button>}
                    <Button variant="ghost" size="xs"
                      className={p.isActive === false ? "text-emerald-600 hover:text-emerald-800" : "text-amber-600 hover:text-amber-800"}
                      onClick={() => handleToggleActive(p)}>
                      {p.isActive === false ? "Restore" : "Archive"}
                    </Button>
                    <Button variant="ghost" size="xs" className="text-red-600 hover:text-red-800" onClick={() => handleDelete(p.id)}>Delete</Button>
                  </Td>
                </Tr>
              ))}
              {pageData.length === 0 && (
                <Tr><Td colSpan={13}><EmptyState icon={<Package className="w-8 h-8" />} title="No products found" /></Td></Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      <div className="flex flex-wrap items-center gap-3 text-sm text-slate-500 mt-2">
        <a href={`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}/templates/product-import-template.csv`} download className="text-sales hover:text-sales font-medium"><Download className="w-4 h-4 inline-block" /> Download CSV Template</a>
        <Button variant="ghost" size="sm" className="text-green-600 hover:text-green-800" onClick={() => {
          const header = "Name,SKU,Barcode,SellingPrice,CostPrice,Category,Stock,Taxable\n";
          const rows = products.map((p) => `"${p.name}","${p.sku || ""}","${p.barcode || ""}",${p.sellingPrice},${p.costPrice || 0},"${p.category?.name || ""}",${p.trackStock ? p.stock : 0},${p.isTaxable !== false ? "Yes" : "No"}`).join("\n");
          const blob = new Blob(["\uFEFF" + header + rows], { type: "text/csv;charset=utf-8;" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a"); a.href = url; a.download = "products-export.csv"; a.click();
          URL.revokeObjectURL(url);
        }}><FileSpreadsheet className="w-4 h-4 inline-block" /> Export CSV</Button>
        <Button variant="ghost" size="sm" className="text-purple-600 hover:text-purple-800" onClick={async () => {
          if (!confirm("Generate barcodes for all products without one?")) return;
          try { const r = await api.post<{ count: number }>("/products/batch-generate-barcodes", {}); toast(`${r.count} barcodes generated!`, "success"); const refreshed = await api.get<Product[]>("/products"); setProducts(refreshed); } catch { toast("Failed", "error"); }
        }}><Bookmark className="w-4 h-4 inline-block" /> Generate Barcodes</Button>
        <Button variant="ghost" size="sm" className="text-indigo-600 hover:text-indigo-800" disabled={skuGenerating} onClick={async () => {
          if (!confirm("Generate SKUs for all products that don't have one?")) return;
          setSkuGenerating(true);
          try {
            const r = await api.post<{ count: number }>("/products/batch-generate-skus", {});
            toast(r.count > 0 ? `${r.count} SKUs generated!` : "All products already have a SKU", "success");
            const refreshed = await api.get<Product[]>("/products");
            setProducts(refreshed);
          } catch (err: any) { toast(err?.message || "Failed to generate SKUs", "error"); }
          setSkuGenerating(false);
        }}><Bookmark className="w-4 h-4 inline-block" /> {skuGenerating ? "Generating SKUs..." : "Generate SKUs"}</Button>
      </div>

      {/* Bulk Price Update Modal */}
      <Modal
        open={showBulkPrice}
        onClose={() => setShowBulkPrice(false)}
        title="Bulk Price Update"
        size="sm"
        footer={
          <Button onClick={async () => {
            if (!bulkValue || bulkValue <= 0) { toast("Enter a value", "error"); return; }
            setBulkRunning(true);
            try {
              const target = bulkCategory ? products.filter(p => p.category?.id === bulkCategory) : products;
              let updated = 0;
              for (const p of target) {
                let newPrice = p.sellingPrice;
                if (bulkAction === "set") {
                  newPrice = bulkValue;
                } else if (bulkMode === "pct") {
                  const factor = bulkAction === "increase" ? (1 + bulkValue / 100) : (1 - bulkValue / 100);
                  newPrice = Math.round(p.sellingPrice * factor * 100) / 100;
                } else {
                  newPrice = bulkAction === "increase" ? p.sellingPrice + bulkValue : p.sellingPrice - bulkValue;
                }
                if (newPrice < 0) newPrice = 0;
                await api.put(`/products/${p.id}`, { sellingPrice: newPrice });
                updated++;
              }
              const refreshed = await api.get<any[]>("/products"); setProducts(refreshed);
              setShowBulkPrice(false);
              toast(`${updated} products updated!`, "success");
            } catch { toast("Bulk update failed", "error"); }
            setBulkRunning(false);
          }} loading={bulkRunning} disabled={bulkRunning || bulkValue <= 0}>
            {bulkRunning ? "Updating..." : "Apply to All"}
          </Button>
        }
      >
        <div className="space-y-4">
          <Field label="Category (leave empty for all)">
            <Select value={bulkCategory} onChange={(e) => setBulkCategory(e.target.value)}>
              <option value="">All Categories</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Action">
            <div className="flex gap-2">
              {(["increase", "decrease", "set"] as const).map((a) => (
                <FilterChip key={a} active={bulkAction === a} onClick={() => setBulkAction(a)} className="capitalize">{a}</FilterChip>
              ))}
            </div>
          </Field>
          <Field label="Mode">
            <div className="flex gap-2">
              <FilterChip active={bulkMode === "pct"} onClick={() => setBulkMode("pct")}>Percentage (%)</FilterChip>
              <FilterChip active={bulkMode === "fixed"} onClick={() => setBulkMode("fixed")}>Fixed Amount</FilterChip>
            </div>
          </Field>
          <Field label={bulkMode === "pct" ? "Percentage" : "Amount (MVR)"}>
            <Input type="number" value={bulkValue || ""} onChange={(e) => setBulkValue(Number(e.target.value))} />
          </Field>
          <p className="text-xs text-slate-500">Affected products: {products.filter(p => !bulkCategory || p.category?.id === bulkCategory).length}</p>
        </div>
      </Modal>

      {/* Duplicate Barcode Prompt Modal */}
      <Modal
        open={!!importPreview}
        onClose={() => { if (!importApplying) { setImportPreview(null); setImportFile(null); } }}
        title="Duplicate barcodes found"
        size="md"
        footer={
          <div className="flex flex-col sm:flex-row gap-2 w-full">
            <Button className="flex-1" onClick={() => importFile && applyImport(importFile, "merge")} loading={importApplying === "merge"} disabled={!!importApplying}>Merge duplicates</Button>
            <Button variant="secondary" className="flex-1" onClick={() => importFile && applyImport(importFile, "skip")} loading={importApplying === "skip"} disabled={!!importApplying}>Skip duplicates</Button>
            <Button variant="ghost" onClick={() => { setImportPreview(null); setImportFile(null); }} disabled={!!importApplying}>Cancel</Button>
          </div>
        }
      >
        {importPreview && (
          <>
            <p className="text-sm text-slate-600 dark:text-slate-300 mb-2">
              {importPreview.duplicates.length} row(s) use a barcode that already exists in your products or is repeated in the file ({importPreview.total} rows total).
            </p>
            <p className="text-xs text-slate-500 mb-3">
              <strong>Merge</strong> updates the existing product with the CSV values and keeps importing new rows.
              <strong> Skip</strong> leaves existing products unchanged and ignores these rows.
            </p>
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700 border rounded-xl px-3">
              {importPreview.duplicates.map((d, i) => (
                <div key={i} className="py-2 text-xs">
                  <span className="font-mono font-semibold">{d.barcode}</span> — Row {d.row}: {d.name}{" "}
                  <span className="text-amber-600 dark:text-amber-400">
                    {d.reason === "exists" ? `matches existing product "${d.existingName}"` : `duplicate of row ${d.duplicateOfRow} "${d.existingName}"`}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </Modal>

      {/* Import Result Modal */}
      <Modal
        open={!!importResult}
        onClose={() => setImportResult(null)}
        title="Import Results"
        size="sm"
        footer={<Button variant="secondary" onClick={() => setImportResult(null)}>Close</Button>}
      >
        {importResult && (
          <>
            <p className="text-sm text-slate-500 mb-4">{importResult.total} rows processed.</p>
            {(importResult.created > 0 || (importResult.updated || 0) > 0 || (importResult.skipped || 0) > 0) && (
              <div className="space-y-1 mb-3 text-sm">
                {importResult.created > 0 && <p className="text-green-600 font-medium"><Check className="w-4 h-4 inline-block" /> {importResult.created} created</p>}
                {(importResult.updated || 0) > 0 && <p className="text-blue-600 font-medium">{importResult.updated} merged/updated</p>}
                {(importResult.skipped || 0) > 0 && <p className="text-amber-600 font-medium">{importResult.skipped} skipped (duplicate barcode)</p>}
              </div>
            )}
            {importResult.errors.length > 0 && (
              <div className="max-h-40 overflow-y-auto space-y-1 mb-3">
                <p className="text-sm text-red-600 font-medium">Errors ({importResult.errors.length}):</p>
                {importResult.errors.map((e, i) => (
                  <p key={i} className="text-xs text-red-500">Row {e.row}: {e.message}</p>
                ))}
              </div>
            )}
          </>
        )}
      </Modal>

      <BarcodeScannerModal
        open={!!scannerFor}
        title={
          scannerFor === "form" ? "Scan Barcode for Product"
          : scannerFor === "sku" ? "Scan Barcode for SKU / ALU"
          : scannerFor === "unit-draft" || scannerFor === "unit-edit" ? "Scan Barcode for Selling Unit"
          : scannerFor === "variant-sku" || scannerFor === "variant-barcode" ? "Scan Barcode for Variant"
          : "Scan Barcode to Search Products"
        }
        onClose={() => setScannerFor(null)}
        onDetected={(rawCode) => {
          const code = rawCode.trim();
          const target = scannerFor;
          setScannerFor(null);
          if (target === "form") {
            setForm((prev) => ({ ...prev, barcode: code }));
            handleBarcodeLookup(code);
            return;
          }
          if (target === "sku") {
            setForm((prev) => ({ ...prev, sku: code }));
            toast("SKU / ALU filled from scanned barcode", "success");
            return;
          }
          if (target === "unit-draft") {
            setUnitDraft((prev) => ({ ...prev, barcode: code }));
            toast("Selling unit barcode scanned", "success");
            return;
          }
          if (target === "unit-edit") {
            setUnitEdit((prev) => ({ ...prev, barcode: code }));
            toast("Selling unit barcode scanned", "success");
            return;
          }
          if (target === "variant-sku") {
            setVForm((prev) => ({ ...prev, sku: code }));
            return;
          }
          if (target === "variant-barcode") {
            setVForm((prev) => ({ ...prev, barcode: code }));
            return;
          }
          setSearch(code);
          const q = code.toLowerCase();
          const match = products.find((p) =>
            barcodesMatch(p.barcode, code) || (p.sku && p.sku.trim().toLowerCase() === q)
          );
          if (!match) {
            toast(`No product found for barcode "${code}"`, "error");
          } else if (match.isActive === false) {
            setShowArchived(true);
          }
        }}
      />

      <iframe ref={frameRef} style={{ position: "absolute", width: 0, height: 0, border: "none" }} title="label-print-frame" />

      <Pagination page={safePage} totalPages={totalPages} onPageChange={setPage} totalItems={visibleProducts.length} />

      {/* ─── Variant Modal ──────────────────────────────────── */}
      <Modal
        open={!!variantProduct}
        onClose={() => setVariantProduct(null)}
        title={variantProduct ? `Variants — ${variantProduct.name}` : ""}
        size="lg"
      >
        <div className="flex flex-wrap gap-2 mb-4">
          <Input placeholder="Name" value={vForm.name} onChange={(e) => setVForm({ ...vForm, name: e.target.value })} className="flex-1 min-w-[120px]" />
          <div className="flex items-center gap-1">
            <Input placeholder="SKU / ALU" value={vForm.sku} onChange={(e) => setVForm({ ...vForm, sku: e.target.value })} className="!w-32" />
            <Button type="button" variant="secondary" size="sm" onClick={() => setScannerFor("variant-sku")} title="Scan barcode with mobile camera for variant SKU">
              <Camera className="w-4 h-4" />
            </Button>
          </div>
          <div className="flex items-center gap-1">
            <Input placeholder="Barcode" value={vForm.barcode} onChange={(e) => setVForm({ ...vForm, barcode: e.target.value })} className="!w-40" />
            <Button type="button" variant="secondary" size="sm" onClick={() => setScannerFor("variant-barcode")} title="Scan barcode with mobile camera for variant barcode">
              <Camera className="w-4 h-4" />
            </Button>
          </div>
          <Input type="number" step="0.01" placeholder="Price adj." value={vForm.priceAdjustment || ""} onChange={(e) => setVForm({ ...vForm, priceAdjustment: Number(e.target.value) })} className="!w-32" />
          <Input type="number" step="1" placeholder="Stock" value={vForm.stock || ""} onChange={(e) => setVForm({ ...vForm, stock: Number(e.target.value) })} className="!w-32" />
          <Button onClick={saveVariant} size="sm">
            {editVariant ? "Update" : "Add"}
          </Button>
          {editVariant && (
            <Button variant="secondary" size="sm" onClick={() => { setEditVariant(null); setVForm({ name: "", sku: "", barcode: "", priceAdjustment: 0, stock: 0, trackStock: true }); }}>
              Cancel
            </Button>
          )}
        </div>

        <div className="divide-y dark:divide-slate-700 max-h-60 overflow-y-auto">
          {variants.length === 0 && <p className="text-slate-400 text-sm py-4 text-center">No variants yet.</p>}
          {variants.map((v) => (
            <div key={v.id} className="flex items-center justify-between py-3">
              <div>
                <p className="font-medium text-sm">{v.name}</p>
                <p className="text-xs text-slate-500">{v.sku && `SKU: ${v.sku}`}{v.barcode && ` | Barcode: ${v.barcode}`} | Adj: MVR {v.priceAdjustment.toFixed(2)} | Stock: {v.trackStock ? v.stock : "N/A"}</p>
              </div>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" className="text-sales hover:text-sales" onClick={() => { setEditVariant(v); setVForm({ name: v.name, sku: v.sku || "", barcode: v.barcode || "", priceAdjustment: v.priceAdjustment, stock: v.stock, trackStock: v.trackStock }); }}>Edit</Button>
                <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-700" onClick={() => deleteVariant(v.id)}>✕</Button>
              </div>
            </div>
          ))}
        </div>
      </Modal>

      {/* ─── Recipe Modal ──────────────────────────────────── */}
      <Modal
        open={!!recipeProduct}
        onClose={() => setRecipeProduct(null)}
        title={recipeProduct ? `Recipe — ${recipeProduct.name}` : ""}
        size="lg"
      >
        {recipeProduct && (
          <>
            <p className="text-sm text-slate-500 mb-4">
              Selling Price: MVR {recipeProduct.sellingPrice.toFixed(2)}
              {" | "}
              Recipe Cost:{" "}
              <span className={recipeCost <= recipeProduct.sellingPrice ? "text-green-600 font-bold" : "text-red-600 font-bold"}>
                MVR {recipeCost.toFixed(2)}
              </span>
              {" | "}
              Margin:{" "}
              {recipeProduct.sellingPrice > 0
                ? (((recipeProduct.sellingPrice - recipeCost) / recipeProduct.sellingPrice) * 100).toFixed(1)
                : 0}
              %
            </p>

            <div className="flex gap-2 mb-4">
              <Select
                value={selectedIngredient}
                onChange={(e) => setSelectedIngredient(e.target.value)}
              >
                <option value="">Select ingredient...</option>
                {allIngredients
                  .filter((i) => i.isActive !== false)
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.unit}) — MVR {i.costPrice.toFixed(2)}
                    </option>
                  ))}
              </Select>
              <Input
                type="number"
                placeholder="Qty"
                value={recipeQty || ""}
                onChange={(e) => setRecipeQty(Number(e.target.value))}
                className="w-20"
              />
              <Button
                onClick={addRecipeItem}
                disabled={!selectedIngredient}
              >
                Add
              </Button>
            </div>

            <div className="divide-y dark:divide-slate-700">
              {recipeItems.length === 0 && (
                <p className="text-slate-400 text-sm py-4 text-center">No ingredients in this recipe yet.</p>
              )}
              {recipeItems.map((r) => (
                <div key={r.ingredient.id} className="flex items-center justify-between py-3">
                  <div>
                    <p className="font-medium text-sm">{r.ingredient.name}</p>
                    <p className="text-xs text-slate-500">{r.quantity} {r.ingredient.unit} × MVR {r.ingredient.costPrice.toFixed(2)}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-medium">MVR {(r.quantity * r.ingredient.costPrice).toFixed(2)}</span>
                    <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-700" onClick={() => removeRecipeItem(r.ingredient.id)}>✕</Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-between mt-4 pt-4 border-t dark:border-slate-700 font-bold">
              <span>Total Recipe Cost</span>
              <span>MVR {recipeCost.toFixed(2)}</span>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
