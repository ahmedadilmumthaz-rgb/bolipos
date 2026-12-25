"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Database, RefreshCcw, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";

import { api } from "@/lib/api";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyState, Skeleton, StatCard, Table, TableContainer, TableScroll, TBody, THead, Tr, Th, Td } from "@/components/ui";

interface BackupJob {
  id: string; filename: string; sizeBytes: number; status: string; validationStatus: string | null;
  validationAt: string | null; notes: string | null; createdAt: string;
}
interface Status {
  lastBackup: BackupJob | null; lastValidation: BackupJob | null; totalBackups: number; passedValidations: number; failedValidations: number;
}
interface ValidationResult { status: string; backupDate: string; durationSeconds: number; checks: Record<string, boolean> }

function fmtBytes(n: number): string {
  if (n >= 1048576) return `${(n / 1048576).toFixed(2)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${n} B`;
}

export default function BackupsPage() {
  const { toast } = useToast();
  const [status, setStatus] = useState<Status | null>(null);
  const [jobs, setJobs] = useState<BackupJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      api.get<Status>("/system/backups/status"),
      api.get<BackupJob[]>("/system/backups"),
    ]).then(([s, j]) => { setStatus(s); setJobs(j); }).catch(() => toast("Failed to load backups", "error")).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const createBackup = async () => {
    setBusy(true);
    try {
      const b = await api.post<BackupJob>("/system/backups/create", {});
      toast(`Backup created (${fmtBytes(b.sizeBytes)})`, "success");
      load();
    } catch (e) {
      toast((e as { message?: string })?.message || "Backup failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const validate = async (id: string) => {
    setBusy(true);
    try {
      const v = await api.post<ValidationResult>(`/system/backups/${id}/validate`, {});
      toast(`Validation ${v.status.toUpperCase()} in ${v.durationSeconds}s`, v.status === "passed" ? "success" : "error");
      load();
    } catch (e) {
      toast((e as { message?: string })?.message || "Validation failed", "error");
    } finally {
      setBusy(false);
    }
  };

  if (loading && !status) return <Skeleton className="h-96 w-full" />;

  const last = status?.lastBackup;
  const lastVal = status?.lastValidation;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Backups</h2>
          <p className="page-subtitle">Database backup and restore validation.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={load} disabled={loading}><RefreshCcw className="w-4 h-4 mr-1" /> Refresh</Button>
          <Button onClick={createBackup} disabled={busy}>{busy ? "Working..." : "+ Create Backup"}</Button>
        </div>
      </div>

      {!status ? (
        <EmptyState icon={<Database className="w-8 h-8" />} title="Could not load backups" />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <StatCard label="Total backups" value={status.totalBackups} icon={<Database className="w-4 h-4" />} />
            <StatCard label="Last backup size" value={last ? fmtBytes(last.sizeBytes) : "—"} icon={<Database className="w-4 h-4" />} />
            <StatCard label="Passed validations" value={status.passedValidations} icon={<CheckCircle2 className="w-4 h-4" />} variant="success" />
            <StatCard label="Failed validations" value={status.failedValidations} icon={<ShieldAlert className="w-4 h-4" />} variant={status.failedValidations > 0 ? "danger" : "default"} />
          </div>

          {/* Restore validation banner */}
          {lastVal && (
            <div className={`rounded-2xl p-5 mb-6 border ${lastVal.validationStatus === "passed" ? "border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30" : "border-red-300 bg-red-50 dark:bg-red-950/30"}`}>
              <div className="flex items-center gap-3">
                {lastVal.validationStatus === "passed"
                  ? <ShieldCheck className="w-6 h-6 text-emerald-600" />
                  : <XCircle className="w-6 h-6 text-red-600" />}
                <div>
                  <p className={`font-bold ${lastVal.validationStatus === "passed" ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
                    {lastVal.validationStatus === "passed" ? "Restore validation passed" : "Restore validation FAILED"}
                  </p>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {lastVal.notes} · {lastVal.validationAt ? new Date(lastVal.validationAt).toLocaleString() : ""}
                  </p>
                </div>
              </div>
            </div>
          )}

          <Card>
            <CardHeader><CardTitle>Backup history</CardTitle></CardHeader>
            <CardBody>
              <TableContainer>
                <TableScroll>
                  <Table>
                    <THead>
                      <Tr><Th className="p-4">Date</Th><Th className="p-4">File</Th><Th className="p-4">Size</Th><Th className="p-4">Status</Th><Th className="p-4">Validation</Th><Th className="p-4">Actions</Th></Tr>
                    </THead>
                    <TBody>
                      {jobs.map((j) => (
                        <Tr key={j.id}>
                          <Td className="p-4">{new Date(j.createdAt).toLocaleString()}</Td>
                          <Td className="p-4 font-mono text-xs">{j.filename}</Td>
                          <Td className="p-4">{fmtBytes(j.sizeBytes)}</Td>
                          <Td className="p-4"><Badge variant={j.status === "completed" ? "success" : "danger"}>{j.status}</Badge></Td>
                          <Td className="p-4">
                            {j.validationStatus
                              ? <Badge variant={j.validationStatus === "passed" ? "success" : "danger"}>{j.validationStatus}</Badge>
                              : <span className="text-slate-400 text-sm">not validated</span>}
                          </Td>
                          <Td className="p-4">
                            <Button variant="ghost" size="xs" className="text-sales" onClick={() => validate(j.id)} disabled={busy}>Validate</Button>
                          </Td>
                        </Tr>
                      ))}
                      {jobs.length === 0 && (
                        <Tr><Td colSpan={6}><EmptyState icon={<Database className="w-8 h-8" />} title="No backups yet" description="Create your first backup." /></Td></Tr>
                      )}
                    </TBody>
                  </Table>
                </TableScroll>
              </TableContainer>
            </CardBody>
          </Card>

          <p className="text-xs text-slate-400 mt-4">Validation restores the backup into a temporary database and compares 15 table counts against the snapshot.</p>
        </>
      )}
    </div>
  );
}
