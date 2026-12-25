"use client";

import { useEffect, useState } from "react";
import {api} from "@/lib/api";
import { Badge, TableContainer, TableScroll, Table, THead, TBody, Tr, Th, Td, EmptyState } from "@/components/ui";

const ACTION_LABELS: Record<string, string> = {
  tenant_active: "Tenant Activated",
  tenant_suspended: "Tenant Suspended",
  tenant_trial: "Tenant Trial Started",
  tenant_expired: "Tenant Expired",
  tenant_archived: "Tenant Archived",
  plan_changed: "Plan Changed",
  module_toggled: "Modules Updated",
  impersonation_started: "Impersonation Started",
  impersonation_ended: "Impersonation Ended",
};

const ACTION_COLORS: Record<string, string> = {
  tenant_active: "bg-green-100 text-green-700 dark:bg-green-950/50 dark:text-green-400",
  tenant_suspended: "bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-400",
  tenant_trial: "bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-400",
  tenant_expired: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400",
  tenant_archived: "bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300",
  plan_changed: "bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-400",
  module_toggled: "bg-sales-light text-sales dark:bg-sales/25 dark:text-sales",
  impersonation_started: "bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-400",
  impersonation_ended: "bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300",
};

export default function AuditLogPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<any>("/platform/audit-log").then((r) => {
      setLogs(r.data);
      setTotal(r.total);
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <h1 className="text-2xl font-bold mb-2 dark:text-slate-100">Audit Log</h1>
      <p className="text-sm text-slate-500 mb-6 dark:text-slate-400">Platform-wide actions tracked for security. {total} events recorded.</p>

      <TableContainer>
        <TableScroll>
          <Table>
            <THead className="normal-case tracking-normal text-sm">
              <Tr>
                <Th className="p-4">Action</Th>
                <Th className="p-4">Admin</Th>
                <Th className="p-4">Target</Th>
                <Th className="p-4 hidden md:table-cell">Details</Th>
                <Th className="p-4">Date</Th>
              </Tr>
            </THead>
            <TBody>
              {logs.map((log) => (
                <Tr key={log.id}>
                  <Td className="p-4">
                    <Badge className={ACTION_COLORS[log.action] || "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300"}>
                      {ACTION_LABELS[log.action] || log.action}
                    </Badge>
                  </Td>
                  <Td className="p-4">{log.adminName || log.adminId || "—"}</Td>
                  <Td className="p-4 font-medium">{log.targetName || log.targetId || "—"}</Td>
                  <Td className="p-4 text-slate-500 dark:text-slate-400 hidden md:table-cell max-w-[200px] truncate">
                    {log.metadata ? JSON.stringify(log.metadata).substring(0, 80) : "—"}
                  </Td>
                  <Td className="p-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">{new Date(log.createdAt).toLocaleString()}</Td>
                </Tr>
              ))}
              {logs.length === 0 && (
                <Tr>
                  <Td colSpan={5} className="text-center">
                    <EmptyState title="No audit events yet." className="py-8" />
                  </Td>
                </Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>
    </div>
  );
}
