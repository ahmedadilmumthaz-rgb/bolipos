"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, RefreshCcw, ShieldCheck, ShieldAlert } from "lucide-react";

import { api } from "@/lib/api";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyState, Skeleton, StatCard, Table, TableContainer, TableScroll, TBody, THead, Tr, Th, Td } from "@/components/ui";

interface ControllerRow { controller: string; auth: boolean; tenantGuard: boolean; permission: boolean; classification: string }
interface UnscopedFile { file: string; dbOperations: number; hasTenantId: boolean; flagged: boolean }
interface CrossTenantTest {
  tenantCount: number; foreignTenants: string[]; probes: { tenant: string; resource: string; foreignId: string; resolvableUnderCurrentTenant: boolean }[];
  leakFound: boolean; conclusion: string;
}
interface Audit {
  generatedAt: string;
  summary: { controllers: number; tenantScoped: number; platform: number; supplierPortal: number; public: number; missingAuth: number; unscopedServiceFiles: number; crossTenantLeak: boolean };
  routeGuardAudit: { controllers: ControllerRow[]; missingAuth: ControllerRow[]; authenticatedNoTenantGuard: ControllerRow[] };
  queryScopingAudit: { totalServiceFiles: number; unscopedFiles: UnscopedFile[] };
  crossTenantTest: CrossTenantTest;
}

const CLASS_TONE: Record<string, { badge: string }> = {
  "tenant-scoped": { badge: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400" },
  platform: { badge: "bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-400" },
  "supplier-portal": { badge: "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-400" },
  public: { badge: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" },
  review: { badge: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400" },
};

export default function SecurityAuditPage() {
  const { toast } = useToast();
  const [data, setData] = useState<Audit | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api.get<Audit>("/system/security-audit").then(setData).catch(() => toast("Failed to load security audit", "error")).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading && !data) return <Skeleton className="h-96 w-full" />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Security Audit</h2>
          <p className="page-subtitle">Tenant & outlet isolation, route guards, and query scoping.</p>
        </div>
        <Button variant="ghost" onClick={load} disabled={loading}><RefreshCcw className="w-4 h-4 mr-1" /> Refresh</Button>
      </div>

      {!data ? (
        <EmptyState icon={<ShieldCheck className="w-8 h-8" />} title="Could not load security audit" />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <StatCard label="Controllers" value={data.summary.controllers} icon={<ShieldCheck className="w-4 h-4" />} />
            <StatCard label="Tenant-scoped" value={data.summary.tenantScoped} icon={<ShieldCheck className="w-4 h-4" />} variant="success" />
            <StatCard label="Missing auth" value={data.summary.missingAuth} icon={<ShieldAlert className="w-4 h-4" />} variant={data.summary.missingAuth > 0 ? "danger" : "default"} />
            <StatCard label="Unscoped services" value={data.summary.unscopedServiceFiles} icon={<ShieldAlert className="w-4 h-4" />} variant={data.summary.unscopedServiceFiles > 0 ? "warning" : "default"} />
          </div>

          {/* Cross-tenant conclusion banner */}
          <div className={`rounded-2xl p-5 mb-6 border ${data.summary.crossTenantLeak ? "border-red-300 bg-red-50 dark:bg-red-950/30" : "border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30"}`}>
            <div className="flex items-center gap-3">
              {data.summary.crossTenantLeak ? <ShieldAlert className="w-6 h-6 text-red-600" /> : <CheckCircle2 className="w-6 h-6 text-emerald-600" />}
              <div>
                <p className={`font-bold ${data.summary.crossTenantLeak ? "text-red-700 dark:text-red-300" : "text-emerald-700 dark:text-emerald-300"}`}>
                  {data.crossTenantTest.conclusion}
                </p>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {data.crossTenantTest.probes.length} cross-tenant probe{data.crossTenantTest.probes.length !== 1 ? "s" : ""} across foreign tenants: {data.crossTenantTest.foreignTenants.join(", ")}.
                </p>
              </div>
            </div>
          </div>

          {/* Route guard audit */}
          <Card className="mb-6">
            <CardHeader><CardTitle>Route guard audit</CardTitle></CardHeader>
            <CardBody>
              <TableContainer>
                <TableScroll>
                  <Table>
                    <THead>
                      <Tr><Th className="p-4">Controller</Th><Th className="p-4">Auth</Th><Th className="p-4">Tenant guard</Th><Th className="p-4">Permissions</Th><Th className="p-4">Classification</Th></Tr>
                    </THead>
                    <TBody>
                      {data.routeGuardAudit.controllers.map((c) => (
                        <Tr key={c.controller}>
                          <Td className="p-4 font-mono text-xs">{c.controller}</Td>
                          <Td className="p-4">{c.auth ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <ShieldAlert className="w-4 h-4 text-red-500" />}</Td>
                          <Td className="p-4">{c.tenantGuard ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <span className="text-slate-400">—</span>}</Td>
                          <Td className="p-4">{c.permission ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <span className="text-slate-400">—</span>}</Td>
                          <Td className="p-4"><span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${CLASS_TONE[c.classification]?.badge || ""}`}>{c.classification}</span></Td>
                        </Tr>
                      ))}
                    </TBody>
                  </Table>
                </TableScroll>
              </TableContainer>
            </CardBody>
          </Card>

          {/* Query scoping audit */}
          <Card>
            <CardHeader><CardTitle>Query scoping audit</CardTitle></CardHeader>
            <CardBody>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
                Service files that perform database operations without referencing <code className="text-xs">tenantId</code> are flagged for review.
              </p>
              {data.queryScopingAudit.unscopedFiles.length === 0 ? (
                <div className="flex items-center gap-2 text-sm text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" /> All {data.queryScopingAudit.totalServiceFiles} service files reference tenant scoping.
                </div>
              ) : (
                <ul className="space-y-2">
                  {data.queryScopingAudit.unscopedFiles.map((f) => (
                    <li key={f.file} className="flex items-center justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900 bg-red-50/50 dark:bg-red-950/20 p-3">
                      <span className="font-mono text-xs">{f.file}</span>
                      <Badge variant="danger">{f.dbOperations} DB ops</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <p className="text-xs text-slate-400 mt-4">Generated {new Date(data.generatedAt).toLocaleString()} · Static scan of controller/service source plus a runtime cross-tenant probe.</p>
        </>
      )}
    </div>
  );
}
