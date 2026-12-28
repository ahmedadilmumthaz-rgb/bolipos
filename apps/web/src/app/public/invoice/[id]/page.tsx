"use client";

import { useEffect, useState } from "react";
import {useParams} from "next/navigation";
import {numberToWords} from "@/lib/numberToWords";
import { Badge, Button, LoadingText } from "@/components/ui";

export default function PublicInvoicePage() {
  const params = useParams();
  const id = params.id as string;
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");

  useEffect(() => {
    if (!id) return;
    const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
    fetch(`${API_BASE}/public/invoice/${id}`)
      .then((r) => { if (!r.ok) throw new Error("Invoice not found"); return r.json(); })
      .then((result) => {
        setData(result);
        if (result.settings?.documentShowQR !== false) {
          import("qrcode").then((QRCode) => {
            QRCode.default.toDataURL(window.location.href, { width: 80, margin: 1, color: { dark: "#0F172A" } })
              .then(setQrDataUrl).catch(() => {});
          });
        }
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-gray-50"><LoadingText label="Loading..." /></div>;
  if (error) return <div className="min-h-screen flex items-center justify-center bg-gray-50"><p className="text-red-500">{error}</p></div>;
  if (!data) return null;

  const s = data.invoice;
  const settings = data.settings;
  const bizName = settings.businessName || "Business";
  const taxLabel = (settings.taxName || "GST").trim() || "GST";
  const taxRegLine = settings.gstRegNo ? `${taxLabel} Reg No: ${settings.gstRegNo}` : "";
  const logoUrl = settings.receiptLogo ? `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}${settings.receiptLogo}` : null;
  const showWatermark = s.status === "draft";
  const showAmountWords = true;

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      {showWatermark && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none z-50">
          <span className="text-[200px] font-black text-sales/5 rotate-[-30deg] select-none">DRAFT</span>
        </div>
      )}
      <div className="max-w-4xl mx-auto bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden print:shadow-none print:rounded-none print:border-0">
        {/* Header */}
        <div className="p-8 border-b border-gray-100 flex justify-between gap-8">
          <div>
            <div className="flex items-center gap-3 mb-2">
              {logoUrl ? <img src={logoUrl} alt="" className="h-10 object-contain" /> : <span className="text-2xl font-extrabold text-sales">{bizName}</span>}
            </div>
            <p className="text-sm text-slate-500 leading-relaxed">
              {settings.businessAddress && <>{settings.businessAddress}<br /></>}
              {settings.businessPhone && <>{settings.businessPhone}<br /></>}
              {settings.businessEmail && <>{settings.businessEmail}<br /></>}
              {taxRegLine}
              {settings.businessRegNo && (taxRegLine ? " · " : "") + "Reg: " + settings.businessRegNo}
            </p>
          </div>
          <div className="text-right">
            <h1 className="text-4xl font-extrabold text-sales mb-3">TAX INVOICE</h1>
            <div className="grid grid-cols-[auto_auto] gap-x-10 gap-y-1 text-sm">
              <span className="text-slate-400">Invoice No</span><span className="font-semibold">{s.invoiceNumber}</span>
              <span className="text-slate-400">Date</span><span className="font-semibold">{new Date(s.createdAt).toLocaleDateString()}</span>
              {s.dueDate && <><span className="text-slate-400">Due Date</span><span className="font-semibold">{new Date(s.dueDate).toLocaleDateString()}</span></>}
              <span className="text-slate-400">Status</span>
              <Badge variant={s.status === "paid" ? "success" : s.status === "sent" ? "info" : "warning"}>{s.status.toUpperCase()}</Badge>
            </div>
          </div>
        </div>

        {/* Customer */}
        <div className="px-8 py-6 border-b border-gray-100">
          <p className="text-xs font-semibold text-sales uppercase tracking-wider mb-3">Bill To</p>
          <h3 className="text-lg font-semibold">{s.customer?.name || "Customer"}</h3>
          <p className="text-sm text-slate-500">{s.customer?.phone || ""}{s.customer?.gstTin ? <><br />{taxLabel}: {s.customer.gstTin}</> : ""}</p>
        </div>

        {/* Items */}
        <div className="px-8 py-6 border-b border-gray-100">
          <table className="w-full">
            <thead>
              <tr className="border-b-2 border-gray-100">
                <th className="text-left py-3 px-2 text-xs font-semibold text-slate-400 uppercase">#</th>
                <th className="text-left py-3 px-2 text-xs font-semibold text-slate-400 uppercase">Item</th>
                <th className="text-center py-3 px-2 text-xs font-semibold text-slate-400 uppercase">Qty</th>
                <th className="text-right py-3 px-2 text-xs font-semibold text-slate-400 uppercase">Unit Price</th>
                <th className="text-right py-3 px-2 text-xs font-semibold text-slate-400 uppercase">Total</th>
              </tr>
            </thead>
            <tbody>
              {s.items.map((item: any, i: number) => (
                <tr key={i} className={i % 2 === 1 ? "bg-gray-50/50" : ""}>
                  <td className="py-3 px-2 text-sm text-slate-400">{i + 1}</td>
                  <td className="py-3 px-2 text-sm font-medium">{item.productName}</td>
                  <td className="py-3 px-2 text-sm text-center">{item.quantity}</td>
                  <td className="py-3 px-2 text-sm text-right">MVR {item.unitPrice.toFixed(2)}</td>
                  <td className="py-3 px-2 text-sm text-right font-semibold">MVR {item.totalPrice.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Summary */}
        <div className="px-8 py-6 border-b border-gray-100">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="border border-gray-100 rounded-xl p-5">
              <h4 className="text-xs font-semibold text-slate-400 uppercase mb-3">Summary</h4>
              <div className="space-y-2">
                <div className="flex justify-between text-sm"><span className="text-slate-500">Subtotal</span><span className="font-semibold">MVR {s.subtotal.toFixed(2)}</span></div>
                {s.tax > 0 && <div className="flex justify-between text-sm"><span className="text-slate-500">{taxLabel}{settings.taxInclusivePricing ? " (included)" : ""}</span><span className="font-semibold">MVR {s.tax.toFixed(2)}</span></div>}
              </div>
            </div>
            <div className="bg-sales-light border border-sales/20 rounded-xl p-5 text-center">
              <p className="text-xs font-medium text-slate-500 uppercase mb-2">Total Amount</p>
              <p className="text-3xl font-extrabold text-sales">MVR {s.total.toFixed(2)}</p>
              {showAmountWords && <p className="text-xs text-slate-400 italic mt-1">{numberToWords(s.total)}</p>}
            </div>
            {settings.publicNotes && (
              <div className="border border-gray-100 rounded-xl p-5">
                <h4 className="text-xs font-semibold text-slate-400 uppercase mb-3">Payment</h4>
                <p className="text-sm text-slate-500 whitespace-pre-line leading-relaxed">{settings.publicNotes}</p>
              </div>
            )}
          </div>
        </div>

        {/* Notes / Terms */}
        {(s.notes || settings.defaultTerms) && (
          <div className="px-8 py-6 border-b border-gray-100">
            {s.notes && <p className="text-sm text-slate-600 whitespace-pre-line mb-3">{s.notes}</p>}
            {settings.defaultTerms && <p className="text-sm text-slate-400 whitespace-pre-line">{settings.defaultTerms}</p>}
          </div>
        )}

        {/* QR Code */}
        {qrDataUrl && (
          <div className="px-8 py-6 border-b border-gray-100 text-center">
            <div className="inline-block border border-gray-100 rounded-xl p-3 text-center">
              <img src={qrDataUrl} style={{ width: 60, height: 60, display: "block", margin: "0 auto 4px" }} alt="QR" />
              <span className="text-xs text-slate-400">{window.location.href}</span>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-8 py-5 text-center">
          <p className="text-sm text-slate-400">{settings.documentFooter || "Thank you for your business!"}</p>
        </div>
      </div>

      <div className="text-center mt-6">
        <Button onClick={() => window.print()} className="px-6 print:hidden">Print Invoice</Button>
      </div>
    </div>
  );
}
