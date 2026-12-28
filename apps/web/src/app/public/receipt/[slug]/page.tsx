"use client";

import { useEffect, useState } from "react";
import {useParams} from "next/navigation";
import {generateModernReceiptHtml} from "@/lib/receipt";
import { Button, LoadingText } from "@/components/ui";

export default function PublicReceiptPage() {
  const params = useParams();
  const slug = params.slug as string;
  const [html, setHtml] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!slug) return;
    const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
    fetch(`${API_BASE}/public/receipt/${slug}`)
      .then((r) => { if (!r.ok) throw new Error("Receipt not found"); return r.json(); })
      .then((raw) => {
        const settings = {
          businessName: raw.businessName,
          receiptLogo: raw.receiptLogo,
          receiptHeader: raw.receiptHeader,
          receiptFooter: raw.receiptFooter,
          gstRegNo: raw.gstRegNo,
          taxName: raw.taxName,
          taxInclusivePricing: raw.taxInclusivePricing,
          businessAddress: raw.businessAddress,
          businessPhone: raw.businessPhone,
          businessEmail: raw.businessEmail,
          businessRegNo: raw.businessRegNo,
          currency: raw.currency,
        };
        const receiptData = {
          saleId: raw.sale.id,
          customerName: raw.sale.customerName,
          date: new Date(raw.sale.createdAt).toLocaleString(),
          items: raw.sale.items.map((i: any) => ({ name: i.productName, qty: i.quantity, totalPrice: i.totalPrice })),
          subtotal: raw.sale.subtotal,
          discount: raw.sale.discount,
          tax: raw.sale.tax,
          total: raw.sale.total,
          paymentMethod: raw.sale.paymentMethod,
        };
        setHtml(generateModernReceiptHtml(settings, receiptData));
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [slug]);

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-gray-50"><LoadingText label="Loading..." /></div>;
  if (error) return <div className="min-h-screen flex items-center justify-center bg-gray-50"><p className="text-red-500">{error}</p></div>;
  if (!html) return null;

  return (
    <div className="min-h-screen bg-gray-50">
      <div dangerouslySetInnerHTML={{ __html: html }} />
      <div className="text-center pb-8">
        <Button onClick={() => window.print()} className="px-6 print:hidden">Print Receipt</Button>
      </div>
    </div>
  );
}
