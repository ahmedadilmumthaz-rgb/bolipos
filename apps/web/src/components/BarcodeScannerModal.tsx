"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Modal } from "@/components/ui";

interface Props {
  open: boolean;
  title?: string;
  onDetected: (barcode: string) => void;
  onClose: () => void;
}

/**
 * Camera barcode scanner (mobile-friendly). Uses the rear camera when
 * available. Camera access requires HTTPS (or localhost in development).
 */
export default function BarcodeScannerModal({ open, title = "Scan Barcode", onDetected, onClose }: Props) {
  const elementId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const scannerRef = useRef<any>(null);
  const handledRef = useRef(false);
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    handledRef.current = false;
    setError("");
    let timer: ReturnType<typeof setTimeout> | null = null;

    const stopScanner = () => {
      const s = scannerRef.current;
      scannerRef.current = null;
      if (s) {
        try { s.stop().then(() => s.clear()).catch(() => {}); } catch { /* ignore */ }
      }
    };

    import("html5-qrcode")
      .then(({ Html5Qrcode }) => {
        timer = setTimeout(() => {
          if (cancelled) return;
          const el = document.getElementById(elementId);
          if (!el) return;
          try {
            const scanner = new Html5Qrcode(elementId);
            scannerRef.current = scanner;
            scanner
              .start(
                { facingMode: "environment" },
                { fps: 10, qrbox: { width: 260, height: 160 } },
                (decodedText: string) => {
                  if (handledRef.current) return;
                  handledRef.current = true;
                  stopScanner();
                  onDetectedRef.current(String(decodedText || "").trim());
                },
                () => {},
              )
              .catch((err: any) => {
                if (!cancelled) {
                  setError(
                    err?.message ||
                      "Camera could not be started. Allow camera access and make sure the site is served over HTTPS."
                  );
                }
              });
          } catch (err: any) {
            if (!cancelled) setError(err?.message || "Camera scanner failed to start.");
          }
        }, 150);
      })
      .catch(() => { if (!cancelled) setError("Failed to load the camera scanner library."); });

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      stopScanner();
    };
  }, [open, elementId]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description="Point the camera at the product barcode"
      size="md"
    >
      <div id={elementId} className="w-full aspect-video bg-black rounded-xl overflow-hidden" />
      {error ? (
        <p className="text-xs text-red-600 dark:text-red-400 mt-3">{error}</p>
      ) : (
        <p className="text-xs text-slate-400 dark:text-slate-500 mt-3 text-center">
          Hold the barcode inside the frame. Leading zeros are handled automatically when matching products.
        </p>
      )}
    </Modal>
  );
}
