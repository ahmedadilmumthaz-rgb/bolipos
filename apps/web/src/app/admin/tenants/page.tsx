"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import {TriangleAlert} from "lucide-react";

import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import Link from "next/link";
import Pagination from "@/components/Pagination";
import { Button, Badge, statusVariant, Input, Select, Card, CardBody, TableContainer, TableScroll, Table, THead, TBody, Tr, Th, Td, EmptyState, SkeletonRows } from "@/components/ui";

const PAGE_SIZE = 20;

export default function AdminTenantsPage() {
  const {toast} = useToast();
  const [tenants, setTenants] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  // Debounce search
  useEffect(() => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timerRef.current);
  }, [search]);

  const fetchTenants = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (statusFilter) params.set("status", statusFilter);
    params.set("skip", String((page - 1) * PAGE_SIZE));
    params.set("take", String(PAGE_SIZE));
    api.get<any>(`/platform/tenants?${params}`).then((r) => {
      setTenants(r.data);
      setTotal(r.total);
    }).catch(() => {}).finally(() => setLoading(false));
  }, [debouncedSearch, statusFilter, page]);

  useEffect(() => { fetchTenants(); }, [fetchTenants]);

  const toggleStatus = async (tenant: any) => {
    const action = tenant.status === "active" ? "suspend" : "activate";
    if (!confirm(`Are you sure you want to ${action} "${tenant.name}"?`)) return;
    const newStatus = tenant.status === "active" ? "suspended" : "active";
    try {
      await api.put(`/platform/tenants/${tenant.id}`, { status: newStatus });
      toast(`Tenant ${newStatus === "active" ? "activated" : "suspended"}!`, "success");
      fetchTenants();
    } catch { toast("Failed to update", "error"); }
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold dark:text-slate-100">Tenants</h1>
        <Button onClick={async () => {
          const name = prompt("Enter tenant business name:");
          if (!name?.trim()) return;
          try {
            await api.post("/platform/tenants", { name: name.trim() });
            toast("Tenant created!", "success");
            fetchTenants();
          } catch { toast("Failed to create tenant", "error"); }
        }}>
          + Create Tenant
        </Button>
      </div>

      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <Input type="text" placeholder="Search by name, slug, or store ID..." value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 min-w-[200px]" />
        <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          className="w-auto shrink-0">
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="trial">Trial</option>
          <option value="suspended">Suspended</option>
          <option value="expired">Expired</option>
          <option value="archived">Archived</option>
        </Select>
        <span className="text-sm text-slate-400 dark:text-slate-500">{total} tenants</span>
      </div>

      {loading ? (
        <Card>
          <CardBody className="space-y-4">
            <SkeletonRows rows={5} />
          </CardBody>
        </Card>
      ) : (
        <>
          <TableContainer>
            <TableScroll>
              <Table>
                <THead className="normal-case tracking-normal text-sm">
                  <Tr>
                    <Th className="p-4">Name</Th>
                    <Th className="p-4">Plan</Th>
                    <Th className="p-4">Status</Th>
                    <Th className="p-4 hidden md:table-cell">Modules</Th>
                    <Th className="p-4 text-center">Users</Th>
                    <Th className="p-4 text-center">Outlets</Th>
                    <Th className="p-4 hidden lg:table-cell">Created</Th>
                    <Th className="p-4">Actions</Th>
                  </Tr>
                </THead>
                <TBody>
                  {tenants.map((t) => (
                    <Tr key={t.id}>
                      <Td className="p-4">
                        <Link href={`/admin/tenants/${t.id}`} className="font-medium text-sales hover:text-sales dark:text-sales dark:hover:text-sales">{t.name}</Link>
                        <p className="text-xs text-slate-400 dark:text-slate-500">{t.slug}</p>
                      </Td>
                      <Td className="p-4">{t.planName || t.plan || "—"}</Td>
                      <Td className="p-4">
                        <Badge variant={statusVariant(t.status)}>{t.status}</Badge>
                        {t.outletLimit !== null && t.outletCount > t.outletLimit && (
                          <div className="text-xs text-amber-600 dark:text-amber-400 mt-1 font-medium">
                            <TriangleAlert className="w-4 h-4 inline-block" /> Over outlet limit
                          </div>
                        )}
                      </Td>
                      <Td className="p-4 hidden md:table-cell">
                        <div className="flex gap-1 flex-wrap max-w-[200px]">
                          {(t.modules || []).slice(0, 4).map((m: string) => (
                            <span key={m} className="px-1.5 py-0.5 bg-sales-light text-sales text-xs rounded dark:bg-sales/25 dark:text-sales">{m}</span>
                          ))}
                          {(t.modules?.length || 0) > 4 && <span className="text-xs text-slate-400 dark:text-slate-500">+{t.modules.length - 4}</span>}
                        </div>
                      </Td>
                      <Td className="p-4 text-center">{t.userCount}</Td>
                      <Td className="p-4 text-center">
                        {t.outletCount}
                        {t.outletLimit !== null && t.outletCount > t.outletLimit && (
                          <span className="text-red-500 font-semibold"> / {t.outletLimit}*</span>
                        )}
                      </Td>
                      <Td className="p-4 text-slate-500 dark:text-slate-400 hidden lg:table-cell">{new Date(t.createdAt).toLocaleDateString()}</Td>
                      <Td className="p-4">
                        <div className="flex gap-2">
                          <Link href={`/admin/tenants/${t.id}`} className="text-sales hover:text-sales dark:text-sales dark:hover:text-sales text-sm">View</Link>
                          <Button variant={t.status === "active" ? "danger-soft" : "success-soft"} size="sm" onClick={() => toggleStatus(t)}>
                            {t.status === "active" ? "Suspend" : "Activate"}
                          </Button>
                        </div>
                      </Td>
                    </Tr>
                  ))}
                  {tenants.length === 0 && (
                    <Tr>
                      <Td colSpan={8} className="text-center">
                        <EmptyState title="No tenants found." className="py-8" />
                      </Td>
                    </Tr>
                  )}
                </TBody>
              </Table>
            </TableScroll>
          </TableContainer>
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} totalItems={total} pageSize={PAGE_SIZE} />
        </>
      )}
    </div>
  );
}
