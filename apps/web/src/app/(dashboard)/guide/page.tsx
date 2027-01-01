"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BarChart3, BookOpen, ChevronRight, CreditCard, FileText, Globe, HelpCircle, History, Keyboard,
  LayoutGrid, Megaphone, Package, Printer, ReceiptText, Rocket, Search, Settings, ShieldCheck,
  ShoppingCart, Truck, Users, UtensilsCrossed, Wallet, WifiOff, X, ClipboardList, type LucideIcon,
} from "lucide-react";

import { Button, Card, CardBody, Input } from "@/components/ui";
import {
  GUIDE_CHANGELOG, GUIDE_GROUPS, GUIDE_SECTIONS, GUIDE_UPDATED, GUIDE_VERSION,
  type GuideImage, type GuideSection,
} from "./guideContent";

const SECTION_ICONS: Record<string, LucideIcon> = {
  "getting-started": Rocket,
  products: Package,
  "pos-views": LayoutGrid,
  "pos-selling": ShoppingCart,
  "pos-invoice": ReceiptText,
  payments: CreditCard,
  "sales-history": FileText,
  customers: Users,
  inventory: ClipboardList,
  purchasing: Truck,
  operations: UtensilsCrossed,
  "online-ordering": Globe,
  analytics: BarChart3,
  finance: Wallet,
  settings: Settings,
  team: ShieldCheck,
  offline: WifiOff,
  shortcuts: Keyboard,
  troubleshooting: HelpCircle,
};

function sectionMatches(section: GuideSection, q: string) {
  if (!q) return true;
  const haystack = [
    section.title,
    section.summary,
    ...section.steps.flatMap((s) => [s.title, s.detail]),
    ...(section.tips || []),
    section.note || "",
  ].join(" ").toLowerCase();
  return haystack.includes(q);
}

function Lightbox({ image, onClose }: { image: GuideImage; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[90] bg-slate-950/85 p-4 flex flex-col items-center justify-center" onClick={onClose}>
      <button
        type="button"
        onClick={onClose}
        className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 text-white hover:bg-white/20 flex items-center justify-center"
        aria-label="Close image"
      >
        <X className="w-5 h-5" />
      </button>
      <img
        src={image.src}
        alt={image.alt}
        className="max-w-[94vw] max-h-[82vh] rounded-xl shadow-2xl border border-white/10 bg-white"
        onClick={(e) => e.stopPropagation()}
      />
      <p className="text-white/80 text-xs mt-3 text-center max-w-2xl">{image.caption}</p>
    </div>
  );
}

export default function UserGuidePage() {
  const [query, setQuery] = useState("");
  const [lightbox, setLightbox] = useState<GuideImage | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const q = query.trim().toLowerCase();
  const filteredSections = useMemo(() => GUIDE_SECTIONS.filter((s) => sectionMatches(s, q)), [q]);
  const filteredGroups = useMemo(
    () => GUIDE_GROUPS.map((group) => ({
      group,
      sections: GUIDE_SECTIONS.filter((s) => s.group === group),
    })).filter((g) => g.sections.length > 0),
    [],
  );

  const changelogMatches = !q || "what's new changelog updates new features".includes(q)
    || GUIDE_CHANGELOG.some((c) => `${c.title} ${c.detail}`.toLowerCase().includes(q));

  const jumpTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="max-w-7xl mx-auto">
      <div className="print:hidden">
        <div className="rounded-3xl border border-slate-200 dark:border-slate-700 bg-gradient-to-br from-blue-50 via-white to-indigo-50 dark:from-slate-800 dark:via-slate-800 dark:to-slate-900 p-6 md:p-8 mb-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <img src="/icons/bolipos.svg" alt="BoliPOS" className="w-14 h-14 rounded-2xl shrink-0 shadow-sm" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-slate-100">BoliPOS User Guide</h1>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">v{GUIDE_VERSION}</span>
                </div>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
                  A complete how-to guide for running your shop in BoliPOS — from setup and products to selling, purchasing, customers, analytics and settings.
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1.5">
                  Last updated: {GUIDE_UPDATED} · {GUIDE_SECTIONS.length} sections · {GUIDE_CHANGELOG.length} recent updates
                </p>
              </div>
            </div>
            <Button type="button" variant="secondary" onClick={() => window.print()} className="print:hidden">
              <Printer className="w-4 h-4" /> Print guide
            </Button>
          </div>

          <div className="mt-6 relative max-w-2xl">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search the guide — e.g. barcode, bank transfer, held tab, purchase order..."
              className="pl-10 h-12 bg-white dark:bg-slate-800"
            />
          </div>
          <p className="text-xs text-slate-400 mt-2">
            {q ? `${filteredSections.length} section${filteredSections.length === 1 ? "" : "s"} match “${query.trim()}”.` : "Tip: use the search box to jump straight to a topic, or click a section in the sidebar."}
          </p>
        </div>

        <div className="lg:hidden mb-5 print:hidden">
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Jump to a guide section</label>
          <select
            className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            value=""
            onChange={(e) => { if (e.target.value) jumpTo(e.target.value); }}
          >
            <option value="">Choose a section...</option>
            {GUIDE_GROUPS.map((group) => (
              <optgroup key={group} label={group}>
                {GUIDE_SECTIONS.filter((s) => s.group === group).map((s) => (
                  <option key={s.id} value={s.id}>{s.title}</option>
                ))}
              </optgroup>
            ))}
            <option value="whats-new">What's New</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)] gap-6 items-start">
        {/* Table of contents */}
        <aside className="hidden lg:block sticky top-4 print:hidden">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2.5 shadow-sm max-h-[calc(100vh-2rem)] overflow-y-auto">
            <div className="px-3 py-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <BookOpen className="w-4 h-4" /> On this page
            </div>
            <nav className="space-y-4 mt-1">
              {filteredGroups.map(({ group, sections }) => (
                <div key={group}>
                  <p className="px-3 pt-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">{group}</p>
                  <div className="space-y-0.5">
                    {sections.map((section) => {
                      const Icon = SECTION_ICONS[section.id] || BookOpen;
                      return (
                        <button
                          key={section.id}
                          type="button"
                          onClick={() => jumpTo(section.id)}
                          className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-left text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50 transition"
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                          <span className="truncate">{section.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              {changelogMatches && (
                <div>
                  <p className="px-3 pt-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">Release Notes</p>
                  <button
                    type="button"
                    onClick={() => jumpTo("whats-new")}
                    className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-left text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50 transition"
                  >
                    <Megaphone className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">What's New</span>
                  </button>
                </div>
              )}
            </nav>
          </div>
        </aside>

        {/* Guide content */}
        <div ref={contentRef} className="min-w-0 space-y-5">
          {filteredSections.length === 0 && !changelogMatches && (
            <Card>
              <CardBody className="py-14 text-center">
                <HelpCircle className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-100">No matching guide sections</h2>
                <p className="text-sm text-slate-500 mt-1">Try a different keyword such as “POS”, “barcode”, “credit”, “purchasing” or “settings”.</p>
                <Button variant="secondary" className="mt-4" onClick={() => setQuery("")}>Clear search</Button>
              </CardBody>
            </Card>
          )}

          {filteredSections.map((section, index) => {
            const Icon = SECTION_ICONS[section.id] || BookOpen;
            return (
              <Card key={section.id} className="scroll-mt-24 overflow-hidden">
                <div id={section.id} className="scroll-mt-24" />
                <CardBody className="p-0">
                  <div className="flex items-start gap-3.5 px-5 pt-5 pb-4 border-b border-slate-100 dark:border-slate-700/70">
                    <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-300 flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{section.group}</span>
                        <span className="text-[10px] text-slate-300 dark:text-slate-600">· Step {index + 1} of {filteredSections.length}</span>
                      </div>
                      <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">{section.title}</h2>
                      <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{section.summary}</p>
                    </div>
                  </div>

                  <div className="px-5 py-5 space-y-5">
                    {section.images && section.images.length > 0 && (
                      <div className={`grid gap-4 ${section.images.length > 1 ? "md:grid-cols-2" : "grid-cols-1"}`}>
                        {section.images.map((image) => (
                          <figure key={image.src} className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-900/40">
                            <button type="button" onClick={() => setLightbox(image)} className="block w-full text-left group">
                              <img
                                src={image.src}
                                alt={image.alt}
                                className="w-full h-auto max-h-80 object-cover object-top group-hover:opacity-95 transition print:max-h-none"
                                loading="lazy"
                              />
                            </button>
                            <figcaption className="px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-700/70 flex items-start gap-1.5">
                              <Search className="w-3 h-3 mt-0.5 shrink-0 opacity-0" />
                              {image.caption}
                            </figcaption>
                          </figure>
                        ))}
                      </div>
                    )}

                    <div className="space-y-3">
                      {section.steps.map((step, i) => (
                        <div key={`${section.id}-${i}`} className="flex items-start gap-3">
                          <span className="w-7 h-7 rounded-full bg-slate-900 dark:bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                            {i + 1}
                          </span>
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{step.title}</h3>
                            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed mt-0.5">{step.detail}</p>
                          </div>
                        </div>
                      ))}
                    </div>

                    {section.tips && section.tips.length > 0 && (
                      <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 px-4 py-3.5">
                        <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-2">Good to know</p>
                        <ul className="space-y-1.5">
                          {section.tips.map((tip, i) => (
                            <li key={i} className="text-sm text-amber-900/90 dark:text-amber-200/90 flex items-start gap-2">
                              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                              <span>{tip}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {section.note && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-700/30 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5">
                        {section.note}
                      </p>
                    )}

                    {section.links && section.links.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1 print:hidden">
                        {section.links.map((link) => (
                          <Link
                            key={link.href + link.label}
                            href={link.href}
                            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-300 dark:hover:border-blue-700 hover:text-blue-700 dark:hover:text-blue-300 transition"
                          >
                            {link.label} <ChevronRight className="w-3.5 h-3.5" />
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                </CardBody>
              </Card>
            );
          })}

          {changelogMatches && (
            <Card className="overflow-hidden">
              <div id="whats-new" className="scroll-mt-24" />
              <CardBody className="p-0">
                <div className="flex items-start gap-3.5 px-5 pt-5 pb-4 border-b border-slate-100 dark:border-slate-700/70">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
                    <Megaphone className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Release Notes</span>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">What's New</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                      Recent updates included in BoliPOS. This guide is updated alongside each feature change.
                    </p>
                  </div>
                </div>
                <div className="px-5 py-5 space-y-4">
                  {GUIDE_CHANGELOG.map((item, i) => (
                    <div key={i} className="flex items-start gap-3">
                      <History className="w-4 h-4 text-slate-400 mt-1 shrink-0" />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{item.title}</p>
                          <span className="text-[10px] text-slate-400">{item.date}</span>
                        </div>
                        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed mt-0.5">{item.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>
          )}

          <div className="text-center text-[11px] text-slate-400 py-4 print:hidden">
            BoliPOS User Guide v{GUIDE_VERSION} · Last updated {GUIDE_UPDATED} · This guide is maintained with every release.
          </div>
        </div>
      </div>

      {lightbox && <Lightbox image={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
}
