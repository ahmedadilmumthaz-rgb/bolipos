"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowRight, BarChart3, Barcode, Briefcase, CheckCircle2, ChefHat, Coffee, Globe,
  Layers, Package, ReceiptText, ShieldCheck, ShoppingCart, Smartphone, Sparkles, Store,
  Truck, Users, UtensilsCrossed, WifiOff, Wrench,
} from "lucide-react";

import Link from "next/link";
import { api } from "@/lib/api";

interface Plan { id: string; name: string; maxUsers: number; maxOutlets: number; monthlyPrice: number; modules: string[] }
interface Feature { feature: string; starter: boolean; business: boolean; enterprise: boolean }
interface BusinessType { key: string; label: string; description: string; modules: string[] }
interface SiteData { plans: Plan[]; features: Feature[]; businessTypes: BusinessType[] }

const FALLBACK_INDUSTRIES: BusinessType[] = [
  { key: "restaurant", label: "Restaurant", description: "Tables, kitchen display, reservations, waitlist and QR ordering.", modules: ["POS", "Kitchen", "Reservations", "Delivery", "Inventory", "Customers", "Loyalty"] },
  { key: "cafe", label: "Café", description: "Point of sale, kitchen, inventory and takeaway delivery.", modules: ["POS", "Kitchen", "Inventory", "Delivery", "Customers", "Loyalty"] },
  { key: "spa", label: "Spa & Wellness", description: "Appointments, services, packages, POS and client records.", modules: ["POS", "Inventory", "Reservations", "Delivery", "Customers", "Loyalty", "Accounting"] },
  { key: "retail", label: "Retail Store", description: "POS, barcode inventory, replenishment, customers and delivery.", modules: ["POS", "Inventory", "Purchasing", "Delivery", "Customers", "Loyalty"] },
  { key: "hardware", label: "Hardware Store", description: "Retail plus credit control, purchasing and fixed assets.", modules: ["POS", "Inventory", "Purchasing", "Delivery", "Accounting", "AssetManagement", "Customers"] },
  { key: "wholesale", label: "Wholesale Distributor", description: "AR, RFQ, supplier portal, purchasing and delivery.", modules: ["POS", "Inventory", "Purchasing", "Delivery", "Accounting", "Customers"] },
  { key: "trading", label: "General Trading", description: "Purchasing, credit control and accounting.", modules: ["POS", "Inventory", "Purchasing", "Accounting", "Customers"] },
  { key: "service", label: "Service Business", description: "Invoicing, quotes, AR and fixed assets.", modules: ["POS", "Accounting", "AssetManagement", "Customers"] },
];

const FALLBACK_FEATURES = [
  "Point of Sale",
  "Inventory",
  "Loyalty",
  "Purchasing & Replenishment",
  "Accounts Receivable & Finance",
  "Fixed Assets",
  "Delivery",
  "RFQ & Supplier Portal",
  "Kitchen",
  "Reservations & Waitlist",
];

const INDUSTRY_ICONS: Record<string, ReactNode> = {
  restaurant: <UtensilsCrossed className="w-6 h-6" />,
  cafe: <Coffee className="w-6 h-6" />,
  spa: <Sparkles className="w-6 h-6" />,
  retail: <ShoppingCart className="w-6 h-6" />,
  hardware: <Wrench className="w-6 h-6" />,
  wholesale: <Truck className="w-6 h-6" />,
  trading: <Briefcase className="w-6 h-6" />,
  service: <Store className="w-6 h-6" />,
};

const FEATURE_ICONS: Record<string, ReactNode> = {
  "Point of Sale": <ShoppingCart className="w-5 h-5" />,
  "Inventory": <Package className="w-5 h-5" />,
  "Loyalty": <Sparkles className="w-5 h-5" />,
  "Purchasing & Replenishment": <Truck className="w-5 h-5" />,
  "Accounts Receivable & Finance": <ReceiptText className="w-5 h-5" />,
  "Fixed Assets": <Layers className="w-5 h-5" />,
  "Delivery": <Truck className="w-5 h-5" />,
  "RFQ & Supplier Portal": <Globe className="w-5 h-5" />,
  "Kitchen": <ChefHat className="w-5 h-5" />,
  "Reservations & Waitlist": <Users className="w-5 h-5" />,
};

const FEATURE_COPY: Record<string, string> = {
  "Point of Sale": "Fast counter and table service with tax, discounts, split payments, held sales and offline-safe checkout.",
  "Inventory": "Live stock across outlets with adjustments, transfers, stock counts, batches and low-stock alerts.",
  "Loyalty": "Points, tiers and rewards that keep customers coming back.",
  "Purchasing & Replenishment": "Purchase requests, purchase orders, goods receipts and suggested reorder quantities.",
  "Accounts Receivable & Finance": "Invoices, quotations, credit control, expenses, GST reports and a full chart of accounts.",
  "Fixed Assets": "Asset register, depreciation schedules and MIRA-ready reporting.",
  "Delivery": "Dispatch, riders and delivery tracking from the same platform.",
  "RFQ & Supplier Portal": "Request quotes from suppliers and compare offers before you buy.",
  "Kitchen": "Kitchen display, stations, prep timing and item-level order status.",
  "Reservations & Waitlist": "Table bookings, waitlist, conflicts and no-show handling.",
};

const HIGHLIGHTS: { icon: ReactNode; title: string; desc: string }[] = [
  { icon: <WifiOff className="w-5 h-5" />, title: "Built for patchy connections", desc: "Install BoliPOS as an app. Sales made offline are queued on the device and synced automatically when the connection returns." },
  { icon: <Barcode className="w-5 h-5" />, title: "Barcode & camera scanning", desc: "Use USB/Bluetooth scanners or your phone camera to find products, fill forms and run stock counts." },
  { icon: <ReceiptText className="w-5 h-5" />, title: "GST-ready documents", desc: "Configure tax name, rate, inclusive or exclusive pricing and registration number — printed on receipts, invoices and quotations." },
  { icon: <ShieldCheck className="w-5 h-5" />, title: "Roles & audit trail", desc: "Granular permissions, per-user overrides, outlet scoping and activity logs keep every action accountable." },
  { icon: <Store className="w-5 h-5" />, title: "Multi-outlet ready", desc: "Run multiple locations with outlet-specific stock, settings and business modes from one account." },
  { icon: <BarChart3 className="w-5 h-5" />, title: "Clear, real dashboards", desc: "Sales, stock, tax and staff reports built from your actual transactions — no vanity metrics." },
];

const STEPS = [
  { n: "1", title: "Create your store", desc: "Pick your business type and BoliPOS configures the right modules and default settings." },
  { n: "2", title: "Add products & team", desc: "Import from CSV or look up barcodes from the global catalog, then invite your staff with the right roles." },
  { n: "3", title: "Start selling", desc: "Ring up sales on desktop, tablet or phone. Track stock, customers, credit and GST from day one." },
];

const FAQS = [
  { q: "Do I need special hardware to use BoliPOS?", a: "No. BoliPOS runs in any modern browser on desktop, tablet or phone. Barcode scanners and receipt printers are optional — your phone camera can scan barcodes." },
  { q: "Does BoliPOS work when the internet is down?", a: "BoliPOS installs as a progressive web app and queues sales made offline on the device. They sync automatically once the connection is restored." },
  { q: "Is GST / tax handling included?", a: "Yes. You can set the tax name, rate, tax-inclusive or exclusive pricing and your tax registration number. Receipts, invoices and quotations show the tax breakdown and registration number." },
  { q: "Can I manage more than one outlet?", a: "Yes. Depending on your plan you can create multiple outlets, assign staff to outlets and switch between them. Stock, tax, receipts and business mode are handled per outlet." },
  { q: "How do I get started?", a: "Create a store in a few minutes with the 14-day free trial. No credit card is required." },
];

const formatMoney = (n: number) => `MVR ${Number(n || 0).toLocaleString("en-MV", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export default function HomePage() {
  const [data, setData] = useState<SiteData | null>(null);
  const [loading, setLoading] = useState(true);
  const [mobileMenu, setMobileMenu] = useState(false);

  useEffect(() => {
    api.get<SiteData>("/public/site")
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const plans = [...(data?.plans || [])].filter((p) => p.name !== "Trial").sort((a, b) => a.monthlyPrice - b.monthlyPrice);
  const industries = data?.businessTypes?.length ? data.businessTypes : FALLBACK_INDUSTRIES;
  const featureNames = data?.features?.length ? data.features.map((f) => f.feature) : FALLBACK_FEATURES;

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <nav className="sticky top-0 z-50 bg-white/90 backdrop-blur-lg border-b border-slate-100">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/home" className="flex items-center gap-2" aria-label="BoliPOS home">
            <div className="w-8 h-8 bg-sales rounded-lg flex items-center justify-center text-white font-bold text-sm">B</div>
            <span className="font-bold text-xl text-slate-800">BoliPOS</span>
          </Link>
          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600">
            <a href="#industries" className="hover:text-sales transition">Industries</a>
            <a href="#features" className="hover:text-sales transition">Features</a>
            <a href="#why" className="hover:text-sales transition">Why BoliPOS</a>
            <a href="#pricing" className="hover:text-sales transition">Pricing</a>
            <Link href="/login" className="hover:text-sales transition">Sign In</Link>
            <Link href="/register" className="bg-sales text-white px-4 py-2 rounded-xl hover:bg-sales/90 transition">Start Free Trial</Link>
          </div>
          <button
            onClick={() => setMobileMenu(!mobileMenu)}
            className="md:hidden text-2xl min-h-10 min-w-10 flex items-center justify-center"
            aria-label={mobileMenu ? "Close menu" : "Open menu"}
            aria-expanded={mobileMenu}
          >
            {mobileMenu ? "✕" : "☰"}
          </button>
        </div>
        {mobileMenu && (
          <div className="md:hidden px-6 pb-4 space-y-3 text-sm font-medium text-slate-600 border-t border-slate-100 pt-3">
            <a href="#industries" className="block py-2 hover:text-sales" onClick={() => setMobileMenu(false)}>Industries</a>
            <a href="#features" className="block py-2 hover:text-sales" onClick={() => setMobileMenu(false)}>Features</a>
            <a href="#why" className="block py-2 hover:text-sales" onClick={() => setMobileMenu(false)}>Why BoliPOS</a>
            <a href="#pricing" className="block py-2 hover:text-sales" onClick={() => setMobileMenu(false)}>Pricing</a>
            <a href="#faq" className="block py-2 hover:text-sales" onClick={() => setMobileMenu(false)}>FAQ</a>
            <Link href="/login" className="block py-2 hover:text-sales" onClick={() => setMobileMenu(false)}>Sign In</Link>
            <Link href="/register" className="block text-center bg-sales text-white py-3 rounded-xl font-semibold" onClick={() => setMobileMenu(false)}>Start Free Trial</Link>
          </div>
        )}
      </nav>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(79,70,229,0.10),_transparent_60%)]" aria-hidden />
        <div className="relative max-w-7xl mx-auto px-6 pt-20 pb-16 md:pt-28 md:pb-24">
          <div className="max-w-3xl mx-auto text-center">
            <div className="inline-flex items-center gap-2 bg-sales-light text-sales px-4 py-1.5 rounded-full text-sm font-medium mb-6">
              <span className="w-2 h-2 bg-sales rounded-full" />
              POS, inventory &amp; business management in one platform
            </div>
            <h1 className="text-4xl md:text-6xl font-extrabold text-slate-900 leading-tight mb-6">
              Run your whole business in <span className="text-sales">one place</span>
            </h1>
            <p className="text-lg md:text-xl text-slate-500 mb-10 max-w-2xl mx-auto leading-relaxed">
              BoliPOS brings point of sale, stock control, purchasing, accounting, delivery and customer management together — for retail shops, restaurants, cafes, spas, wholesalers and service businesses.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link href="/register" className="bg-sales text-white px-8 py-3.5 rounded-xl text-lg font-semibold hover:bg-sales/90 transition shadow-lg shadow-sales/20">
                Start Free Trial
              </Link>
              <a href="#industries" className="bg-slate-100 text-slate-700 px-8 py-3.5 rounded-xl text-lg font-semibold hover:bg-slate-200 transition">
                See Industries
              </a>
            </div>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-slate-500">
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-green-500" /> 14-day free trial</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-green-500" /> No credit card required</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-green-500" /> Works on desktop, tablet &amp; mobile</span>
            </div>
          </div>
        </div>
      </section>

      {/* Capability strip */}
      <section className="border-y border-slate-100 bg-slate-50/70">
        <div className="max-w-7xl mx-auto px-6 py-5 flex flex-wrap items-center justify-center gap-x-8 gap-y-2 text-sm font-medium text-slate-600">
          <span className="inline-flex items-center gap-2"><ShoppingCart className="w-4 h-4 text-sales" /> Barcode &amp; camera scanning</span>
          <span className="inline-flex items-center gap-2"><WifiOff className="w-4 h-4 text-sales" /> Offline-tolerant POS</span>
          <span className="inline-flex items-center gap-2"><ReceiptText className="w-4 h-4 text-sales" /> GST-ready receipts &amp; invoices</span>
          <span className="inline-flex items-center gap-2"><Smartphone className="w-4 h-4 text-sales" /> Mobile-friendly</span>
          <span className="inline-flex items-center gap-2"><Store className="w-4 h-4 text-sales" /> Multi-outlet</span>
        </div>
      </section>

      {/* Industries */}
      <section id="industries" className="bg-slate-50 py-20">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-14">
            <h2 className="text-3xl font-bold text-slate-900 mb-4">Built for every business type</h2>
            <p className="text-lg text-slate-500 max-w-2xl mx-auto">Pick your industry — BoliPOS configures the right modules and business mode automatically, so you only see what you need.</p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {industries.map((b) => (
              <div key={b.key} className="bg-white rounded-2xl p-6 border border-slate-100 card-shadow hover:shadow-md transition">
                <span className="text-sales block mb-3">{INDUSTRY_ICONS[b.key] || <Store className="w-6 h-6" />}</span>
                <h3 className="text-lg font-bold text-slate-800 mb-1">{b.label}</h3>
                <p className="text-sm text-slate-500 mb-3 leading-relaxed">{b.description}</p>
                <div className="flex flex-wrap gap-1.5">
                  {b.modules.map((m) => <span key={m} className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sales-light text-sales">{m}</span>)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-20">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-14">
            <h2 className="text-3xl font-bold text-slate-900 mb-4">Everything you need to operate</h2>
            <p className="text-lg text-slate-500 max-w-2xl mx-auto">From ringing up a sale to purchasing, accounting and replenishment — all connected in one place.</p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {featureNames.map((f) => (
              <div key={f} className="rounded-2xl border border-slate-200 p-5 hover:border-sales/40 transition">
                <div className="w-10 h-10 rounded-xl bg-sales-light text-sales flex items-center justify-center mb-3">
                  {FEATURE_ICONS[f] || <ArrowRight className="w-5 h-5" />}
                </div>
                <h3 className="font-semibold text-slate-800 mb-1.5">{f}</h3>
                <p className="text-sm text-slate-500 leading-relaxed">{FEATURE_COPY[f] || "Included in the BoliPOS platform."}</p>
              </div>
            ))}
          </div>
          <div className="mt-10 flex flex-wrap justify-center gap-2">
            {["Offline sales queue", "Camera barcode scanning", "Global product catalog", "CSV bulk import & export", "Customer display", "Role permissions", "Audit logs", "GST reports"].map((t) => (
              <span key={t} className="text-xs font-medium px-3 py-1.5 rounded-full bg-slate-100 text-slate-600">{t}</span>
            ))}
          </div>
        </div>
      </section>

      {/* Why BoliPOS */}
      <section id="why" className="bg-slate-50 py-20">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-14">
            <h2 className="text-3xl font-bold text-slate-900 mb-4">Why businesses choose BoliPOS</h2>
            <p className="text-lg text-slate-500 max-w-2xl mx-auto">Built for real counter operations, not just demos.</p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {HIGHLIGHTS.map((h) => (
              <div key={h.title} className="bg-white rounded-2xl p-6 border border-slate-100">
                <div className="w-10 h-10 rounded-xl bg-sales-light text-sales flex items-center justify-center mb-4">{h.icon}</div>
                <h3 className="font-semibold text-slate-800 mb-2">{h.title}</h3>
                <p className="text-sm text-slate-500 leading-relaxed">{h.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-20">
        <div className="max-w-6xl mx-auto px-6">
          <div className="text-center mb-14">
            <h2 className="text-3xl font-bold text-slate-900 mb-4">Up and running in minutes</h2>
            <p className="text-lg text-slate-500">No long setup, no hardware lock-in.</p>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            {STEPS.map((s) => (
              <div key={s.n} className="rounded-2xl border border-slate-200 p-6">
                <div className="w-9 h-9 rounded-full bg-sales text-white font-bold flex items-center justify-center mb-4">{s.n}</div>
                <h3 className="font-semibold text-slate-800 mb-1.5">{s.title}</h3>
                <p className="text-sm text-slate-500 leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="bg-slate-50 py-20">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-14">
            <h2 className="text-3xl font-bold text-slate-900 mb-4">Simple, transparent pricing</h2>
            <p className="text-lg text-slate-500">Start with a 14-day free trial, then choose the plan that fits your business.</p>
          </div>
          {loading ? (
            <div className="grid gap-8 max-w-5xl mx-auto md:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="rounded-3xl p-8 bg-white border border-slate-200 animate-pulse h-80" />
              ))}
            </div>
          ) : plans.length > 0 ? (
            <div className={`grid gap-8 max-w-5xl mx-auto ${plans.length === 3 ? "md:grid-cols-3" : plans.length === 2 ? "md:grid-cols-2" : "md:grid-cols-1"}`}>
              {plans.map((plan, i) => {
                const popular = plans.some((p) => p.name === "Business") ? plan.name === "Business" : plans.length === 3 && i === 1;
                return (
                  <div key={plan.id} className={`rounded-3xl p-8 flex flex-col ${popular ? "bg-sales text-white ring-4 ring-sales/30 md:scale-105" : "bg-white border border-slate-200 card-shadow"}`}>
                    <div className="flex items-center justify-between">
                      <h3 className={`text-lg font-semibold ${popular ? "text-white/85" : "text-slate-500"}`}>{plan.name}</h3>
                      {popular && <span className="text-xs font-semibold bg-white/20 text-white px-2.5 py-1 rounded-full">Most popular</span>}
                    </div>
                    <div className="flex items-baseline gap-1 mt-2 mb-6">
                      <span className={`text-4xl font-extrabold ${popular ? "text-white" : "text-slate-900"}`}>{formatMoney(plan.monthlyPrice)}</span>
                      <span className={popular ? "text-white/85" : "text-slate-400"}>/month</span>
                    </div>
                    <ul className="space-y-2 mb-8 flex-1">
                      <li className={`flex items-center gap-2 text-sm ${popular ? "text-white/85" : "text-slate-600"}`}><span>✓</span> {plan.maxUsers === 999 || plan.maxUsers >= 9999 ? "Unlimited" : plan.maxUsers} users</li>
                      <li className={`flex items-center gap-2 text-sm ${popular ? "text-white/85" : "text-slate-600"}`}><span>✓</span> {plan.maxOutlets === 999 || plan.maxOutlets >= 9999 ? "Unlimited" : plan.maxOutlets} {plan.maxOutlets === 1 ? "outlet" : "outlets"}</li>
                      {(plan.modules || []).map((m) => (
                        <li key={m} className={`flex items-center gap-2 text-sm ${popular ? "text-white/85" : "text-slate-600"}`}><span>✓</span> {m}{m === "SupplierPortal" ? " (Supplier Portal)" : ""}</li>
                      ))}
                    </ul>
                    <Link href="/register" className={`block text-center py-3 rounded-xl font-semibold transition ${popular ? "bg-white text-sales hover:bg-sales-light" : "bg-sales text-white hover:bg-sales/90"}`}>
                      Start Free Trial
                    </Link>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="max-w-xl mx-auto text-center bg-white border border-slate-200 rounded-2xl p-8">
              <p className="text-slate-600 mb-5">Start with a 14-day free trial and choose a plan whenever you&apos;re ready.</p>
              <Link href="/register" className="inline-block bg-sales text-white px-8 py-3 rounded-xl font-semibold hover:bg-sales/90 transition">Start Free Trial</Link>
            </div>
          )}
          <p className="text-center text-sm text-slate-400 mt-8">All plans include mobile/tablet access, barcode scanning and secure role-based accounts.</p>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="py-20">
        <div className="max-w-3xl mx-auto px-6">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-bold text-slate-900 mb-4">Frequently asked questions</h2>
            <p className="text-lg text-slate-500">Everything you need to know before getting started.</p>
          </div>
          <div className="space-y-3">
            {FAQS.map((f) => (
              <details key={f.q} className="group rounded-2xl border border-slate-200 p-5 open:bg-slate-50/60">
                <summary className="flex items-center justify-between gap-4 cursor-pointer list-none font-medium text-slate-800">
                  {f.q}
                  <span className="text-slate-400 group-open:rotate-45 transition text-xl leading-none">+</span>
                </summary>
                <p className="text-sm text-slate-500 leading-relaxed mt-3">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 bg-slate-900 text-white">
        <div className="max-w-3xl mx-auto px-6 text-center">
          <h2 className="text-3xl font-bold mb-4">Ready to get started?</h2>
          <p className="text-lg text-slate-300 mb-8">Create your store in minutes. No credit card required.</p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link href="/register" className="inline-block bg-sales text-white px-10 py-4 rounded-xl text-lg font-semibold hover:bg-sales/90 transition">
              Start Free Trial
            </Link>
            <Link href="/login" className="inline-block bg-white/10 text-white px-10 py-4 rounded-xl text-lg font-semibold hover:bg-white/20 transition border border-white/20">
              Sign In
            </Link>
          </div>
        </div>
      </section>

      <footer className="bg-slate-950 text-slate-400 py-12">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid md:grid-cols-4 gap-8">
            <div className="md:col-span-2">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-7 h-7 bg-sales rounded-lg flex items-center justify-center text-white font-bold text-xs">B</div>
                <span className="font-bold text-white text-lg">BoliPOS</span>
              </div>
              <p className="text-sm max-w-md leading-relaxed">
                Point of sale, inventory, purchasing, accounting and customer management for retail shops, restaurants, cafes, spas, wholesalers and service businesses.
              </p>
            </div>
            <div>
              <p className="text-sm font-semibold text-white mb-3">Product</p>
              <div className="flex flex-col gap-2 text-sm">
                <a href="#industries" className="hover:text-white transition">Industries</a>
                <a href="#features" className="hover:text-white transition">Features</a>
                <a href="#why" className="hover:text-white transition">Why BoliPOS</a>
                <a href="#pricing" className="hover:text-white transition">Pricing</a>
              </div>
            </div>
            <div>
              <p className="text-sm font-semibold text-white mb-3">Get started</p>
              <div className="flex flex-col gap-2 text-sm">
                <Link href="/login" className="hover:text-white transition">Sign In</Link>
                <Link href="/register" className="hover:text-white transition">Create an account</Link>
                <a href="#faq" className="hover:text-white transition">FAQ</a>
              </div>
            </div>
          </div>
          <div className="border-t border-slate-800 mt-10 pt-6 text-center text-sm">
            <p>© {new Date().getFullYear()} BoliPOS. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
