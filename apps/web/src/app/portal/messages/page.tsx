"use client";

import { useEffect, useState } from "react";
import { portalApi } from "@/store/portal-auth";
import { Card, CardBody, Button, Input, Textarea, EmptyState } from "@/components/ui";

interface Attachment {
  id: string;
  filename: string;
  fileUrl: string;
}

interface Message {
  id: string;
  senderRole: string;
  senderName: string;
  body: string;
  createdAt: string;
  attachments?: Attachment[];
  purchaseOrder?: { poNumber: string };
}

interface POOption {
  id: string;
  poNumber: string;
}

export default function PortalMessagesPage() {
  const [pos, setPos] = useState<POOption[]>([]);
  const [selectedPo, setSelectedPo] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    portalApi
      .get<POOption[]>("/portal/orders")
      .then(setPos)
      .catch(() => {});
  }, []);

  const loadThread = async (poId: string) => {
    setSelectedPo(poId);
    setLoading(true);
    setError("");
    try {
      const data = await portalApi.get<Message[]>(`/portal/messages?purchaseOrderId=${poId}`);
      setMessages(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load messages");
    }
    setLoading(false);
  };

  const send = async () => {
    if (!selectedPo || !body.trim()) return;
    setSending(true);
    setError("");
    try {
      await portalApi.post("/portal/messages", { purchaseOrderId: selectedPo, body: body.trim() });
      setBody("");
      await loadThread(selectedPo);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message");
    }
    setSending(false);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Messages</h1>
        <p className="text-slate-500 dark:text-slate-400 mt-1">Per-order threads with the buyer</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {pos.map((p) => (
          <button
            key={p.id}
            onClick={() => loadThread(p.id)}
            className={`px-4 py-2 rounded-xl text-sm font-medium font-mono transition ${
              selectedPo === p.id
                ? "bg-green-600 text-white"
                : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700"
            }`}
          >
            {p.poNumber}
          </button>
        ))}
      </div>

      {error && <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-600">{error}</div>}

      {!selectedPo ? (
        <EmptyState title="Select an order" description="Choose a purchase order above to open its message thread." />
      ) : (
        <Card>
          <CardBody className="p-5 space-y-4">
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {loading ? (
                <div className="text-slate-400 text-sm">Loading thread…</div>
              ) : messages.length === 0 ? (
                <div className="text-slate-400 text-sm">No messages yet. Start the conversation below.</div>
              ) : (
                messages.map((m) => {
                  const isSupplier = m.senderRole === "supplier";
                  return (
                    <div key={m.id} className={`flex ${isSupplier ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`max-w-[75%] rounded-2xl px-4 py-3 text-sm ${
                          isSupplier
                            ? "bg-green-600 text-white"
                            : "bg-slate-100 text-slate-800 dark:bg-slate-700 dark:text-slate-100"
                        }`}
                      >
                        <div className={`text-xs font-medium mb-1 ${isSupplier ? "text-green-100" : "text-slate-400 dark:text-slate-300"}`}>
                          {isSupplier ? "You" : m.senderName} · {new Date(m.createdAt).toLocaleString()}
                        </div>
                        <div>{m.body}</div>
                        {m.attachments?.length ? (
                          <div className="mt-2 space-y-1">
                            {m.attachments.map((a) => (
                              <a key={a.id} href={a.fileUrl} target="_blank" rel="noreferrer"
                                className={`text-xs underline ${isSupplier ? "text-green-100" : "text-green-700 dark:text-green-400"}`}>
                                {a.filename}
                              </a>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex gap-2 pt-3 border-t border-slate-200 dark:border-slate-700">
              <Input
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
                placeholder="Type a message…"
              />
              <Button onClick={send} disabled={sending || !body.trim()}>{sending ? "Sending…" : "Send"}</Button>
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}