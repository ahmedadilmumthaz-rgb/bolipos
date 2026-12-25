"use client";

import { useState } from "react";
import { MessageCircle, Copy, Check } from "lucide-react";

import { Modal, Button } from "@/components/ui";

interface ShareTextModalProps {
  open: boolean;
  title: string;
  text: string;
  onClose: () => void;
}

export default function ShareTextModal({ open, title, text, onClose }: ShareTextModalProps) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;

  return (
    <Modal open={open} onClose={onClose} title={title} size="md">
      <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
        Copy this message and send it via WhatsApp or any other channel.
      </p>
      <textarea
        readOnly
        value={text}
        rows={12}
        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 p-3 text-sm font-mono whitespace-pre-wrap outline-none"
      />
      <div className="flex gap-2 mt-4">
        <Button variant="secondary" onClick={copy} className="flex-1">
          {copied ? <Check className="w-4 h-4 mr-1" /> : <Copy className="w-4 h-4 mr-1" />}
          {copied ? "Copied" : "Copy"}
        </Button>
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 inline-flex items-center justify-center gap-2 bg-[#25D366] text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-[#1ebe5d] transition"
        >
          <MessageCircle className="w-4 h-4" /> Send via WhatsApp
        </a>
      </div>
    </Modal>
  );
}
