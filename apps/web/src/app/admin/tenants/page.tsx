"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import {TriangleAlert} from "lucide-react";

import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import Link from "next/link";
import Pagination from "@/components/Pagination";
import { Button, Badge, statusVariant, Input, Select, Label, Card, CardBody, Modal, TableContainer, TableScroll, Table, THead, TBody, Tr, Th, Td, EmptyState, SkeletonRows } from "@/components/ui";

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
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [plans, setPlans] = useState<any[]>([]);
  const [createForm, setCreateForm] = useState({
    name: "", status: "trial", planId: "",
    adminName: "", adminEmail: "", adminPassword: "",
  });

  const openCreate = async () => {
    setCreateForm({ name: "", status: "trial", planId: "", adminName: "", adminEmail: "", adminPassword: "" });
    setShowCreate(true);
    if (plans.length === 0) {
      api.get<any[]>("/platform/plans").then(setPlans).catch(() => {});
    }
  };

  const createTenant = async () => {
    if (!createForm.name.trim()) { toast("Business name is required", "error"); return; }
    if (createForm.adminEmail.trim() && !createForm.adminEmail.includes("@")) { toast("Admin email is invalid", "error"); return; }
    if (createForm.adminEmail.trim() && createForm.adminPassword.length < 6) { toast("Admin password must be at least 6 characters", "error"); return; }
    setCreating(true);
    try {
      const res = await api.post<any>("/platform/tenants", {
        name: createForm.name.trim(),
        status: createForm.status,
        planId: createForm.planId || undefined,
        ...(createForm.adminEmail.trim() ? {
          adminName: createForm.adminName.trim() || "Administrator",
          adminEmail: createForm.adminEmail.trim(),
          adminPassword: createForm.adminPassword,
        } : {}),
      });
      toast(`Tenant created — store ID ${res.storeId}${res.adminUser ? `, admin ${res.adminUser.email}` : ""}`, "success");
      setShowCreate(false);
      fetchTenants();
    } catch (e) {
      toast((e as { message?: string })?.message || "Failed to create tenant", "error");
    }
    setCreating(false);
  };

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
        <Button onClick={openCreate}>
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
                        <p className="text-xs text-slate-400 dark:text-slate-500">{t.slug} · store ID <span className="font-mono">{t.storeId}</span></p>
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

      <Modal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Create Tenant"
        size="md"
        footer={<>
          <Button variant="secondary" className="flex-1" onClick={() => setShowCreate(false)}>Cancel</Button>
          <Button className="flex-1" onClick={createTenant} disabled={creating}>{creating ? "Creating..." : "Create Tenant"}</Button>
        </>}
      >
        <div className="space-y-4">
          <div>
            <Label>Business name *</Label>
            <Input value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} placeholder="e.g. Sunrise Cafe" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Status</Label>
              <Select value={createForm.status} onChange={(e) => setCreateForm({ ...createForm, status: e.target.value })}>
                <option value="trial">Trial</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </Select>
            </div>
            <div>
              <Label>Plan</Label>
              <Select value={createForm.planId} onChange={(e) => setCreateForm({ ...createForm, planId: e.target.value })}>
                <option value="">No plan (Trial defaults)</option>
                {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-700 pt-4">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">Initial administrator (optional)</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
              Without a user, the tenant can't log in until you add one from the tenant's Users tab.
            </p>
            <div className="space-y-3">
              <div>
                <Label>Admin name</Label>
                <Input value={createForm.adminName} onChange={(e) => setCreateForm({ ...createForm, adminName: e.target.value })} placeholder="Administrator" />
              </div>
              <div>
                <Label>Admin email</Label>
                <Input type="email" value={createForm.adminEmail} onChange={(e) => setCreateForm({ ...createForm, adminEmail: e.target.value })} placeholder="admin@theirstore.com" />
              </div>
              <div>
                <Label>Admin password</Label>
                <Input type="password" value={createForm.adminPassword} onChange={(e) => setCreateForm({ ...createForm, adminPassword: e.target.value })} placeholder="At least 6 characters" autoComplete="new-password" />
              </div>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
