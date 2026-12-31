"use client";

import { useRef, useEffect, useState, useCallback } from "react";
import { CheckCircle2, Landmark, Paperclip } from "lucide-react";
import {api, cachedGet, assetUrl} from "@/lib/api";
import {generateModernReceiptHtml} from "@/lib/receipt";
import {formatCurrency} from "@/lib/currency";
import { Button, Modal } from "@/components/ui";

interface PaymentVerificationProps {
  saleData: {
    id?: string;
    items: { name: string; qty: number; totalPrice: number; modifiers?: string }[];
    subtotal: number;
    discount: number;
    tax: number;
    total: number;
    paymentMethod: string;
  };
  customerName?: string;
  tableName?: string;
  onClose: () => void;
}

export default function PaymentVerification({
  saleData,
  customerName,
  tableName,
  onClose,
}: PaymentVerificationProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const receiptRef = useRef<HTMLDivElement>(null);
  const [settings, setSettings] = useState<any>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadDone, setUploadDone] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const isBankTransfer = saleData.paymentMethod === "bank_transfer";

  useEffect(() => {
    cachedGet<any>("/settings").then(setSettings).catch(() => {});
  }, []);

  const handleProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !saleData.id) return;
    setUploading(true);
    try {
      const token = localStorage.getItem("token");
      const fd = new FormData();
      fd.append("file", file);
      const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
      await fetch(`${API_BASE}/sales/${saleData.id}/upload-proof`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
      });
      setUploadDone(true);
    } catch {}
    setUploading(false);
  };

  const handlePrint = useCallback(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const receiptSettings = {
      ...(settings || {}),
      receiptLogo: settings?.receiptLogo ? settings.receiptLogo : undefined,
    };
    const html = generateModernReceiptHtml(receiptSettings, {
      saleId: saleData.id,
      customerName,
      tableName,
      items: saleData.items,
      subtotal: saleData.subtotal,
      discount: saleData.discount,
      tax: saleData.tax,
      total: saleData.total,
      paymentMethod: saleData.paymentMethod,
    });
    const doc = frame.contentDocument || frame.contentWindow!.document;
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      const printWindow = frame.contentWindow;
      if (!printWindow) return;
      printWindow.focus();
      printWindow.print();
      // Return keyboard focus to the app so POS shortcuts keep working after printing.
      window.focus();
    }, 250);
  }, [settings, saleData, customerName, tableName]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === "KeyP" || e.key.toLowerCase() === "p")) {
        e.preventDefault();
        handlePrint();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handlePrint]);

  return (
    <>
      <iframe ref={frameRef} style={{ position: "absolute", width: 0, height: 0, border: "none" }} title="print-frame" />
      <Modal
        open
        onClose={onClose}
        size="md"
        footer={
          <div className="flex gap-3 w-full">
            <Button variant="secondary" className="flex-1" onClick={onClose}>
              Close
            </Button>
            <Button className="flex-1" onClick={handlePrint}>
              Print Receipt (Alt+P)
            </Button>
          </div>
        }
      >
        <div className="text-center mb-6">
          <div className="w-16 h-16 bg-success-light rounded-full flex items-center justify-center mx-auto mb-3">
            <svg className="w-8 h-8 text-success" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="text-xl font-bold">Payment Successful</h2>
          <p className="text-slate-500 dark:text-slate-400 text-sm">
            Sale completed via {saleData.paymentMethod}
          </p>
        </div>

        <div ref={receiptRef} className="bg-white border border-slate-200 rounded-2xl overflow-hidden text-sm">
          {/* Header */}
          <div className="flex justify-between gap-4 p-4 border-b border-slate-100">
            <div className="flex items-center gap-2">
              {settings?.receiptLogo && <img src={assetUrl(settings.receiptLogo)} alt="" className="max-h-8 object-contain" />}
              <span className="text-lg font-extrabold text-sales">{settings?.businessName || "Receipt"}</span>
            </div>
            <div className="text-right">
              <h3 className="text-base font-extrabold text-sales">RECEIPT</h3>
              {settings?.gstRegNo && <p className="text-xs text-slate-500 font-semibold">{(settings.taxName || "GST").trim() || "GST"} Reg No: {settings.gstRegNo}</p>}
              <p className="text-xs text-slate-400">{new Date().toLocaleString()}</p>
              {saleData.id && <p className="text-xs text-slate-400">#{saleData.id.slice(0, 8).toUpperCase()}</p>}
            </div>
          </div>

          {/* Customer */}
          {customerName && (
            <div className="px-4 py-3 border-b border-slate-100">
              <p className="text-xs font-semibold text-sales uppercase tracking-wider mb-1">Customer</p>
              <p className="text-sm font-semibold">{customerName}</p>
              {tableName && <p className="text-xs text-slate-400">Table: {tableName}</p>}
            </div>
          )}

          {/* Items */}
          <div className="px-4 py-3 border-b border-slate-100">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-400">
                  <th className="py-1 pr-2 font-semibold uppercase">#</th>
                  <th className="py-1 pr-2 font-semibold uppercase">Item</th>
                  <th className="py-1 pr-2 text-center font-semibold uppercase">Qty</th>
                  <th className="py-1 text-right font-semibold uppercase">Total</th>
                </tr>
              </thead>
              <tbody>
                {saleData.items.map((item, i) => (
                  <tr key={i} className={i % 2 === 1 ? "bg-slate-50" : ""}>
                    <td className="py-1.5 pr-2 text-slate-400">{i + 1}</td>
                    <td className="py-1.5 pr-2 font-medium">
                      {item.name}
                      {item.modifiers && <span className="text-slate-400 ml-1">({item.modifiers})</span>}
                    </td>
                    <td className="py-1.5 pr-2 text-center">{item.qty}</td>
                    <td className="py-1.5 text-right font-medium">{formatCurrency(item.totalPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Summary */}
          <div className="flex gap-3 p-4">
            <div className="flex-1 border border-slate-200 rounded-lg p-3">
              <p className="text-xs font-semibold text-slate-400 uppercase mb-2">Summary</p>
              <div className="space-y-1">
                <div className="flex justify-between text-xs"><span className="text-slate-500">Subtotal</span><span className="font-medium">{formatCurrency(saleData.subtotal)}</span></div>
                {saleData.discount > 0 && <div className="flex justify-between text-xs"><span className="text-slate-500">Discount</span><span className="font-medium text-red-500">-{formatCurrency(saleData.discount)}</span></div>}
                {saleData.tax > 0 && <div className="flex justify-between text-xs"><span className="text-slate-500">{(settings?.taxName || "GST").trim() || "GST"}{settings?.taxInclusivePricing ? " (included)" : ""}</span><span className="font-medium">{formatCurrency(saleData.tax)}</span></div>}
              </div>
            </div>
            <div className="flex-1 bg-sales-light border border-sales/20 rounded-lg p-3 text-center">
              <p className="text-xs font-medium text-slate-500 uppercase mb-1">Total</p>
              <p className="text-lg font-extrabold text-sales">{formatCurrency(saleData.total)}</p>
              <p className="text-xs text-slate-400 capitalize">via {saleData.paymentMethod.replace(/_/g, " ")}</p>
            </div>
          </div>

          {/* Footer */}
          {settings?.receiptFooter && (
            <div className="px-4 py-2 text-center border-t border-slate-100">
              <p className="text-xs text-slate-400">{settings.receiptFooter}</p>
            </div>
          )}
        </div>

        {isBankTransfer && (
          <div className="mt-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-xl p-4">
            {uploadDone ? (
              <div className="text-center">
                <p className="text-sm font-medium text-green-700 dark:text-green-400 flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> Proof uploaded successfully!
                </p>
                <p className="text-xs text-green-600 dark:text-green-400 mt-1">An admin will verify your payment shortly.</p>
              </div>
            ) : (
              <>
                <p className="text-sm font-medium text-amber-800 dark:text-amber-200 mb-1 flex items-center gap-1.5">
                  <Landmark className="w-4 h-4" /> Payment Pending
                </p>
                <p className="text-xs text-amber-700 dark:text-amber-300 mb-3">This bank transfer is awaiting verification. Upload proof of payment to speed up the process.</p>
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleProofUpload} />
                <Button
                  variant="warning"
                  className="bg-amber-600 hover:bg-amber-700"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  loading={uploading}
                >
                  {uploading ? "Uploading..." : (<><Paperclip className="w-4 h-4" /> Upload Payment Proof</>)}
                </Button>
              </>
            )}
          </div>
        )}

      </Modal>
    </>
  );
}
