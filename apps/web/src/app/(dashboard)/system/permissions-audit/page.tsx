"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCcw, ShieldAlert, ShieldCheck } from "lucide-react";

import { api } from "@/lib/api";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyState, Skeleton, StatCard, Table, TableContainer, TableScroll, TBody, THead, Tr, Th, Td } from "@/components/ui";

interface MatrixRow { permission: string; roles: boolean[] }
interface Audit {
  generatedAt: string;
  summary: { totalRoles: number; totalPermissions: number; protectedControllers: number; unprotectedControllers: number; coverage: number; orphanPermissions: number; unusedPermissions: number; failedChecks: number };
  permissions: string[];
  roles: string[];
  matrix: MatrixRow[];
  sidebarMappings: { label: string; href: string; permission: string | null }[];
  endpointMappings: { controller: string; permissions: string[]; roles: string[] }[];
  unprotectedControllers: string[];
  unusedPermissions: string[];
  orphanPermissions: string[];
  failedChecks: string[];
  runtime: { role: string; permissions: string[]; permissionCount: number };
}

export default function PermissionsAuditPage() {
  const { toast } = useToast();
  const [data, setData] = useState<Audit | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api.get<Audit>("/system/permissions-audit").then(setData).catch(() => toast("Failed to load permissions audit", "error")).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading && !data) return <Skeleton className="h-96 w-full" />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Permissions Audit</h2>
          <p className="page-subtitle">Role-permission matrix, endpoint mapping, and coverage.</p>
        </div>
        <Button variant="ghost" onClick={load} disabled={loading}><RefreshCcw className="w-4 h-4 mr-1" /> Refresh</Button>
      </div>

      {!data ? (
        <EmptyState icon={<ShieldCheck className="w-8 h-8" />} title="Could not load permissions audit" />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <StatCard label="Roles" value={data.summary.totalRoles} icon={<ShieldCheck className="w-4 h-4" />} />
            <StatCard label="Permissions" value={data.summary.totalPermissions} icon={<ShieldCheck className="w-4 h-4" />} />
            <StatCard label="Route coverage" value={`${data.summary.coverage}%`} icon={<ShieldCheck className="w-4 h-4" />} variant={data.summary.coverage < 50 ? "warning" : "default"} />
            <StatCard label="Failed checks" value={data.summary.failedChecks} icon={<ShieldAlert className="w-4 h-4" />} variant={data.summary.failedChecks > 0 ? "danger" : "default"} />
          </div>

          {/* Failed checks */}
          {data.failedChecks.length > 0 && (
            <Card className="mb-6">
              <CardHeader><CardTitle><ShieldAlert className="w-4 h-4 inline mr-1 text-red-500" /> Failed checks</CardTitle></CardHeader>
              <CardBody>
                <ul className="space-y-2">
                  {data.failedChecks.map((f, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-red-700 dark:text-red-300">
                      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> {f}
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}

          {/* Runtime */}
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800 p-4 mb-6 text-sm">
            <p className="font-semibold text-slate-700 dark:text-slate-200">Runtime context</p>
            <p className="text-slate-500 dark:text-slate-400">Current user role <Badge className="ml-1">{data.runtime.role}</Badge> — {data.runtime.permissionCount} permissions resolved ({data.runtime.permissions.join(", ")}).</p>
          </div>

          {/* Permission matrix */}
          <Card className="mb-6">
            <CardHeader><CardTitle>Role → permission matrix</CardTitle></CardHeader>
            <CardBody>
              <TableContainer>
                <TableScroll>
                  <Table>
                    <THead>
                      <Tr>
                        <Th className="p-3">Permission</Th>
                        {data.roles.map((r) => <Th key={r} className="p-3 text-xs">{r}</Th>)}
                      </Tr>
                    </THead>
                    <TBody>
                      {data.matrix.map((row) => (
                        <Tr key={row.permission}>
                          <Td className="p-3 font-mono text-xs">{row.permission}</Td>
                          {row.roles.map((has, i) => (
                            <Td key={i} className="p-3">{has ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <span className="text-slate-300">—</span>}</Td>
                          ))}
                        </Tr>
                      ))}
                    </TBody>
                  </Table>
                </TableScroll>
              </TableContainer>
            </CardBody>
          </Card>

          {/* Unused + orphan */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <Card>
              <CardHeader><CardTitle>Unused permissions</CardTitle></CardHeader>
              <CardBody>
                {data.unusedPermissions.length === 0 ? (
                  <p className="text-sm text-emerald-600 dark:text-emerald-400"><CheckCircle2 className="w-4 h-4 inline mr-1" />No unused permissions.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">{data.unusedPermissions.map((p) => <Badge key={p} variant="warning">{p}</Badge>)}</div>
                )}
              </CardBody>
            </Card>
            <Card>
              <CardHeader><CardTitle>Orphan permissions</CardTitle></CardHeader>
              <CardBody>
                {data.orphanPermissions.length === 0 ? (
                  <p className="text-sm text-emerald-600 dark:text-emerald-400"><CheckCircle2 className="w-4 h-4 inline mr-1" />No orphan permissions.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">{data.orphanPermissions.map((p) => <Badge key={p} variant="danger">{p}</Badge>)}</div>
                )}
              </CardBody>
            </Card>
          </div>

          {/* Unprotected controllers */}
          <Card className="mb-6">
            <CardHeader><CardTitle><ShieldAlert className="w-4 h-4 inline mr-1 text-amber-500" /> Unprotected controllers ({data.summary.unprotectedControllers})</CardTitle></CardHeader>
            <CardBody>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">Tenant-scoped controllers with no role/permission guard — any authenticated tenant user can access them.</p>
              <div className="flex flex-wrap gap-2">
                {data.unprotectedControllers.map((c) => (
                  <Badge key={c} variant="warning">{c}</Badge>
                ))}
              </div>
            </CardBody>
          </Card>

          {/* Endpoint mappings */}
          <Card>
            <CardHeader><CardTitle>Guarded endpoint mappings</CardTitle></CardHeader>
            <CardBody>
              <TableContainer>
                <TableScroll>
                  <Table>
                    <THead>
                      <Tr><Th className="p-3">Controller</Th><Th className="p-3">Permissions</Th><Th className="p-3">Roles</Th></Tr>
                    </THead>
                    <TBody>
                      {data.endpointMappings.map((e) => (
                        <Tr key={e.controller}>
                          <Td className="p-3 font-mono text-xs">{e.controller}</Td>
                          <Td className="p-3">{e.permissions.length ? e.permissions.join(", ") : <span className="text-slate-400">—</span>}</Td>
                          <Td className="p-3">{e.roles.length ? e.roles.join(", ") : <span className="text-slate-400">—</span>}</Td>
                        </Tr>
                      ))}
                    </TBody>
                  </Table>
                </TableScroll>
              </TableContainer>
            </CardBody>
          </Card>

          <p className="text-xs text-slate-400 mt-4">Generated {new Date(data.generatedAt).toLocaleString()} · Matrix from role defaults, endpoints from controller metadata, sidebar from layout config.</p>
        </>
      )}
    </div>
  );
}
