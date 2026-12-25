"use client";

import { useCallback, useEffect, useState } from "react";
import { Mail, RefreshCcw, RotateCcw } from "lucide-react";

import { api } from "@/lib/api";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyState, Input, Label, Modal, Skeleton, Table, TableContainer, TableScroll, TBody, THead, Tr, Th, Td, Textarea } from "@/components/ui";

interface Template {
  key: string; label: string; subject: string; html: string; overridden: boolean; updatedAt: string | null;
}

export default function EmailTemplatesPage() {
  const { toast } = useToast();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Template | null>(null);
  const [subject, setSubject] = useState("");
  const [html, setHtml] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    api.get<Template[]>("/settings/email-templates").then(setTemplates).catch(() => toast("Failed to load templates", "error")).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const open = (t: Template) => { setEditing(t); setSubject(t.subject); setHtml(t.html); };

  const save = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      await api.put(`/settings/email-templates/${editing.key}`, { subject, html });
      toast("Template saved", "success");
      setEditing(null);
      load();
    } catch { toast("Failed to save", "error"); }
    finally { setBusy(false); }
  };

  const reset = async (key: string) => {
    setBusy(true);
    try { await api.delete(`/settings/email-templates/${key}`); toast("Reset to default", "success"); load(); }
    catch { toast("Failed to reset", "error"); }
    finally { setBusy(false); }
  };

  if (loading && templates.length === 0) return <Skeleton className="h-96 w-full" />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Email Templates</h2>
          <p className="page-subtitle">Customize the emails sent to your customers and suppliers.</p>
        </div>
        <Button variant="ghost" onClick={load} disabled={loading}><RefreshCcw className="w-4 h-4 mr-1" /> Refresh</Button>
      </div>

      <Card>
        <CardHeader><CardTitle><Mail className="w-4 h-4 inline mr-1 text-sales" /> Templates</CardTitle></CardHeader>
        <CardBody>
          <TableContainer>
            <TableScroll>
              <Table>
                <THead>
                  <Tr><Th className="p-4">Template</Th><Th className="p-4">Subject</Th><Th className="p-4">Status</Th><Th className="p-4">Actions</Th></Tr>
                </THead>
                <TBody>
                  {templates.map((t) => (
                    <Tr key={t.key}>
                      <Td className="p-4">
                        <p className="font-medium">{t.label}</p>
                        <p className="text-xs text-slate-400 font-mono">{t.key}</p>
                      </Td>
                      <Td className="p-4 text-sm text-slate-600 dark:text-slate-300">{t.subject}</Td>
                      <Td className="p-4">
                        {t.overridden ? <Badge variant="warning">Custom</Badge> : <Badge variant="neutral">Default</Badge>}
                      </Td>
                      <Td className="p-4 space-x-2">
                        <Button variant="ghost" size="xs" className="text-sales" onClick={() => open(t)}>Edit</Button>
                        {t.overridden && (
                          <Button variant="ghost" size="xs" className="text-slate-500" onClick={() => reset(t.key)}><RotateCcw className="w-3.5 h-3.5 mr-1" /> Reset</Button>
                        )}
                      </Td>
                    </Tr>
                  ))}
                  {templates.length === 0 && (
                    <Tr><Td colSpan={4}><EmptyState icon={<Mail className="w-8 h-8" />} title="No templates" /></Td></Tr>
                  )}
                </TBody>
              </Table>
            </TableScroll>
          </TableContainer>
        </CardBody>
      </Card>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={`Edit — ${editing?.label || ""}`} size="lg"
        footer={<>
          <Button variant="secondary" className="flex-1" onClick={() => setEditing(null)}>Cancel</Button>
          <Button variant="success" className="flex-1" onClick={save} disabled={busy}>{busy ? "Saving..." : "Save"}</Button>
        </>}>
        <div className="space-y-3">
          <div>
            <Label>Subject</Label>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <div>
            <Label>HTML body</Label>
            <Textarea value={html} onChange={(e) => setHtml(e.target.value)} rows={12} className="font-mono text-xs" />
          </div>
          <p className="text-xs text-slate-400">Use {"{{placeholders}}"} like {"{{name}}"}, {"{{storeName}}"}, {"{{verificationLink}}"}.</p>
        </div>
      </Modal>
    </div>
  );
}
