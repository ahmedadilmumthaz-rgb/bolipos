"use client";

import { useEffect, useState } from "react";
import {
  Monitor, NotebookPen, Package, Settings, Store, UtensilsCrossed, CreditCard, Calculator,
  ReceiptText, FileText, Percent, Tags, Ruler, Printer, Layers, Landmark, ShieldCheck, Mail, Building2,
  type LucideIcon,
} from "lucide-react";

import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {z} from "zod";
import {api} from "@/lib/api";
import {formatCurrency} from "@/lib/currency";
import {useToast} from "@/components/Toast";
import {useAuth} from "@/store/auth";
import Toggle from "@/components/Toggle";
import { Button, Card, CardBody, CardTitle, Input, Select, Textarea } from "@/components/ui";

const TABS = ["General", "POS", "Restaurant", "Payments", "Register", "Receipts", "Taxes", "Tax Groups", "Units", "Devices", "Modules", "Documents", "Business", "Catalogue", "Assets", "Roles", "Email"] as const;
type Tab = (typeof TABS)[number];

const TAB_META: Record<Tab, { label: string; description: string; icon: LucideIcon }> = {
  General: { label: "General", description: "Business mode, currency and regional defaults.", icon: Settings },
  Business: { label: "Business", description: "Business name, contact details, tax registration and address.", icon: Building2 },
  POS: { label: "POS", description: "POS layout, checkout defaults, cash buttons and receipt printing.", icon: Store },
  Restaurant: { label: "Restaurant", description: "Kitchen prep times, station routing and guest defaults.", icon: UtensilsCrossed },
  Payments: { label: "Payments", description: "Choose which payment methods are available at checkout.", icon: CreditCard },
  Register: { label: "Register", description: "Cash drawer denominations and register defaults.", icon: Calculator },
  Receipts: { label: "Receipts", description: "Receipt branding, header, layout and preview.", icon: ReceiptText },
  Documents: { label: "Documents", description: "Invoice and quote numbering, terms and document presentation.", icon: FileText },
  Taxes: { label: "Taxes", description: "Tax rates, inclusive pricing and recoverable GST.", icon: Percent },
  "Tax Groups": { label: "Tax Groups", description: "Combine tax rates into groups for products and services.", icon: Tags },
  Units: { label: "Units", description: "Units used for stock, products and selling quantities.", icon: Ruler },
  Catalogue: { label: "Catalogue", description: "Brands, customer groups and catalogue defaults.", icon: Package },
  Devices: { label: "Devices", description: "Printer and customer display devices.", icon: Printer },
  Modules: { label: "Modules", description: "Enable or disable store modules and integrations.", icon: Layers },
  Assets: { label: "Assets", description: "Asset numbering, thresholds and depreciation defaults.", icon: Landmark },
  Roles: { label: "Roles", description: "Permission matrix for staff roles.", icon: ShieldCheck },
  Email: { label: "Email", description: "SMTP and Mailgun settings for business emails.", icon: Mail },
};

const TAB_GROUPS: { label: string; items: Tab[] }[] = [
  { label: "Business", items: ["General", "Business", "POS", "Restaurant", "Payments", "Register", "Receipts", "Documents"] },
  { label: "Catalogue & Tax", items: ["Catalogue", "Taxes", "Tax Groups", "Units"] },
  { label: "Store Setup", items: ["Modules", "Devices", "Assets"] },
  { label: "Team & Communication", items: ["Roles", "Email"] },
];

const settingsSchema = z.object({
  businessMode: z.string().min(1, "Required"),
  currency: z.string().min(1, "Required"),
  defaultTaxRate: z.coerce.number().min(0),
  timezone: z.string().min(1, "Required"),
  defaultPaymentMethod: z.string().optional(),
  businessName: z.string().optional(),
  businessAddress: z.string().optional(),
  businessPhone: z.string().optional(),
  businessEmail: z.string().optional(),
  businessRegNo: z.string().optional(),
  receiptHeader: z.string().optional(),
  receiptFooter: z.string().optional(),
  receiptShowPrices: z.coerce.boolean().optional(),
  receiptPaperSize: z.string().optional(),
  receiptColor: z.string().optional(),
  defaultPrinter: z.string().optional(),
  gstRate: z.coerce.number().min(0).optional(),
  gstRegNo: z.string().optional(),
  taxName: z.string().optional(),
  reservationBufferMin: z.coerce.number().min(0).optional(),
  noShowGraceMin: z.coerce.number().min(0).optional(),
  defaultGuestCount: z.coerce.number().optional(),
  // POS
  posView: z.string().optional(),
  taxCalculationMode: z.string().optional(),
  maxDiscountPercent: z.coerce.number().optional(),
  roundingMode: z.string().optional(),
  requireCustomer: z.coerce.boolean().optional(),
  quickCashAmounts: z.string().optional(),
  salesTargets: z.string().optional(),
  // Taxes
  taxInclusivePricing: z.coerce.boolean().optional(),
  gstRecoverable: z.coerce.boolean().optional(),
  // Documents
  invoicePrefix: z.string().optional(),
  invoiceNextNumber: z.coerce.number().optional(),
  quotePrefix: z.string().optional(),
  quoteNextNumber: z.coerce.number().optional(),
  defaultTerms: z.string().optional(),
  publicNotes: z.string().optional(),
  documentFooter: z.string().optional(),
  documentShowLogo: z.coerce.boolean().optional(),
  documentShowWatermark: z.coerce.boolean().optional(),
  documentShowAmountWords: z.coerce.boolean().optional(),
  documentShowQR: z.coerce.boolean().optional(),
  documentShowTaxBreakdown: z.coerce.boolean().optional(),
  // Restaurant
  defaultPrepMinutes: z.coerce.number().min(0).optional(),
  autoRouteToStation: z.coerce.boolean().optional(),
  // Booking Engine
  openingHour: z.string().optional(),
  closingHour: z.string().optional(),
});

type SettingsForm = z.infer<typeof settingsSchema>;

const BUSINESS_MODES = [
  { value: "retail", label: "Retail Shop", desc: "Product sales, inventory, barcode scanning" },
  { value: "restaurant", label: "Restaurant", desc: "Table management, kitchen display, reservations" },
  { value: "cafe", label: "Cafe", desc: "Counter service, quick orders, tables optional" },
  { value: "spa", label: "Spa & Wellness", desc: "Appointment booking, service packages and retail products" },
  { value: "wholesale", label: "Wholesale", desc: "Bulk pricing, purchase orders, supplier management" },
  { value: "hybrid", label: "Hybrid", desc: "Mix of retail and restaurant features" },
];

const CURRENCIES = [
  { value: "MVR", label: "MVR — Maldivian Rufiyaa" },
  { value: "USD", label: "USD — US Dollar" },
  { value: "INR", label: "INR — Indian Rupee" },
  { value: "EUR", label: "EUR — Euro" },
  { value: "GBP", label: "GBP — British Pound" },
];

const PAYMENT_METHODS = ["cash", "card", "bank_transfer", "credit", "mobile"];
const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
const ALL_MODULES = ["POS", "Inventory", "Kitchen", "Reservations", "Accounting", "Loyalty", "Purchasing", "Customers", "Delivery", "CustomerDisplay", "AssetManagement"];

const ALL_PERMISSIONS = [
  { key: "can_refund", label: "Refund Sales" },
  { key: "can_void", label: "Void Sales" },
  { key: "can_discount", label: "Apply Discounts" },
  { key: "can_edit_price", label: "Edit Prices" },
  { key: "can_view_reports", label: "View Reports" },
  { key: "can_adjust_inventory", label: "Adjust Inventory" },
  { key: "can_verify_payments", label: "Verify Payments" },
  { key: "can_manage_users", label: "Manage Users" },
  { key: "can_manage_settings", label: "Manage Settings" },
  { key: "can_view_accounting", label: "View Accounting" },
];

const ROLE_DEFAULTS: Record<string, string[]> = {
  administrator: ALL_PERMISSIONS.map((p) => p.key),
  owner: ALL_PERMISSIONS.map((p) => p.key),
  manager: ["can_refund", "can_void", "can_discount", "can_view_reports", "can_adjust_inventory", "can_verify_payments", "can_view_accounting"],
  supervisor: ["can_refund", "can_void", "can_discount", "can_view_reports"],
  cashier: ["can_discount"],
  accountant: ["can_view_reports", "can_view_accounting"],
  inventory_staff: ["can_adjust_inventory"],
  waiter: [],
  kitchen_staff: [],
  auditor: ["can_view_reports", "can_view_accounting"],
};

export default function SettingsPage() {
  const {toast} = useToast();
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>("General");

  const [receiptLogo, setReceiptLogo] = useState("");
  const [logoUploading, setLogoUploading] = useState(false);
  const [denoms, setDenoms] = useState<number[]>([1000, 500, 100, 50, 20, 10, 5, 2, 1, 0.50, 0.25]);
  const [denStr, setDenStr] = useState("");
  const [quickCashInput, setQuickCashInput] = useState("");
  const [catalogueTab, setCatalogueTab] = useState<"brands" | "groups">("brands");
  const [unitNew, setUnitNew] = useState("");
  const [unitEditId, setUnitEditId] = useState<string | null>(null);
  const [unitEditName, setUnitEditName] = useState("");
  const [tgNewName, setTgNewName] = useState("");
  const [tgNewRate, setTgNewRate] = useState(0);
  const [tgEditId, setTgEditId] = useState<string | null>(null);
  const [tgEditName, setTgEditName] = useState("");
  const [tgEditRate, setTgEditRate] = useState(0);
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [units, setUnits] = useState<{ id: string; name: string }[]>([]);
  const [taxGroups, setTaxGroups] = useState<{ id: string; name: string; rate: number }[]>([]);
  const [custGroups, setCustGroups] = useState<{ id: string; name: string; description?: string; discountPct: number }[]>([]);
  const [catNewName, setCatNewName] = useState("");
  const [catEditId, setCatEditId] = useState<string | null>(null);
  const [catEditName, setCatEditName] = useState("");
  const [catEditRate, setCatEditRate] = useState(0);
  const [catNewRate, setCatNewRate] = useState(0);

  const [enabledPayments, setEnabledPayments] = useState<string[]>(PAYMENT_METHODS);
  const [enabledMods, setEnabledMods] = useState<string[]>(ALL_MODULES);
  const [displayToken, setDisplayToken] = useState("");
  const [displayEnabled, setDisplayEnabled] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [prAutoCreate, setPrAutoCreate] = useState(true);
  const [prPrefix, setPrPrefix] = useState("PR");
  const [poRequireApproval, setPoRequireApproval] = useState(false);
  const [poApprovalThreshold, setPoApprovalThreshold] = useState(0);
  const [prPackageLabel, setPrPackageLabel] = useState("");
  const [prPackageInstructions, setPrPackageInstructions] = useState("");
  const [assetPrefix, setAssetPrefix] = useState("AST");
  const [assetNextNum, setAssetNextNum] = useState(1);
  const [assetThreshold, setAssetThreshold] = useState(5000);
  const [assetFreq, setAssetFreq] = useState("monthly");
  const [rolePerms, setRolePerms] = useState<Record<string, string[]>>({});
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [smtpFrom, setSmtpFrom] = useState("");
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [mailProvider, setMailProvider] = useState<"mailgun" | "smtp">("smtp");
  const [mailgunDomain, setMailgunDomain] = useState("");
  const [mailgunApiKey, setMailgunApiKey] = useState("");
  const [mailgunFrom, setMailgunFrom] = useState("");
  const [mailgunConfigured, setMailgunConfigured] = useState(false);
  const [testEmailLoading, setTestEmailLoading] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState("");
  const { register, handleSubmit, setValue, watch, reset, formState: { errors, isDirty, isSubmitting } } = useForm<SettingsForm>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      businessMode: "retail", currency: "MVR", defaultTaxRate: 0, timezone: "Indian/Maldives",
      defaultPaymentMethod: "cash", businessName: "", businessAddress: "", businessPhone: "", businessEmail: "", businessRegNo: "", receiptHeader: "", receiptFooter: "Thank you for your business!",
      receiptShowPrices: true, receiptPaperSize: "80mm", receiptColor: "#6366f1",
      defaultPrinter: "", gstRate: 0, gstRegNo: "", taxName: "GST", posView: "grid",
      reservationBufferMin: 30, noShowGraceMin: 30, defaultGuestCount: 2,
      taxCalculationMode: "per_transaction", maxDiscountPercent: 100, roundingMode: "none",
      requireCustomer: false, taxInclusivePricing: false, gstRecoverable: false, defaultPrepMinutes: 15, autoRouteToStation: true,
      openingHour: "11:00", closingHour: "23:00",
      invoicePrefix: "INV-", invoiceNextNumber: 1, quotePrefix: "QTE-", quoteNextNumber: 1, defaultTerms: "", publicNotes: "", documentFooter: "", documentShowLogo: true, documentShowWatermark: true, documentShowAmountWords: true, documentShowQR: true, documentShowTaxBreakdown: true,
    },
  });

  const businessMode = watch("businessMode");
  const pvTaxRate = Number(watch("gstRate")) || Number(watch("defaultTaxRate")) || 0;
  const pvInclusive = !!watch("taxInclusivePricing");
  const pvTaxName = (watch("taxName") || "GST").trim() || "GST";
  const pvTax = pvInclusive ? (10 * pvTaxRate) / (100 + pvTaxRate) : (10 * pvTaxRate) / 100;
  const pvTotal = pvInclusive ? 10 : 10 + pvTax;

  useEffect(() => {
    Promise.all([
      api.get<any>("/settings"),
      api.get<number[]>("/register/denominations"),
      api.get<any[]>("/brands").catch(() => []),
      api.get<any[]>("/units").catch(() => []),
      api.get<any[]>("/tax-groups").catch(() => []),
      api.get<any[]>("/customer-groups").catch(() => []),
      api.get<any>("/customer-display/settings").catch(() => ({ displayToken: "", displayEnabled: false })),
    ]).then(([s, d, b, u, tg, cg, ds]) => {
      // Convert ALL DB nulls to undefined so Zod optional().nullable() is not needed
      const sanitized: Record<string, any> = {};
      for (const key of Object.keys(s)) {
        sanitized[key] = s[key] === null ? undefined : s[key];
      }
      reset(sanitized);
      setReceiptLogo(s.receiptLogo || "");
      setDenoms(d);
      setBrands(b);
      setUnits(u);
      setTaxGroups(tg);
      setCustGroups(cg);
      setDenStr(d.join(", "));
      if (s.enabledPaymentMethods) {
        try { setEnabledPayments(JSON.parse(s.enabledPaymentMethods)); } catch {}
      }
      if (s.enabledModules) {
        try { setEnabledMods(JSON.parse(s.enabledModules)); } catch {}
      }
      setDisplayToken(ds.displayToken || "");
      setDisplayEnabled(ds.displayEnabled || false);
      setAssetPrefix(s.assetPrefix || "AST");
      setAssetNextNum(s.assetNextNumber ?? 1);
      setAssetThreshold(s.lowValueThreshold ?? 5000);
      setAssetFreq(s.defaultDeprFrequency || "monthly");
      setPrAutoCreate(s.autoCreatePR !== false);
      setPrPrefix(s.prPrefix || "PR");
      setPrPackageLabel(s.defaultPackageLabel || "");
      setPoRequireApproval(!!s.poRequireApproval);
      setPoApprovalThreshold(Number(s.poApprovalThreshold) || 0);
      try { setPrPackageInstructions(s.defaultPackageInstructions ? JSON.parse(s.defaultPackageInstructions).join(", ") : ""); } catch { setPrPackageInstructions(s.defaultPackageInstructions || ""); }
      // Load role permissions
      if (s.rolePermissions) {
        try { setRolePerms({ ...ROLE_DEFAULTS, ...JSON.parse(s.rolePermissions) }); } catch { setRolePerms({ ...ROLE_DEFAULTS }); }
      } else {
        setRolePerms({ ...ROLE_DEFAULTS });
      }
      setSmtpHost(s.smtpHost || "");
      setSmtpPort(s.smtpPort ?? 587);
      setSmtpUser(s.smtpUser || "");
      setSmtpPass("");
      setSmtpFrom(s.smtpFrom || "");
      setSmtpConfigured(!!s.smtpConfigured);
      setMailProvider(s.mailProvider === "mailgun" ? "mailgun" : "smtp");
      setMailgunDomain(s.mailgunDomain || "");
      setMailgunApiKey("");
      setMailgunFrom(s.mailgunFrom || "");
      setMailgunConfigured(!!s.mailgunConfigured);
    }).catch(() => {}).finally(() => setLoading(false));
  }, [reset]);

  useEffect(() => {
    if (displayToken) {
      import("qrcode").then((QRCode) => {
        QRCode.default.toDataURL(`${API_BASE}/customer-display.html?token=${displayToken}`, { width: 256, margin: 2 })
          .then(setQrDataUrl).catch(() => {});
      });
    }
  }, [displayToken]);

  const onSubmit = async (data: SettingsForm) => {
    try {
      await api.put("/settings", {
        ...data,
        enabledPaymentMethods: JSON.stringify(enabledPayments),
        enabledModules: JSON.stringify(enabledMods),
        quickCashAmounts: data.quickCashAmounts || JSON.stringify([100, 200, 500, 1000, 2000, 5000]),
      });
      reset(data);
      window.dispatchEvent(new CustomEvent("settings:updated", {
        detail: { businessMode: data.businessMode, enabledModules: enabledMods },
      }));
      toast("Settings saved!", "success");
    } catch (err: any) {
      console.error("Settings save error:", err);
      toast(err?.message || "Failed to save settings", "error");
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_BASE}/settings/logo`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      if (!res.ok) throw new Error("Upload failed");
      const data = await res.json();
      setReceiptLogo(data.logoUrl);
      toast("Logo uploaded!", "success");
    } catch { toast("Failed to upload logo", "error"); }
    finally { setLogoUploading(false); }
  };

  const handleSaveDenoms = async () => {
    try {
      const parsed = denStr.split(",").map(s => parseFloat(s.trim())).filter(n => !isNaN(n) && n > 0);
      if (parsed.length === 0) { toast("Enter at least one valid denomination", "error"); return; }
      await api.put("/settings", { denominations: JSON.stringify(parsed) });
      setDenoms(parsed);
      toast("Denominations saved!", "success");
    } catch (err: any) { toast(err?.message || "Failed to save denominations", "error"); }
  };

  if (loading) return <p className="text-slate-500">Loading settings...</p>;

  const ActiveIcon = TAB_META[activeTab].icon;

  return (
    <div>
      <div className="mb-6">
        <h2 className="page-title">Settings</h2>
        <p className="page-subtitle">Configure your store, selling flow, receipts, taxes and team access.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[250px_minmax(0,1fr)] gap-6 items-start">
        <aside className="hidden lg:block sticky top-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2.5 shadow-sm max-h-[calc(100vh-2rem)] overflow-y-auto">
            <nav className="space-y-4">
              {TAB_GROUPS.map((group) => (
                <div key={group.label}>
                  <p className="px-3 pt-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">{group.label}</p>
                  <div className="space-y-0.5">
                    {group.items.map((tab) => {
                      const item = TAB_META[tab];
                      const Icon = item.icon;
                      const isActive = activeTab === tab;
                      return (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => setActiveTab(tab)}
                          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition text-left ${
                            isActive
                              ? "bg-sales-light text-sales dark:bg-sales/20 dark:text-blue-300"
                              : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700/50"
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
          </div>
        </aside>

        <div className="min-w-0 max-w-3xl">
          <div className="lg:hidden mb-4">
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Settings section</label>
            <Select value={activeTab} onChange={(e) => setActiveTab(e.target.value as Tab)}>
              {TAB_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.items.map((tab) => (
                    <option key={tab} value={tab}>{TAB_META[tab].label}</option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </div>

      <form onSubmit={handleSubmit(onSubmit)}>
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-5 py-4 mb-5 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-sales-light text-sales dark:bg-sales/20 dark:text-blue-300 flex items-center justify-center shrink-0">
              <ActiveIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{TAB_META[activeTab].label}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{TAB_META[activeTab].description}</p>
            </div>
          </div>
          <Button type="submit" loading={isSubmitting} disabled={isSubmitting}>
            {isSubmitting ? "Saving..." : "Save Settings"}
          </Button>
        </div>
        {activeTab === "General" && (
          <div className="space-y-6 max-w-2xl">
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Business Mode</CardTitle>
              <p className="text-sm text-slate-500 mb-4">Choose how your business operates.</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {BUSINESS_MODES.map((mode) => (
                  <button key={mode.value} type="button" onClick={() => setValue("businessMode", mode.value, { shouldDirty: true })}
                    className={`text-left p-3 rounded-xl border-2 transition ${businessMode === mode.value ? "border-sales bg-sales-light" : "border-slate-200 hover:border-slate-300"}`}>
                    <p className="font-semibold text-slate-800">{mode.label}</p>
                    <p className="text-xs text-slate-500 mt-1">{mode.desc}</p>
                  </button>
                ))}
              </div>
              <input type="hidden" {...register("businessMode")} />
              </CardBody>
            </Card>
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Regional</CardTitle>
              <div className="divide-y divide-slate-100">
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-32 shrink-0">Currency</label>
                  <Select {...register("currency")} className="flex-1">
                    {CURRENCIES.map((c) => (<option key={c.value} value={c.value}>{c.label}</option>))}
                  </Select>
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-32 shrink-0">Timezone</label>
                  <Input {...register("timezone")} placeholder="Indian/Maldives" className="flex-1" />
                </div>
              </div>
              </CardBody>
            </Card>
          </div>
        )}

        {activeTab === "POS" && (
          <div className="space-y-6 max-w-2xl">
            <Card>
              <CardBody>
              <CardTitle className="mb-4">POS Settings</CardTitle>
              <div className="divide-y divide-slate-100">
                <div className="flex items-start gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0 pt-2">POS View</label>
                  <div className="flex-1 space-y-2">
                    <Select {...register("posView")}>
                      <option value="grid">Product cards (default)</option>
                      <option value="invoice">Invoice / table view (no product cards)</option>
                    </Select>
                    <p className="text-xs text-slate-400">
                      Product cards shows the visual product grid. Invoice view uses a fast search-and-table bill layout for busy counters.
                      This preference applies to Retail, Cafe and Restaurant POS.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Default Payment</label>
                  <Select {...register("defaultPaymentMethod")} className="flex-1">
                    {PAYMENT_METHODS.map((m) => (<option key={m} value={m}>{m.replace("_", " ")}</option>))}
                  </Select>
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Tax Calculation</label>
                  <Select {...register("taxCalculationMode")} className="flex-1">
                    <option value="per_transaction">Per Transaction</option>
                    <option value="per_item">Per Item</option>
                  </Select>
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Max Discount %</label>
                  <Input type="number" min={0} max={100} {...register("maxDiscountPercent")} className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Rounding Mode</label>
                  <Select {...register("roundingMode")} className="flex-1">
                    <option value="none">None</option>
                    <option value="nearest_005">Nearest 0.05</option>
                    <option value="nearest_01">Nearest 0.10</option>
                    <option value="nearest_05">Nearest 0.50</option>
                  </Select>
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Require Customer</label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" {...register("requireCustomer")} className="w-4 h-4 text-sales rounded" />
                    <span className="text-sm">Force customer selection before checkout</span>
                  </label>
                </div>
                <div className="flex items-start gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0 pt-2">Quick Cash Buttons</label>
                  <div className="flex-1">
                    {(() => {
                      const raw = watch("quickCashAmounts") || "";
                      const list = (() => {
                        try {
                          const arr = JSON.parse(raw);
                          return Array.isArray(arr) ? arr.filter((n: any) => typeof n === "number" && isFinite(n) && n > 0) : [];
                        } catch { return []; }
                      })();
                      const apply = (next: number[]) => setValue("quickCashAmounts", JSON.stringify(next));
                      const addAmount = () => {
                        const v = parseFloat(quickCashInput);
                        if (!isFinite(v) || v <= 0) return;
                        if (list.includes(v)) { setQuickCashInput(""); return; }
                        apply([...list, v].sort((a, b) => a - b));
                        setQuickCashInput("");
                      };
                      return (
                        <div className="space-y-2">
                          <div className="flex flex-wrap gap-2">
                            {list.map((amt: number) => (
                              <span key={amt} className="inline-flex items-center gap-1.5 rounded-full bg-sales-light text-sales text-sm px-3 py-1">
                                {formatCurrency(amt)}
                                <button type="button" onClick={() => apply(list.filter((x: number) => x !== amt))} className="text-sales/70 hover:text-sales">✕</button>
                              </span>
                            ))}
                            {list.length === 0 && <span className="text-xs text-slate-400">No quick cash buttons set.</span>}
                          </div>
                          <div className="flex gap-2">
                            <Input type="number" value={quickCashInput} onChange={(e) => setQuickCashInput(e.target.value)} placeholder="e.g. 200" className="w-32" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addAmount(); } }} />
                            <Button type="button" variant="secondary" size="sm" onClick={addAmount}>Add</Button>
                          </div>
                          <p className="text-xs text-slate-400">Amounts shown as quick-tap buttons during cash checkout.</p>
                        </div>
                      );
                    })()}
                  </div>
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Default Printer</label>
                  <Input {...register("defaultPrinter")} placeholder="e.g. EPSON-TM88" className="flex-1" />
                </div>
                <div className="flex items-start gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0 pt-2">Sales Targets</label>
                  <div className="flex-1 space-y-2">
                    <Input {...register("salesTargets")} placeholder='{"daily":5000,"monthly":150000}'
                      className="font-mono" />
                    <p className="text-xs text-slate-400">JSON with daily and/or monthly targets in MVR</p>
                  </div>
                </div>
              </div>
              </CardBody>
            </Card>
          </div>
        )}

        {activeTab === "Restaurant" && (
          <div className="space-y-6 max-w-2xl">
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Restaurant Settings</CardTitle>
              <div className="divide-y divide-slate-100">
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Buffer Time (min)</label>
                  <Input type="number" {...register("reservationBufferMin")} className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">No-Show Grace (min)</label>
                  <Input type="number" {...register("noShowGraceMin")} className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Default Guests</label>
                  <Input type="number" {...register("defaultGuestCount")} className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Opening Hour</label>
                  <Input type="time" {...register("openingHour")} className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Closing Hour</label>
                  <Input type="time" {...register("closingHour")} className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Default Prep Time</label>
                  <Input type="number" {...register("defaultPrepMinutes")} className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Auto-Route Orders</label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" {...register("autoRouteToStation")} className="w-4 h-4 text-sales rounded" />
                    <span className="text-sm">Auto-route orders to kitchen stations</span>
                  </label>
                </div>
              </div>
              </CardBody>
            </Card>
          </div>
        )}

        {activeTab === "Payments" && (
          <div className="space-y-6 max-w-2xl">
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Payment Methods</CardTitle>
              <p className="text-sm text-slate-500">Enable or disable payment methods in POS.</p>
              <div className="mt-4 space-y-2">
                {PAYMENT_METHODS.map((m) => (
                  <label key={m} className="flex items-center gap-3 py-2 cursor-pointer">
                    <input type="checkbox" checked={enabledPayments.includes(m)}
                      onChange={(e) => {
                        setEnabledPayments(e.target.checked ? [...enabledPayments, m] : enabledPayments.filter((p) => p !== m));
                      }}
                      className="w-4 h-4 text-sales rounded" />
                    <span className="text-sm capitalize">{m.replace("_", " ")}</span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-slate-400 mt-3">{enabledPayments.length} of {PAYMENT_METHODS.length} methods enabled</p>
              </CardBody>
            </Card>
          </div>
        )}

        {activeTab === "Register" && (
          <div className="space-y-6 max-w-2xl">
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Denominations</CardTitle>
              <p className="text-sm text-slate-500 mb-4">Configure the bill/coin denominations used when opening and closing the register.</p>
              <div>
                <label className="text-sm text-slate-500">Denomination Values</label>
                <div className="flex gap-2 mt-1">
                  <Input value={denStr} onChange={(e) => setDenStr(e.target.value)}
                    placeholder="e.g. 1000, 500, 100, 50, 20, 10, 5, 2, 1, 0.50, 0.25"
                    className="flex-1 font-mono" />
                  <Button onClick={handleSaveDenoms} className="whitespace-nowrap">Save</Button>
                </div>
                <p className="text-xs text-slate-400 mt-2">Current: {denoms.map(d => `MVR ${d.toFixed(d % 1 === 0 ? 0 : 2)}`).join(", ") || "Default set"}</p>
              </div>
              </CardBody>
            </Card>
          </div>
        )}

        {activeTab === "Receipts" && (
          <div className="space-y-6 max-w-2xl">
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Branding</CardTitle>
              <div className="divide-y divide-slate-100">
                <div className="flex items-start gap-4 py-3">
                  <label className="text-sm text-slate-500 w-32 shrink-0 pt-2">Business Name</label>
                  <Input {...register("businessName")} placeholder="e.g. My Restaurant" className="flex-1" />
                </div>
                <div className="flex items-start gap-4 py-3">
                  <label className="text-sm text-slate-500 w-32 shrink-0 pt-2">Logo</label>
                  <div className="flex-1 space-y-3">
                    {receiptLogo && (
                      <img src={`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}${receiptLogo}`} alt="Logo" className="max-h-16 rounded-lg border" />
                    )}
                    <div className="flex items-center gap-3">
                      <input type="file" accept="image/*" onChange={handleLogoUpload} className="text-sm file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-sales-light file:text-sales hover:file:bg-sales-light" />
                      {logoUploading && <span className="text-sm text-slate-400">Uploading...</span>}
                    </div>
                  </div>
                </div>
              </div>
              </CardBody>
            </Card>
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Receipt Header</CardTitle>
              <div className="divide-y divide-slate-100">
                <div className="flex items-start gap-4 py-3">
                  <label className="text-sm text-slate-500 w-32 shrink-0 pt-2">Header Text</label>
                  <Input {...register("receiptHeader")} placeholder="e.g. Thank you for your visit!" className="flex-1" />
                </div>
                <div className="flex items-start gap-4 py-3">
                  <label className="text-sm text-slate-500 w-32 shrink-0 pt-2">Footer</label>
                  <Textarea {...register("receiptFooter")} rows={2} className="flex-1" />
                </div>
              </div>
              </CardBody>
            </Card>
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Receipt Layout</CardTitle>
              <div className="divide-y divide-slate-100">
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-40 shrink-0">Paper Size</label>
                  <Select {...register("receiptPaperSize")} className="flex-1">
                    <option value="80mm">80mm (Standard)</option>
                    <option value="58mm">58mm (Compact)</option>
                    <option value="A4">A4 (Full Page)</option>
                  </Select>
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-40 shrink-0">Accent Color</label>
                  <div className="flex items-center gap-2">
                    <input type="color" {...register("receiptColor")} className="w-10 h-10 rounded-lg border border-slate-200 cursor-pointer" />
                    <Input {...register("receiptColor")} className="w-28 font-mono" />
                  </div>
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-40 shrink-0">Show Prices</label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" {...register("receiptShowPrices")} className="w-4 h-4 text-sales rounded" />
                    <span className="text-sm">Display item prices on receipt</span>
                  </label>
                </div>
              </div>
              </CardBody>
            </Card>
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Data Export</CardTitle>
              <p className="text-sm text-slate-500 mb-4">Download a complete JSON backup of all your business data.</p>
              <Button onClick={async () => {
                try {
                  const data = await api.get<any>("/settings/export");
                  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a"); a.href = url; a.download = `bolipos-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
                  URL.revokeObjectURL(url);
                  toast("Export downloaded!", "success");
                } catch { toast("Export failed", "error"); }
              }}><Package className="w-4 h-4 inline-block" /> Download Data Export</Button>
              </CardBody>
            </Card>
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Preview</CardTitle>
              <div className="bg-slate-50 rounded-xl p-5 font-mono text-sm max-w-sm mx-auto">
                <div className="text-center border-b border-dashed border-slate-300 pb-3 mb-3">
                  {receiptLogo && <img src={`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}${receiptLogo}`} alt="" className="mx-auto max-h-10 mb-2" />}
                  {watch("businessName") && <p className="font-bold text-base">{watch("businessName")}</p>}
                  {watch("receiptHeader") && <p className="font-bold" style={{ color: watch("receiptColor") || "#6366f1" }}>{watch("receiptHeader")}</p>}
                  {String(watch("gstRegNo") || "").trim() && <p className="text-xs font-semibold text-slate-500">{pvTaxName} Reg No: {watch("gstRegNo")}</p>}
                  <p className="text-xs text-slate-400">01 Jan 2025, 12:00 PM</p>
                </div>
                <div className="flex justify-between"><span>1x Sample Item</span><span>MVR 10.00</span></div>
                <div className="border-t border-dashed border-slate-300 pt-3 mt-3 space-y-1">
                  <div className="flex justify-between text-xs"><span>Subtotal</span><span>MVR 10.00</span></div>
                  {pvTax > 0 && <div className="flex justify-between text-xs"><span>{pvTaxName}{pvInclusive ? " (included)" : ""}</span><span>MVR {pvTax.toFixed(2)}</span></div>}
                  <div className="flex justify-between font-bold">Total<span style={{ color: watch("receiptColor") || "#6366f1" }}>MVR {pvTotal.toFixed(2)}</span></div>
                </div>
                <div className="text-center text-xs text-slate-400 pt-3 border-t border-dashed border-slate-300 mt-3">
                  {watch("receiptFooter") || "Thank you!"}
                </div>
              </div>
              </CardBody>
            </Card>
          </div>
        )}

        {activeTab === "Taxes" && (
          <div className="space-y-6 max-w-2xl">
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Tax Configuration</CardTitle>
              <div className="divide-y divide-slate-100">
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-40 shrink-0">Tax Name</label>
                  <Input {...register("taxName")} placeholder="GST" className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-40 shrink-0">Rate (%)</label>
                  <Input type="number" step="0.01" {...register("gstRate")} className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-40 shrink-0">Registration No.</label>
                  <Input {...register("gstRegNo")} placeholder="e.g. AAAAA0000A" className="flex-1" />
                </div>
                <div className="flex items-start gap-4 py-3">
                  <label className="text-sm text-slate-500 w-40 shrink-0 pt-0.5">Inclusive Pricing</label>
                  <div>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" {...register("taxInclusivePricing")} className="w-4 h-4 text-sales rounded" />
                      <span className="text-sm">Item prices already include tax</span>
                    </label>
                    <p className="text-xs text-slate-400 mt-1">
                      {watch("taxInclusivePricing")
                        ? "Tax is extracted from the item price (e.g. price 108 at 8% = 100 + 8 tax). The total stays the same."
                        : "Tax is added on top of the item price (e.g. price 100 at 8% = 100 + 8 tax = 108 total)."}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-4 py-3 border-t border-slate-100 dark:border-slate-700">
                  <label className="text-sm text-slate-500 w-40 shrink-0 pt-0.5">Input GST Recoverable</label>
                  <div>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" {...register("gstRecoverable")} className="w-4 h-4 text-sales rounded" />
                      <span className="text-sm">GST paid on purchases is recoverable</span>
                    </label>
                    <p className="text-xs text-slate-400 mt-1">
                      {watch("gstRecoverable")
                        ? "Recoverable GST is tracked separately and excluded from landed inventory cost."
                        : "Non-recoverable GST is included in landed inventory cost (default for most small shops)."}
                    </p>
                  </div>
                </div>
                {Number(watch("gstRate")) > 0 && !String(watch("gstRegNo") || "").trim() && (
                  <div className="py-3">
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      Tax is set to {watch("gstRate")}% but no registration number is configured — add it above so it appears on receipts, invoices and quotations.
                    </p>
                  </div>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-4">
                Applies to POS sales and to invoices/quotations. The registration number is printed on receipts, invoices and quotations whenever it is set.
              </p>
              </CardBody>
            </Card>
          </div>
        )}

        {activeTab === "Tax Groups" && (
          <div className="space-y-6 max-w-2xl">
            <Card>
              <CardBody>
                <CardTitle className="mb-2">Tax Groups</CardTitle>
                <p className="text-sm text-slate-500 mb-4">
                  Configure tax rates products can select individually — for example a standard GST rate alongside a different tourism-sector rate.
                  Products with no tax group use the store default rate from the <strong>Taxes</strong> tab.
                </p>
                <div className="flex flex-wrap items-center gap-3 mb-4">
                  <Input placeholder="Tax group name (e.g. Tourism GST 17%)" value={tgNewName} onChange={(e) => setTgNewName(e.target.value)} className="flex-1 min-w-[180px]" />
                  <Input type="number" step="0.01" min={0} placeholder="Rate %" value={tgNewRate || ""} onChange={(e) => setTgNewRate(Number(e.target.value))} className="w-28" />
                  <Button size="sm" disabled={!tgNewName.trim()} onClick={async () => {
                    if (!tgNewName.trim()) return;
                    try {
                      await api.post("/tax-groups", { name: tgNewName.trim(), rate: Number(tgNewRate) || 0 });
                      setTaxGroups(await api.get<any[]>("/tax-groups"));
                      setTgNewName(""); setTgNewRate(0);
                      toast("Tax group added!", "success");
                    } catch (err: any) { toast(err?.message || "Failed to add tax group", "error"); }
                  }}>Add Tax Group</Button>
                </div>
                <div className="space-y-1">
                  {taxGroups.map((g) => (
                    <div key={g.id} className="flex items-center justify-between bg-slate-50 dark:bg-slate-700/40 rounded-xl px-4 py-2.5">
                      {tgEditId === g.id ? (
                        <div className="flex items-center gap-2 flex-1 flex-wrap">
                          <Input className="!py-1 flex-1 min-w-[160px]" value={tgEditName} onChange={(e) => setTgEditName(e.target.value)} />
                          <Input className="!w-24 !py-1" type="number" step="0.01" placeholder="Rate %" value={tgEditRate} onChange={(e) => setTgEditRate(Number(e.target.value))} />
                          <Button size="xs" onClick={async () => {
                            try {
                              await api.put(`/tax-groups/${g.id}`, { name: tgEditName.trim(), rate: Number(tgEditRate) || 0 });
                              setTaxGroups(await api.get<any[]>("/tax-groups"));
                              setTgEditId(null); toast("Tax group updated!", "success");
                            } catch (err: any) { toast(err?.message || "Failed to update tax group", "error"); }
                          }}>Save</Button>
                          <Button size="xs" variant="secondary" onClick={() => setTgEditId(null)}>Cancel</Button>
                        </div>
                      ) : (
                        <>
                          <span className="text-sm font-medium">{g.name} <span className="text-slate-400 font-normal">({g.rate}%)</span></span>
                          <div className="flex items-center gap-1">
                            <Button variant="ghost" size="xs" className="text-sales hover:text-sales" onClick={() => { setTgEditId(g.id); setTgEditName(g.name); setTgEditRate(g.rate); }}>Edit</Button>
                            <Button variant="ghost" size="xs" className="text-red-500 hover:text-red-700" onClick={async () => {
                              if (!confirm(`Delete tax group "${g.name}"?`)) return;
                              try {
                                await api.delete(`/tax-groups/${g.id}`);
                                setTaxGroups(await api.get<any[]>("/tax-groups"));
                                toast("Tax group deleted", "success");
                              } catch (err: any) { toast(err?.message || "Failed to delete tax group", "error"); }
                            }}>Delete</Button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                  {taxGroups.length === 0 && <p className="text-sm text-slate-400 text-center py-6">No tax groups yet. Add one above.</p>}
                </div>
              </CardBody>
            </Card>
          </div>
        )}

        {activeTab === "Units" && (
          <div className="space-y-6 max-w-2xl">
            <Card>
              <CardBody>
                <CardTitle className="mb-2">Units</CardTitle>
                <p className="text-sm text-slate-500 mb-4">
                  Units available in the product form (pieces, kg, box, litre…). Products can pick one of these units for stock and selling.
                </p>
                <div className="flex items-center gap-3 mb-4">
                  <Input placeholder="New unit (e.g. pcs, kg, box, bottle)" value={unitNew} onChange={(e) => setUnitNew(e.target.value)} className="flex-1" />
                  <Button size="sm" disabled={!unitNew.trim()} onClick={async () => {
                    if (!unitNew.trim()) return;
                    try {
                      await api.post("/units", { name: unitNew.trim() });
                      setUnits(await api.get<any[]>("/units"));
                      setUnitNew("");
                      toast("Unit added!", "success");
                    } catch (err: any) { toast(err?.message || "Failed to add unit", "error"); }
                  }}>Add Unit</Button>
                </div>
                <div className="space-y-1">
                  {units.map((u) => (
                    <div key={u.id} className="flex items-center justify-between bg-slate-50 dark:bg-slate-700/40 rounded-xl px-4 py-2.5">
                      {unitEditId === u.id ? (
                        <div className="flex items-center gap-2 flex-1">
                          <Input className="!py-1 flex-1" value={unitEditName} onChange={(e) => setUnitEditName(e.target.value)} />
                          <Button size="xs" onClick={async () => {
                            if (!unitEditName.trim()) return;
                            try {
                              await api.put(`/units/${u.id}`, { name: unitEditName.trim() });
                              setUnits(await api.get<any[]>("/units"));
                              setUnitEditId(null); toast("Unit updated!", "success");
                            } catch (err: any) { toast(err?.message || "Failed to update unit", "error"); }
                          }}>Save</Button>
                          <Button size="xs" variant="secondary" onClick={() => setUnitEditId(null)}>Cancel</Button>
                        </div>
                      ) : (
                        <>
                          <span className="text-sm font-medium">{u.name}</span>
                          <div className="flex items-center gap-1">
                            <Button variant="ghost" size="xs" className="text-sales hover:text-sales" onClick={() => { setUnitEditId(u.id); setUnitEditName(u.name); }}>Edit</Button>
                            <Button variant="ghost" size="xs" className="text-red-500 hover:text-red-700" onClick={async () => {
                              if (!confirm(`Delete unit "${u.name}"?`)) return;
                              try {
                                await api.delete(`/units/${u.id}`);
                                setUnits(await api.get<any[]>("/units"));
                                toast("Unit deleted", "success");
                              } catch (err: any) { toast(err?.message || "Failed to delete unit", "error"); }
                            }}>Delete</Button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                  {units.length === 0 && <p className="text-sm text-slate-400 text-center py-6">No units yet. Add one above.</p>}
                </div>
              </CardBody>
            </Card>
          </div>
        )}

        {activeTab === "Devices" && (
          <div className="space-y-6 max-w-2xl">
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Devices</CardTitle>
              <p className="text-sm text-slate-500">Connected printers, scanners, and cash drawers will appear here.</p>
              <div className="mt-4 p-8 text-center text-slate-400 bg-slate-50 rounded-xl">
                No devices configured. Connect a printer or scanner to get started.
              </div>
              </CardBody>
            </Card>
          </div>
        )}

        {activeTab === "Modules" && (
          <div className="space-y-6 max-w-2xl">
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Modules</CardTitle>
              <p className="text-sm text-slate-500">Enable or disable business modules. Disabled modules will be hidden from the sidebar.</p>
              <div className="mt-4 space-y-2">
                {ALL_MODULES.map((mod) => (
                  <label key={mod} className="flex items-center gap-3 py-2 cursor-pointer">
                    <input type="checkbox" checked={enabledMods.includes(mod)}
                      onChange={(e) => {
                        setEnabledMods(e.target.checked ? [...enabledMods, mod] : enabledMods.filter((m) => m !== mod));
                      }}
                      className="w-4 h-4 text-sales rounded" />
                    <span className="text-sm">{mod}</span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-slate-400 mt-3">{enabledMods.length} of {ALL_MODULES.length} modules enabled</p>
              </CardBody>
            </Card>

            {/* Customer Display */}
            <Card>
              <CardBody>
              <CardTitle className="mb-4"><Monitor className="w-4 h-4 inline-block" /> Customer Display</CardTitle>
              <p className="text-sm text-slate-500 mb-4">Show cart contents on a customer-facing screen over Wi-Fi.</p>
              <label className="flex items-center gap-3 py-2 cursor-pointer">
                <input type="checkbox" checked={displayEnabled}
                  onChange={async (e) => {
                    const enabled = e.target.checked;
                    setDisplayEnabled(enabled);
                    try {
                      if (enabled && !displayToken) {
                        const res = await api.post<{ token: string }>("/customer-display/token", {});
                        setDisplayToken(res.token);
                      } else {
                        await api.put("/settings", { displayEnabled: enabled });
                      }
                    } catch { toast("Failed to update display setting", "error"); }
                  }}
                  className="w-4 h-4 text-sales rounded" />
                <span className="text-sm font-medium">Enable Customer Display</span>
              </label>
              {displayEnabled && displayToken && (
                <div className="mt-4 p-4 bg-slate-50 rounded-xl space-y-3">
                  <p className="text-xs text-slate-500 break-all">
                    <span className="font-medium">URL:</span> {API_BASE}/customer-display.html?token={displayToken}
                  </p>
                  {qrDataUrl && (
                    <div className="flex justify-center">
                      <img src={qrDataUrl} alt="QR Code" className="w-32 h-32" />
                    </div>
                  )}
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => { navigator.clipboard.writeText(`${API_BASE}/customer-display.html?token=${displayToken}`); toast("URL copied!", "success"); }}>Copy URL</Button>
                    <Button variant="outline" size="sm" onClick={async () => {
                      try { const res = await api.post<{ token: string }>("/customer-display/token", {}); setDisplayToken(res.token); toast("Token regenerated!", "success"); } catch { toast("Failed", "error"); }
                    }}>Regenerate Token</Button>
                  </div>
                </div>
              )}
              </CardBody>
            </Card>

            {/* Purchase Request Settings */}
            <Card className="mt-6">
              <CardBody>
              <CardTitle className="mb-4"><NotebookPen className="w-4 h-4 inline-block" /> Purchase Requests</CardTitle>
              <p className="text-sm text-slate-500 mb-4">Auto-generate purchase requests when stock drops to reorder level.</p>
              <div className="divide-y divide-slate-100">
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Auto-Generate PR</label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={prAutoCreate} onChange={(e) => setPrAutoCreate(e.target.checked)}
                      className="w-4 h-4 text-sales rounded" />
                    <span className="text-sm">Auto-create when stock crosses reorder level</span>
                  </label>
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">PR Number Prefix</label>
                  <Input value={prPrefix} onChange={(e) => setPrPrefix(e.target.value)}
                    className="flex-1 max-w-[200px]" />
                </div>
                <div className="flex items-start gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0 pt-2">Default Package Label</label>
                  <div className="flex-1">
                    <Input value={prPackageLabel} onChange={(e) => setPrPackageLabel(e.target.value)} />
                    <p className="text-xs text-slate-400 mt-1">Constant text printed on every PR</p>
                  </div>
                </div>
                <div className="flex items-start gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0 pt-2">Package Instructions</label>
                  <div className="flex-1">
                    <Input value={prPackageInstructions} onChange={(e) => setPrPackageInstructions(e.target.value)} placeholder="e.g. FRAGILE, KEEP DRY, THIS SIDE UP" />
                    <p className="text-xs text-slate-400 mt-1">Comma-separated tags printed on PR</p>
                  </div>
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Require PO Approval</label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={poRequireApproval} onChange={(e) => setPoRequireApproval(e.target.checked)}
                      className="w-4 h-4 text-sales rounded" />
                    <span className="text-sm">POs must be approved before sending</span>
                  </label>
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Auto-Approval Limit</label>
                  <Input type="number" min={0} step="any" value={poApprovalThreshold}
                    onChange={(e) => setPoApprovalThreshold(Number(e.target.value))}
                    className="flex-1 max-w-[200px]" />
                </div>
              </div>
              <Button onClick={async () => {
                try {
                  await api.put("/settings", { autoCreatePR: prAutoCreate, prPrefix, defaultPackageLabel: prPackageLabel, defaultPackageInstructions: JSON.stringify(prPackageInstructions.split(",").map((s: string) => s.trim()).filter(Boolean)), poRequireApproval, poApprovalThreshold });
                  toast("PR settings saved!", "success");
                } catch { toast("Failed to save", "error"); }
              }} className="mt-4">Save PR Settings</Button>
              </CardBody>
            </Card>
          </div>
        )}

        {activeTab === "Documents" && (
          <div className="space-y-6 max-w-2xl">
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Invoice Settings</CardTitle>
              <div className="divide-y divide-slate-100">
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-40 shrink-0">Number Prefix</label>
                  <Input {...register("invoicePrefix")} placeholder="INV-" className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-40 shrink-0">Next Number</label>
                  <Input type="number" {...register("invoiceNextNumber")} className="flex-1" />
                </div>
              </div>
              </CardBody>
            </Card>
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Quote Settings</CardTitle>
              <div className="divide-y divide-slate-100">
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-40 shrink-0">Number Prefix</label>
                  <Input {...register("quotePrefix")} placeholder="QTE-" className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-40 shrink-0">Next Number</label>
                  <Input type="number" {...register("quoteNextNumber")} className="flex-1" />
                </div>
              </div>
              </CardBody>
            </Card>
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Document Content</CardTitle>
              <div className="divide-y divide-slate-100">
                <div className="flex items-start gap-4 py-3">
                  <label className="text-sm text-slate-500 w-32 shrink-0 pt-2">Default Terms</label>
                  <Textarea {...register("defaultTerms")} rows={3} placeholder="e.g. Payment due within 30 days..." className="flex-1" />
                </div>
                <div className="flex items-start gap-4 py-3">
                  <label className="text-sm text-slate-500 w-32 shrink-0 pt-2">Public Notes</label>
                  <Textarea {...register("publicNotes")} rows={3} placeholder="Bank account details for payment..." className="flex-1" />
                </div>
                <div className="flex items-start gap-4 py-3">
                  <label className="text-sm text-slate-500 w-32 shrink-0 pt-2">Footer Text</label>
                  <Input {...register("documentFooter")} placeholder="e.g. This is a computer generated document." className="flex-1" />
                </div>
              </div>
              </CardBody>
            </Card>
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Document Display Options</CardTitle>
              <div className="space-y-3">
                {[
                  { key: "documentShowLogo", label: "Show Logo" },
                  { key: "documentShowWatermark", label: "Show DRAFT Watermark" },
                  { key: "documentShowAmountWords", label: "Show Amount in Words" },
                  { key: "documentShowQR", label: "Show QR Code" },
                  { key: "documentShowTaxBreakdown", label: "Show Taxable Item Markers" },
                ].map(({ key, label }) => (
                  <label key={key} className="flex items-center gap-3 py-1.5 cursor-pointer">
                    <input type="checkbox" {...register(key as any)} className="w-4 h-4 accent-sales rounded" />
                    <span className="text-sm">{label}</span>
                  </label>
                ))}
              </div>
              </CardBody>
            </Card>
          </div>
        )}

        {activeTab === "Business" && (
          <div className="space-y-6 max-w-2xl">
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Business Details</CardTitle>
              <p className="text-sm text-slate-500 mb-4">These details will appear on invoices, quotations, and receipts.</p>
              <div className="divide-y divide-slate-100">
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-32 shrink-0">Name</label>
                  <Input {...register("businessName")} placeholder="e.g. My Restaurant" className="flex-1" />
                </div>
                <div className="flex items-start gap-4 py-3">
                  <label className="text-sm text-slate-500 w-32 shrink-0 pt-2">Address</label>
                  <Textarea {...register("businessAddress")} rows={2} placeholder="Street, City, Atoll" className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-32 shrink-0">Phone</label>
                  <Input {...register("businessPhone")} placeholder="e.g. +960 123 4567" className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-32 shrink-0">Email</label>
                  <Input {...register("businessEmail")} placeholder="e.g. info@example.com" className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-32 shrink-0">GST TIN</label>
                  <Input {...register("gstRegNo")} placeholder="e.g. AAAAA0000A" className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-32 shrink-0">Reg. Number</label>
                  <Input {...register("businessRegNo")} placeholder="e.g. C-123/2024" className="flex-1" />
                </div>
              </div>
              </CardBody>
            </Card>
          </div>
        )}

        {activeTab === "Catalogue" && (
          <div className="space-y-6 max-w-2xl">
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-1 bg-slate-50 dark:bg-slate-800/60 gap-1 mb-4">
              {(["brands", "groups"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setCatalogueTab(t)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                    catalogueTab === t
                      ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm"
                      : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  {t === "brands" ? "Brands" : "Customer Groups"}
                </button>
              ))}
            </div>

            <Card>
              <CardBody>
              <div className="flex items-center gap-3 mb-4">
                <Input placeholder={`New ${catalogueTab === "brands" ? "brand" : "customer group"} name...`}
                  value={catNewName} onChange={(e) => setCatNewName(e.target.value)}
                  className="flex-1" />
                {catalogueTab === "groups" && (
                  <Input type="number" placeholder="Discount %" value={catNewRate || ""} onChange={(e) => setCatNewRate(Number(e.target.value))}
                    className="w-28" />
                )}
                <Button size="sm" onClick={async () => {
                  if (!catNewName.trim()) return;
                  try {
                    const ep = catalogueTab === "brands" ? "/brands" : "/customer-groups";
                    const body: any = { name: catNewName.trim() };
                    if (catalogueTab === "groups") body.discountPct = catNewRate;
                    await api.post(ep, body);
                    const refresh = await api.get<any[]>(ep);
                    if (catalogueTab === "brands") setBrands(refresh);
                    else setCustGroups(refresh);
                    setCatNewName(""); setCatNewRate(0);
                    toast("Added!", "success");
                  } catch (err: any) { toast(err?.message || "Failed to add", "error"); }
                }} disabled={!catNewName.trim()}>Add</Button>
              </div>

              <div className="space-y-1">
                {(catalogueTab === "brands" ? brands : custGroups).map((item: any) => (
                  <div key={item.id} className="flex items-center justify-between bg-slate-50 dark:bg-slate-700/40 rounded-xl px-4 py-2.5">
                    {catEditId === item.id ? (
                      <div className="flex items-center gap-2 flex-1">
                        <Input className="!py-1" value={catEditName} onChange={(e) => setCatEditName(e.target.value)} />
                        {catalogueTab === "groups" && <Input className="!w-24 !py-1" type="number" placeholder="Discount %" value={catEditRate} onChange={(e) => setCatEditRate(Number(e.target.value))} />}
                        <Button size="xs" onClick={async () => {
                          try {
                            const ep = catalogueTab === "brands" ? "/brands" : "/customer-groups";
                            const body: any = { name: catEditName.trim() };
                            if (catalogueTab === "groups") body.discountPct = catEditRate;
                            await api.put(`${ep}/${item.id}`, body);
                            const refresh = await api.get<any[]>(ep);
                            if (catalogueTab === "brands") setBrands(refresh);
                            else setCustGroups(refresh);
                            setCatEditId(null);
                            toast("Updated!", "success");
                          } catch (err: any) { toast(err?.message || "Failed to update", "error"); }
                        }}>Save</Button>
                        <Button size="xs" variant="secondary" onClick={() => setCatEditId(null)}>Cancel</Button>
                      </div>
                    ) : (
                      <>
                        <span className="text-sm font-medium">{item.name}{catalogueTab === "groups" ? ` (${item.discountPct}% off)` : ""}</span>
                        <div className="flex items-center gap-1">
                          <Button variant="ghost" size="xs" className="text-sales hover:text-sales" onClick={() => { setCatEditId(item.id); setCatEditName(item.name); setCatEditRate(item.discountPct || 0); }}>Edit</Button>
                          <Button variant="ghost" size="xs" className="text-red-500 hover:text-red-700" onClick={async () => {
                            try {
                              const ep = catalogueTab === "brands" ? "/brands" : "/customer-groups";
                              await api.delete(`${ep}/${item.id}`);
                              const refresh = await api.get<any[]>(ep);
                              if (catalogueTab === "brands") setBrands(refresh);
                              else setCustGroups(refresh);
                              toast("Deleted", "success");
                            } catch (err: any) { toast(err?.message || "Failed to delete", "error"); }
                          }}>Delete</Button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
                {(catalogueTab === "brands" ? brands : custGroups).length === 0 && (
                  <p className="text-sm text-slate-400 text-center py-6">No items yet.</p>
                )}
              </div>
              </CardBody>
            </Card>
          </div>
        )}

        {activeTab === "Roles" && (
          <div className="space-y-6 max-w-3xl">
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Role Permissions</CardTitle>
              <p className="text-sm text-slate-500 mb-4">Configure which permissions each role has by default. Individual user overrides take precedence.</p>
              {Object.keys(rolePerms).length > 0 && (
                <div className="space-y-6">
                  {Object.entries(rolePerms).map(([role, perms]) => (
                    <div key={role} className="border border-slate-200 rounded-xl p-4">
                      <div className="flex items-center justify-between mb-3">
                        <h4 className="font-semibold text-sm capitalize">{role.replace(/_/g, " ")}</h4>
                        <Button variant="ghost" size="xs" className="text-sales hover:text-sales font-medium" onClick={() => {
                          const defaults = ROLE_DEFAULTS[role] || [];
                          setRolePerms((prev) => ({ ...prev, [role]: [...defaults] }));
                        }}>Reset to Defaults</Button>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                        {ALL_PERMISSIONS.map((p) => {
                          const enabled = perms.includes(p.key);
                          return (
                            <div key={p.key} className={`flex items-center justify-between gap-4 px-4 py-3 rounded-xl transition text-sm ${enabled ? "bg-sales-light text-sales border border-sales/20" : "bg-slate-50 text-slate-700 border border-slate-200"}`}>
                              <span className="flex-1 min-w-0 truncate">{p.label}</span>
                              <Toggle enabled={enabled} label={p.label} onChange={() => {
                                setRolePerms((prev) => ({
                                  ...prev,
                                  [role]: enabled ? prev[role].filter((k: string) => k !== p.key) : [...prev[role], p.key],
                                }));
                              }} />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex gap-2 mt-6">
                <Button onClick={async () => {
                  try { await api.put("/settings", { rolePermissions: JSON.stringify(rolePerms) }); toast("Role permissions saved!", "success"); } catch { toast("Failed to save", "error"); }
                }}>Save Role Permissions</Button>
              </div>
              </CardBody>
            </Card>
          </div>
        )}

        {activeTab === "Email" && (
          <div className="space-y-6 max-w-2xl">
            <Card>
              <CardBody>
              <CardTitle className="mb-4">SMTP Configuration</CardTitle>
              <p className="text-sm text-slate-500 mb-4">Configure your store's email server to send invoices, quotations, and other documents to customers and vendors. If not configured, the system mailer will be used.</p>
              <div className="divide-y divide-slate-100">
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-36 shrink-0">SMTP Host</label>
                  <Input value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} placeholder="smtp.gmail.com"
                    className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-36 shrink-0">SMTP Port</label>
                  <Input type="number" value={smtpPort} onChange={(e) => setSmtpPort(Number(e.target.value))}
                    className="w-24" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-36 shrink-0">Username</label>
                  <Input value={smtpUser} onChange={(e) => setSmtpUser(e.target.value)} placeholder="billing@mycafe.com"
                    className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-36 shrink-0">Password</label>
                  <Input type="password" value={smtpPass} onChange={(e) => setSmtpPass(e.target.value)} placeholder={smtpConfigured ? "•••••• (saved — leave blank to keep)" : ""}
                    className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-36 shrink-0">From Address</label>
                  <Input value={smtpFrom} onChange={(e) => setSmtpFrom(e.target.value)} placeholder="billing@mycafe.com"
                    className="flex-1" />
                </div>
              </div>
              <div className="flex flex-wrap gap-3 mt-6">
                <Button onClick={async () => {
                  const payload: any = { smtpHost, smtpPort, smtpUser, smtpFrom };
                  if (smtpPass.trim() !== "") payload.smtpPass = smtpPass;
                  try { await api.put("/settings", payload); setSmtpPass(""); toast("SMTP settings saved!", "success"); } catch { toast("Failed to save", "error"); }
                }}>Save SMTP Settings</Button>
                {smtpConfigured && (
                  <Button variant="outline" onClick={async () => {
                    try { await api.put("/settings", { clearSmtpCredentials: true }); setSmtpConfigured(false); toast("SMTP password removed", "success"); } catch { toast("Failed to clear", "error"); }
                  }}>Clear saved password</Button>
                )}
                <Button variant="outline" onClick={async () => {
                  setTestEmailLoading(true); setTestEmailResult("");
                  try {
                    const userEmail = useAuth.getState().user?.email || "";
                    await api.post("/settings/test-email", { to: userEmail, provider: "smtp", host: smtpHost, port: smtpPort, user: smtpUser, pass: smtpPass, from: smtpFrom || smtpUser });
                    setTestEmailResult(`success${userEmail ? `:${userEmail}` : ""}`);
                  } catch { setTestEmailResult("error"); }
                  setTestEmailLoading(false);
                }} disabled={testEmailLoading || !smtpHost}>
                  {testEmailLoading ? "Sending..." : "Send Test Email"}
                </Button>
              </div>
              {testEmailResult?.startsWith("success") && <p className="text-green-600 text-sm mt-3">✓ Test email sent to {testEmailResult.split(":")[1] || "your inbox"}!</p>}
              {testEmailResult === "error" && <p className="text-red-500 text-sm mt-3">✗ Failed to send. Check your settings.</p>}
              </CardBody>
            </Card>

            <Card>
              <CardBody>
                <CardTitle className="mb-4">Mailgun Configuration</CardTitle>
                <p className="text-sm text-slate-500 mb-4">Send tenant emails through your Mailgun domain.</p>
                <div className="divide-y divide-slate-100">
                  <div className="flex items-center gap-4 py-3">
                    <label className="text-sm text-slate-500 w-36 shrink-0">Preferred provider</label>
                    <select value={mailProvider} onChange={(e) => setMailProvider(e.target.value as "mailgun" | "smtp")}
                      className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm">
                      <option value="smtp">SMTP</option>
                      <option value="mailgun">Mailgun</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-4 py-3">
                    <label className="text-sm text-slate-500 w-36 shrink-0">Domain</label>
                    <Input value={mailgunDomain} onChange={(e) => setMailgunDomain(e.target.value)} placeholder="mg.yourcompany.com" className="flex-1" />
                  </div>
                  <div className="flex items-center gap-4 py-3">
                    <label className="text-sm text-slate-500 w-36 shrink-0">API Key</label>
                    <Input type="password" value={mailgunApiKey} onChange={(e) => setMailgunApiKey(e.target.value)} placeholder={mailgunConfigured ? "•••••• (saved — leave blank to keep)" : ""} className="flex-1" />
                  </div>
                  <div className="flex items-center gap-4 py-3">
                    <label className="text-sm text-slate-500 w-36 shrink-0">From Address</label>
                    <Input value={mailgunFrom} onChange={(e) => setMailgunFrom(e.target.value)} placeholder="billing@mg.yourcompany.com" className="flex-1" />
                  </div>
                </div>
                <div className="flex flex-wrap gap-3 mt-6">
                  <Button onClick={async () => {
                    const payload: any = { mailProvider, mailgunDomain, mailgunFrom };
                    if (mailgunApiKey.trim() !== "") payload.mailgunApiKey = mailgunApiKey;
                    try { await api.put("/settings", payload); setMailgunApiKey(""); toast("Mailgun settings saved!", "success"); } catch { toast("Failed to save", "error"); }
                  }}>Save Mailgun Settings</Button>
                  {mailgunConfigured && (
                    <Button variant="outline" onClick={async () => {
                      try { await api.put("/settings", { clearMailgunCredentials: true }); setMailgunConfigured(false); toast("Mailgun API key removed", "success"); } catch { toast("Failed to clear", "error"); }
                    }}>Clear saved API key</Button>
                  )}
                  <Button variant="outline" onClick={async () => {
                    setTestEmailLoading(true); setTestEmailResult("");
                    try {
                      const userEmail = useAuth.getState().user?.email || "";
                      await api.post("/settings/test-email", { to: userEmail, provider: "mailgun", domain: mailgunDomain, apiKey: mailgunApiKey, from: mailgunFrom });
                      setTestEmailResult(`success${userEmail ? `:${userEmail}` : ""}`);
                    } catch { setTestEmailResult("error"); }
                    setTestEmailLoading(false);
                  }} disabled={testEmailLoading || !mailgunDomain}>
                    {testEmailLoading ? "Sending..." : "Send Test Email"}
                  </Button>
                </div>
              </CardBody>
            </Card>
            <div className="bg-slate-50 rounded-2xl p-6 border border-slate-200">
              <h4 className="font-semibold text-sm text-slate-600 mb-2">System Email</h4>
              <p className="text-sm text-slate-500">Registration, verification and account emails are always sent using the platform email server (Mailgun). Tenant SMTP/Mailgun is used for invoices, quotations, purchase orders and other business documents.</p>
            </div>
          </div>
        )}

        {activeTab === "Assets" && (
          <div className="space-y-6 max-w-2xl">
            <Card>
              <CardBody>
              <CardTitle className="mb-4">Asset Management</CardTitle>
              <p className="text-sm text-slate-500 mb-4">Configure asset numbering, thresholds and defaults.</p>
              <div className="divide-y divide-slate-100">
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Asset Number Prefix</label>
                  <Input value={assetPrefix} onChange={(e) => setAssetPrefix(e.target.value)}
                    className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Next Asset Number</label>
                  <Input type="number" value={assetNextNum} onChange={(e) => setAssetNextNum(Number(e.target.value))}
                    className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Low Value Threshold (MVR)</label>
                  <Input type="number" value={assetThreshold} onChange={(e) => setAssetThreshold(Number(e.target.value))}
                    className="flex-1" />
                </div>
                <div className="flex items-center gap-4 py-3">
                  <label className="text-sm text-slate-500 w-44 shrink-0">Depreciation Frequency</label>
                  <Select value={assetFreq} onChange={(e) => setAssetFreq(e.target.value)}
                    className="flex-1">
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="annually">Annually</option>
                  </Select>
                </div>
              </div>
              <Button onClick={async () => {
                try { await api.put("/settings", { assetPrefix, assetNextNumber: assetNextNum, lowValueThreshold: assetThreshold, defaultDeprFrequency: assetFreq }); toast("Asset settings saved!", "success"); } catch { toast("Failed", "error"); }
              }} className="mt-4">Save Asset Settings</Button>
              </CardBody>
            </Card>
            <Card>
              <CardBody>
              <CardTitle className="mb-4">MIRA Asset Classes</CardTitle>
              <div className="text-sm space-y-2">
                <div className="flex justify-between py-1 border-b"><span>Building</span><span className="font-medium">4%</span></div>
                <div className="flex justify-between py-1 border-b"><span>Furniture &amp; Fittings</span><span className="font-medium">10%</span></div>
                <div className="flex justify-between py-1 border-b"><span>Motor Vehicles</span><span className="font-medium">20%</span></div>
                <div className="flex justify-between py-1 border-b"><span>Office Equipment</span><span className="font-medium">20%</span></div>
                <div className="flex justify-between py-1 border-b"><span>Computer &amp; Software</span><span className="font-medium">33.33%</span></div>
                <div className="flex justify-between py-1"><span>Other</span><span className="font-medium">10%</span></div>
              </div>
              </CardBody>
            </Card>
          </div>
        )}

        <div className="flex gap-2 mt-6">
          <Button type="submit" loading={isSubmitting} disabled={isSubmitting}>
            {isSubmitting ? "Saving..." : "Save Settings"}
          </Button>
        </div>
      </form>
        </div>
      </div>
    </div>
  );
}
