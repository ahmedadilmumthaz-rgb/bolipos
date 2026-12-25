"use client";

import { useEffect, useState, useCallback } from "react";
import {api} from "@/lib/api";
import {useSocketEvent} from "@/lib/socket";
import { Button, Badge, Select, TableContainer, TableScroll, Table, THead, TBody, Tr, Th, Td, EmptyState } from "@/components/ui";

interface AuditLogItem {
  id: string;
  userId?: string;
  action: string;
  entity: string;
  entityId?: string;
  metadata?: any;
  ipAddress?: string;
  createdAt: string;
}

interface AuditLogResponse {
  items: AuditLogItem[];
  total: number;
}

const ACTION_COLORS: Record<string, string> = {
  created: "bg-green-100 text-green-700 dark:bg-green-950/50 dark:text-green-400",
  updated: "bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-400",
  deleted: "bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-400",
  refunded: "bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-400",
  voided: "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
  login: "bg-sales-light text-sales dark:bg-sales/25 dark:text-sales",
};

export default function AuditLogsPage() {
  const [data, setData] = useState<AuditLogResponse>({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [entityFilter, setEntityFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const fetchLogs = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (entityFilter) params.set("entity", entityFilter);
    if (actionFilter) params.set("action", actionFilter);
    params.set("skip", String((page - 1) * pageSize));
    params.set("take", String(pageSize));

    api.get<AuditLogResponse>(`/audit-logs?${params}`)
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [entityFilter, actionFilter, page]);

  useEffect(() => { fetchLogs(); }, [fetchLogs]);

  const entities = [...new Set(data.items.map(i => i.entity))];

  const filtered = data.items;

  return (
    <div>
      <div className="page-header">
        <h2 className="page-title">Audit Logs</h2>
        <span className="text-sm text-slate-500 dark:text-slate-400">{data.total} entries</span>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-6">
        <Select value={entityFilter} onChange={(e) => { setEntityFilter(e.target.value); setPage(1); }} className="w-auto shrink-0">
          <option value="">All Entities</option>
          {entities.map(e => <option key={e} value={e}>{e}</option>)}
        </Select>

        <Select value={actionFilter} onChange={(e) => { setActionFilter(e.target.value); setPage(1); }} className="w-auto shrink-0">
          <option value="">All Actions</option>
          {["created", "updated", "deleted", "refunded", "voided", "login"].map(a => (
            <option key={a} value={a}>{a}</option>
          ))}
        </Select>

        <Button onClick={fetchLogs}>Refresh</Button>
      </div>

      {/* Table */}
      <TableContainer>
        <TableScroll>
          <Table className="min-w-[800px]">
            <THead className="normal-case tracking-normal text-sm">
              <Tr>
                <Th className="p-4">Time</Th>
                <Th className="p-4">Action</Th>
                <Th className="p-4">Entity</Th>
                <Th className="p-4">Entity ID</Th>
                <Th className="p-4">User</Th>
                <Th className="p-4">IP</Th>
                <Th className="p-4">Details</Th>
              </Tr>
            </THead>
            <TBody>
              {filtered.map((log) => (
                <Tr key={log.id}>
                  <Td className="p-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString()}
                  </Td>
                  <Td className="p-4">
                    <Badge className={ACTION_COLORS[log.action] || "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300"}>
                      {log.action}
                    </Badge>
                  </Td>
                  <Td className="p-4 font-medium">{log.entity}</Td>
                  <Td className="p-4 font-mono text-xs text-slate-500 dark:text-slate-400">{log.entityId ? log.entityId.slice(0, 12) + "..." : "—"}</Td>
                  <Td className="p-4 text-slate-500 dark:text-slate-400">{log.userId ? log.userId.slice(0, 8) + "..." : "System"}</Td>
                  <Td className="p-4 text-slate-400 dark:text-slate-500">{log.ipAddress || "—"}</Td>
                  <Td className="p-4 max-w-[200px] truncate text-slate-400 dark:text-slate-500">
                    {log.metadata ? JSON.stringify(log.metadata).slice(0, 60) : "—"}
                  </Td>
                </Tr>
              ))}
              {filtered.length === 0 && (
                <Tr>
                  <Td colSpan={7} className="text-center">
                    <EmptyState title="No audit logs found." className="py-8" />
                  </Td>
                </Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      {/* Pagination */}
      {data.total > pageSize && (
        <div className="flex justify-center gap-3 mt-6">
          <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
            Previous
          </Button>
          <span className="px-4 py-2 text-sm text-slate-500 dark:text-slate-400">
            Page {page} of {Math.ceil(data.total / pageSize)}
          </span>
          <Button variant="secondary" size="sm" disabled={page >= Math.ceil(data.total / pageSize)} onClick={() => setPage(p => p + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
