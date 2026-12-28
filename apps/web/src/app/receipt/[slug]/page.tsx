"use client";

import { useEffect, useState } from "react";
import {useParams} from "next/navigation";
import { Button, LoadingText } from "@/components/ui";

interface ReceiptData {
  businessName: string;
  receiptHeader: string;
  receiptFooter: string;
  receiptLogo: string;
  receiptColor: string;
  currency: string;
  gstRegNo?: string;
  businessRegNo?: string;
  taxName?: string;
  taxInclusivePricing?: boolean;
  sale: {
    id: string;
    receiptSlug: string;
    customerName: string | null;
    createdAt: string;
    items: { productName: string; quantity: number; totalPrice: number }[];
    subtotal: number;
    discount: number;
    tax: number;
    total: number;
    paymentMethod: string;
  };
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export default function ReceiptPage() {
  const {slug} = useParams<{ slug: string }>();
  const [data, setData] = useState<ReceiptData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!slug) return;
    fetch(`${API_BASE}/public/receipt/${slug}`)
      .then((r) => {
        if (!r.ok) throw new Error("Receipt not found");
        return r.json();
      })
      .then(setData)
      .catch((e) => setError(e.message));
  }, [slug]);

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <p className="text-4xl mb-4">🧾</p>
          <h1 className="text-xl font-bold text-slate-700">Receipt not found</h1>
          <p className="text-slate-500 mt-2">This receipt link is invalid or has expired.</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <LoadingText label="Loading receipt..." />
      </div>
    );
  }

  const { sale, businessName, receiptHeader, receiptFooter, receiptLogo, receiptColor, currency, gstRegNo, businessRegNo } = data;
  const taxName = (data.taxName || "GST").trim() || "GST";
  const color = receiptColor || "#6366f1";
  const date = new Date(sale.createdAt).toLocaleDateString("en-MV", {
    year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  });

  const handlePrint = () => window.print();

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 print:py-0 print:bg-white">
      <div className="max-w-lg mx-auto">
        <Button onClick={handlePrint}
          className="print:hidden mb-6 w-full" size="lg">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
          </svg>
          Print Receipt
        </Button>

        <div className="bg-white rounded-3xl shadow-lg p-8 print:shadow-none print:rounded-none print:p-6">
          <div className="text-center border-b-2 border-dashed pb-6 mb-6" style={{ borderColor: color + "40" }}>
            {receiptLogo && (
              <img src={`${API_BASE}${receiptLogo}`} alt="Logo"
                className="mx-auto max-h-16 mb-3 object-contain" />
            )}
            {businessName && (
              <h1 className="text-2xl font-bold" style={{color}}>{businessName}</h1>
            )}
            {receiptHeader && (
              <p className="text-slate-500 text-sm mt-1">{receiptHeader}</p>
            )}
            {gstRegNo && (
              <p className="text-slate-600 text-sm mt-1 font-semibold">{taxName} Reg No: {gstRegNo}</p>
            )}
            {businessRegNo && (
              <p className="text-slate-500 text-xs mt-0.5">Reg No: {businessRegNo}</p>
            )}
          </div>

          <div className="flex justify-between text-sm text-slate-500 mb-6">
            <span>{date}</span>
            <span className="font-mono font-medium" style={{color}}>#{sale.receiptSlug}</span>
          </div>

          {sale.customerName && (
            <div className="bg-slate-50 rounded-xl px-4 py-3 mb-6 text-sm">
              <span className="text-slate-400">Customer</span>
              <p className="font-medium">{sale.customerName}</p>
            </div>
          )}

          <table className="w-full text-sm mb-6">
            <thead>
              <tr className="text-slate-400 border-b text-xs uppercase tracking-wider">
                <th className="text-left pb-2 font-medium">Item</th>
                <th className="text-center pb-2 font-medium">Qty</th>
                <th className="text-right pb-2 font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sale.items.map((item, i) => (
                <tr key={i}>
                  <td className="py-3 font-medium">{item.productName}</td>
                  <td className="py-3 text-center text-slate-500">{item.quantity}</td>
                  <td className="py-3 text-right font-mono">{currency} {item.totalPrice.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="border-t pt-4 space-y-2 text-sm">
            <div className="flex justify-between text-slate-500">
              <span>Subtotal</span>
              <span className="font-mono">{currency} {sale.subtotal.toFixed(2)}</span>
            </div>
            {sale.discount > 0 && (
              <div className="flex justify-between text-slate-500">
                <span>Discount</span>
                <span className="font-mono">-{currency} {sale.discount.toFixed(2)}</span>
              </div>
            )}
            {sale.tax > 0 && (
              <div className="flex justify-between text-slate-500">
                <span>{taxName}{data.taxInclusivePricing ? " (included)" : ""}</span>
                <span className="font-mono">{currency} {sale.tax.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between text-lg font-bold pt-3 border-t-2 mt-3"
              style={{ borderColor: color, color }}>
              <span>Total</span>
              <span className="font-mono">{currency} {sale.total.toFixed(2)}</span>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t text-center">
            <span className="inline-block px-4 py-1.5 rounded-full text-xs font-medium capitalize"
              style={{ backgroundColor: color + "15", color }}>
              {sale.paymentMethod.replace("_", " ")}
            </span>
          </div>

          {receiptFooter && (
            <div className="text-center text-xs text-slate-400 mt-6 pt-4 border-t">
              {receiptFooter}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
