"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Briefcase, Coffee, MessageCircle, ShoppingCart, Store, Truck, UtensilsCrossed, Wrench } from "lucide-react";

import Link from "next/link";
import { api } from "@/lib/api";
import { Button } from "@/components/ui";

interface Plan { id: string; name: string; maxUsers: number; maxOutlets: number; monthlyPrice: number; modules: string[] }
interface Feature { feature: string; starter: boolean; business: boolean; enterprise: boolean }
interface BusinessType { key: string; label: string; description: string; modules: string[] }
interface SiteData { plans: Plan[]; features: Feature[]; businessTypes: BusinessType[] }

const INDUSTRY_ICONS: Record<string, React.ReactNode> = {
  restaurant: <UtensilsCrossed className="w-6 h-6" />,
  cafe: <Coffee className="w-6 h-6" />,
  retail: <ShoppingCart className="w-6 h-6" />,
  hardware: <Wrench className="w-6 h-6" />,
  wholesale: <Truck className="w-6 h-6" />,
  trading: <Briefcase className="w-6 h-6" />,
  service: <Store className="w-6 h-6" />,
};

export default function HomePage() {
  const [data, setData] = useState<SiteData | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);

  useEffect(() => {
    api.get<SiteData>("/public/site").then(setData).catch(() => {});
  }, []);

  const plans = (data?.plans || []).filter((p) => p.name !== "Trial");
  const featureNames = (data?.features || []).map((f) => f.feature);

  return (
    <div className="min-h-screen bg-white">
      <nav className="sticky top-0 z-50 bg-white/80 backdrop-blur-lg border-b border-slate-100">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-sales rounded-lg flex items-center justify-center text-white font-bold text-sm">B</div>
            <span className="font-bold text-xl text-slate-800">BoliPOS</span>
          </div>
          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600">
            <a href="#industries" className="hover:text-sales transition">Industries</a>
            <a href="#features" className="hover:text-sales transition">Features</a>
            <a href="#pricing" className="hover:text-sales transition">Pricing</a>
            <Link href="/login" className="hover:text-sales transition">Sign In</Link>
            <Button asChild size="md"><Link href="/register">Start Free Trial</Link></Button>
          </div>
          <button onClick={() => setMobileMenu(!mobileMenu)} className="md:hidden text-2xl min-h-10 min-w-10 flex items-center justify-center">
            {mobileMenu ? "✕" : "☰"}
          </button>
        </div>
        {mobileMenu && (
          <div className="md:hidden px-6 pb-4 space-y-3 text-sm font-medium text-slate-600">
            <a href="#industries" className="block py-2 hover:text-sales" onClick={() => setMobileMenu(false)}>Industries</a>
            <a href="#features" className="block py-2 hover:text-sales" onClick={() => setMobileMenu(false)}>Features</a>
            <a href="#pricing" className="block py-2 hover:text-sales" onClick={() => setMobileMenu(false)}>Pricing</a>
            <Link href="/login" className="block py-2 hover:text-sales" onClick={() => setMobileMenu(false)}>Sign In</Link>
            <Link href="/register" className="block text-center bg-sales text-white py-3 rounded-xl font-semibold" onClick={() => setMobileMenu(false)}>Start Free Trial</Link>
          </div>
        )}
      </nav>

      <section className="max-w-7xl mx-auto px-6 pt-20 pb-16 md:pt-28 md:pb-20">
        <div className="max-w-3xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 bg-sales-light text-sales px-4 py-1.5 rounded-full text-sm font-medium mb-6">
            <span className="w-2 h-2 bg-sales rounded-full animate-pulse" />
            One platform for Retail, Wholesale, Hardware, Restaurants, Cafes and Services
          </div>
          <h1 className="text-4xl md:text-6xl font-extrabold text-slate-900 leading-tight mb-6">
            Run your whole business in <span className="text-sales">one place</span>
          </h1>
          <p className="text-lg md:text-xl text-slate-500 mb-10 max-w-2xl mx-auto leading-relaxed">
            POS, inventory, purchasing, supplier portal, AR, delivery, fixed assets and AI insights - tailored to how you operate.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link href="/register" className="bg-sales text-white px-8 py-3.5 rounded-xl text-lg font-semibold hover:bg-sales/90 transition shadow-lg shadow-sales/20">
              Start Free Trial
            </Link>
            <a href="#industries" className="bg-slate-100 text-slate-700 px-8 py-3.5 rounded-xl text-lg font-semibold hover:bg-slate-200 transition">
              See Industries
            </a>
          </div>
        </div>
      </section>

      <section id="industries" className="bg-slate-50 py-20">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-14">
            <h2 className="text-3xl font-bold text-slate-900 mb-4">Built for every business type</h2>
            <p className="text-lg text-slate-500 max-w-2xl mx-auto">Pick your industry - BoliPOS configures the right modules automatically.</p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {(data?.businessTypes || []).map((b) => (
              <div key={b.key} className="bg-white rounded-2xl p-6 card-shadow hover:shadow-md transition">
                <span className="text-sales block mb-3">{INDUSTRY_ICONS[b.key]}</span>
                <h3 className="text-lg font-bold text-slate-800 mb-1">{b.label}</h3>
                <p className="text-sm text-slate-500 mb-3">{b.description}</p>
                <div className="flex flex-wrap gap-1.5">
                  {b.modules.map((m) => <span key={m} className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sales-light text-sales">{m}</span>)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="features" className="py-20">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-14">
            <h2 className="text-3xl font-bold text-slate-900 mb-4">Everything you need to operate</h2>
            <p className="text-lg text-slate-500 max-w-2xl mx-auto">From ringing up sales to AI-driven replenishment and credit control.</p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {featureNames.map((f) => (
              <div key={f} className="flex items-center gap-3 rounded-xl border border-slate-200 p-4">
                <ArrowRight className="w-4 h-4 text-sales shrink-0" />
                <span className="text-sm font-medium text-slate-700">{f}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" className="bg-slate-50 py-20">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-14">
            <h2 className="text-3xl font-bold text-slate-900 mb-4">Simple, transparent pricing</h2>
            <p className="text-lg text-slate-500">No hidden fees. Start free, upgrade as you grow.</p>
          </div>
          <div className={`grid gap-8 max-w-5xl mx-auto ${plans.length === 3 ? "md:grid-cols-3" : plans.length === 2 ? "md:grid-cols-2" : "md:grid-cols-1"}`}>
            {plans.map((plan, i) => (
              <div key={plan.id} className={`rounded-3xl p-8 ${i === 1 ? "bg-sales text-white ring-4 ring-sales/30 scale-105" : "bg-white border border-slate-200 card-shadow"}`}>
                <h3 className={`text-lg font-semibold mb-1 ${i === 1 ? "text-white/85" : "text-slate-500"}`}>{plan.name}</h3>
                <div className="flex items-baseline gap-1 mb-6">
                  <span className={`text-4xl font-extrabold ${i === 1 ? "text-white" : "text-slate-900"}`}>MVR {plan.monthlyPrice}</span>
                  <span className={i === 1 ? "text-white/85" : "text-slate-400"}>/mo</span>
                </div>
                <ul className="space-y-2 mb-8">
                  <li className={`flex items-center gap-2 text-sm ${i === 1 ? "text-white/75" : "text-slate-600"}`}><span>✓</span> {plan.maxUsers === 999 ? "Unlimited" : plan.maxUsers} users</li>
                  <li className={`flex items-center gap-2 text-sm ${i === 1 ? "text-white/75" : "text-slate-600"}`}><span>✓</span> {plan.maxOutlets === 999 ? "Unlimited" : plan.maxOutlets} outlets</li>
                  {plan.modules.map((m) => (
                    <li key={m} className={`flex items-center gap-2 text-sm ${i === 1 ? "text-white/75" : "text-slate-600"}`}><span>✓</span> {m}</li>
                  ))}
                </ul>
                <Link href="/register" className={`block text-center py-3 rounded-xl font-semibold transition ${i === 1 ? "bg-white text-sales hover:bg-sales-light" : "bg-sales text-white hover:bg-sales/90"}`}>
                  Get Started
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-sales-light py-20">
        <div className="max-w-3xl mx-auto px-6 text-center">
          <MessageCircle className="w-8 h-8 mx-auto mb-6 text-sales" />
          <blockquote className="text-xl md:text-2xl text-slate-700 font-medium leading-relaxed mb-6">
            BoliPOS replaced three separate systems. Purchasing, AR and delivery in one dashboard changed how we run.
          </blockquote>
          <p className="font-semibold text-slate-800">Ahmed Mohamed</p>
          <p className="text-sm text-slate-500">Owner, Hardware Store</p>
        </div>
      </section>

      <section className="py-20">
        <div className="max-w-3xl mx-auto px-6 text-center">
          <h2 className="text-3xl font-bold text-slate-900 mb-4">Ready to get started?</h2>
          <p className="text-lg text-slate-500 mb-8">Create your store in minutes. No credit card required.</p>
          <Link href="/register" className="inline-block bg-sales text-white px-10 py-4 rounded-xl text-lg font-semibold hover:bg-sales/90 transition shadow-lg shadow-sales/20">
            Start Free Trial
          </Link>
        </div>
      </section>

      <footer className="bg-slate-900 text-slate-400 py-12">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 bg-sales rounded-lg flex items-center justify-center text-white font-bold text-xs">B</div>
              <span className="font-bold text-white text-lg">BoliPOS</span>
            </div>
            <div className="flex gap-8 text-sm">
              <a href="#industries" className="hover:text-white transition">Industries</a>
              <a href="#features" className="hover:text-white transition">Features</a>
              <a href="#pricing" className="hover:text-white transition">Pricing</a>
              <Link href="/login" className="hover:text-white transition">Sign In</Link>
              <Link href="/register" className="hover:text-white transition">Register</Link>
            </div>
          </div>
          <div className="border-t border-slate-800 mt-8 pt-8 text-center text-sm">
            <p>© {new Date().getFullYear()} BoliPOS. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
