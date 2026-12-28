"use client";

import { useEffect, useState, useCallback } from "react";
import {Users} from "lucide-react";

import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import {useAuth} from "@/store/auth";
import Toggle from "@/components/Toggle";
import {
  Button, Badge, Input, Select, Modal, EmptyState,
  Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td,
} from "@/components/ui";

interface UserItem {
  id: string;
  name: string;
  email: string;
  role: string;
  permissions?: string;
  outletId?: string;
  outlet?: { id: string; name: string; code: string };
  isActive: boolean;
  createdAt: string;
}

interface OutletOption { id: string; name: string; code: string; }

const ALL_PERMISSIONS = [
  { key: "can_refund", label: "Refund Sales" },
  { key: "can_void", label: "Void Sales" },
  { key: "can_discount", label: "Apply Discounts" },
  { key: "can_edit_price", label: "Edit Prices" },
  { key: "can_view_reports", label: "View Reports" },
  { key: "can_adjust_inventory", label: "Adjust Inventory" },
  { key: "can_verify_payments", label: "Verify Payments" },
  { key: "can_manage_users", label: "Manage Users" },
  { key: "can_manage_settings", label: "Manage Settings" },
  { key: "can_view_accounting", label: "View Accounting" },
];

// Roles + per-role defaults come from the backend (`GET /settings/roles`),
// so the UI never drifts from the server's permission matrix.
const FALLBACK_ROLES = [
  "administrator", "owner", "manager", "supervisor", "cashier", "waiter",
  "kitchen_staff", "inventory_staff", "accountant", "auditor",
];

export default function UsersPage() {
  const {toast} = useToast();
  const currentUser = useAuth((s) => s.user);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ name: "", email: "", password: "", role: "cashier", outletId: "" });
  const [permUser, setPermUser] = useState<UserItem | null>(null);
  const [permList, setPermList] = useState<string[]>([]);
  const [roleDefaults, setRoleDefaults] = useState<Record<string, string[]>>({});
  // platform_admin is a platform-level role — never assignable from a tenant.
  const roles = (Object.keys(roleDefaults).length ? Object.keys(roleDefaults) : FALLBACK_ROLES).filter((r) => r !== "platform_admin");

  const fetchUsers = useCallback(() => {
    api.get<UserItem[]>("/users").then(setUsers).catch(() => {}).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    fetchUsers();
    // Load the canonical role→permissions matrix from the backend.
    api.get<Record<string, string[]>>("/settings/roles")
      .then((matrix) => {
        const defaults: Record<string, string[]> = {};
        for (const [role, perms] of Object.entries(matrix)) {
          defaults[role] = (perms as string[]).filter((k) => ALL_PERMISSIONS.some((p) => p.key === k));
        }
        setRoleDefaults(defaults);
      })
      .catch(() => {});
  }, [fetchUsers]);

  useEffect(() => {
    api.get<OutletOption[]>("/outlets").then(setOutlets).catch(() => {});
  }, []);

  const handleCreate = async () => {
    try {
      await api.post("/users", { ...formData, outletId: formData.outletId || undefined });
      setShowForm(false);
      setFormData({ name: "", email: "", password: "", role: "cashier", outletId: "" });
      fetchUsers();
      toast("User created! Sign-in details emailed to the user.", "success");
    } catch (e) { toast((e as { message?: string })?.message || "Failed to create user", "error"); }
  };

  const handleUpdate = async (id: string, data: any) => {
    try {
      await api.put(`/users/${id}`, data);
      fetchUsers();
      toast("User updated!", "success");
    } catch (e) { toast((e as { message?: string })?.message || "Failed to update user", "error"); }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this user?")) return;
    try { await api.delete(`/users/${id}`); fetchUsers(); toast("User deleted", "success"); }
    catch (e) { toast((e as { message?: string })?.message || "Failed to delete user", "error"); }
  };

  const isAdmin = currentUser?.role === "administrator" || currentUser?.role === "owner";

  const openPerms = (u: UserItem) => {
    const stored = u.permissions ? JSON.parse(u.permissions) : null;
    setPermList(stored || roleDefaults[u.role] || []);
    setPermUser(u);
  };

  const savePerms = async () => {
    if (!permUser) return;
    try {
      await api.put(`/users/${permUser.id}`, { permissions: JSON.stringify(permList) });
      setPermUser(null);
      fetchUsers();
      toast("Permissions saved!", "success");
    } catch { toast("Failed to save permissions", "error"); }
  };

  if (loading) return <p className="text-slate-500">Loading users...</p>;

  return (
    <div>
      <div className="page-header">
        <h2 className="page-title">Users</h2>
        {isAdmin && (
          <Button onClick={() => { setFormData({ name: "", email: "", password: "", role: "cashier", outletId: "" }); setShowForm(true); }}>+ Add User</Button>
        )}
      </div>

      <TableContainer>
        <TableScroll>
          <Table>
            <THead>
              <Tr>
                <Th>Name</Th>
                <Th>Email</Th>
                <Th>Role</Th>
                <Th>Outlet</Th>
                <Th>Permissions</Th>
                <Th>Status</Th>
                <Th>Created</Th>
                {isAdmin && <Th>Actions</Th>}
              </Tr>
            </THead>
            <TBody>
              {users.map((u) => {
                const storedPerms = u.permissions ? JSON.parse(u.permissions) : null;
                const effectivePerms = storedPerms || roleDefaults[u.role] || [];
                return (
                <Tr key={u.id}>
                  <Td className="font-medium">{u.name}</Td>
                  <Td className="text-slate-500">{u.email}</Td>
                  <Td>
                    {isAdmin ? (
                      <Select value={u.role} onChange={(e) => handleUpdate(u.id, { role: e.target.value })} className="py-1.5 pl-2 pr-6 w-auto min-w-[104px]">
                        {roles.map(r => <option key={r} value={r}>{r}</option>)}
                      </Select>
                    ) : (
                      <Badge variant="neutral">{u.role}</Badge>
                    )}
                  </Td>
                  <Td>
                    {u.outlet ? (
                      <Badge variant="info" className="font-mono">{u.outlet.code} <span className="normal-case">{u.outlet.name}</span></Badge>
                    ) : (
                      <span className="text-slate-400 text-sm">All outlets</span>
                    )}
                  </Td>
                  <Td>
                    <button onClick={() => openPerms(u)}
                      className="text-xs text-sales hover:text-sales font-medium">
                      {effectivePerms.length} permissions
                    </button>
                  </Td>
                  <Td>
                    <button onClick={() => isAdmin && handleUpdate(u.id, { isActive: !u.isActive })}
                      className={`px-3 py-1 rounded-full text-xs font-medium ${u.isActive ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
                      {u.isActive ? "Active" : "Inactive"}
                    </button>
                  </Td>
                  <Td className="text-slate-500">{new Date(u.createdAt).toLocaleDateString()}</Td>
                  {isAdmin && (
                    <Td>
                      <Button variant="ghost" size="xs" className="text-red-600 hover:underline" disabled={u.id === currentUser?.id}
                        onClick={() => handleDelete(u.id)}>
                        Delete
                      </Button>
                    </Td>
                  )}
                </Tr>
              )})}
              {users.length === 0 && (
                <Tr><Td colSpan={8}><EmptyState icon={<Users className="w-8 h-8" />} title="No users found" /></Td></Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title="Add User"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={!formData.name || !formData.email || !formData.password}>Create</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input placeholder="Name" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} />
          <Input placeholder="Email" type="email" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} />
          <Input placeholder="Password" type="password" value={formData.password} onChange={(e) => setFormData({ ...formData, password: e.target.value })} />
          <Select value={formData.role} onChange={(e) => setFormData({ ...formData, role: e.target.value })}>
            {roles.map(r => <option key={r} value={r}>{r}</option>)}
          </Select>
          <Select value={formData.outletId} onChange={(e) => setFormData({ ...formData, outletId: e.target.value })}>
            <option value="">All outlets (administrator / owner / manager)</option>
            {outlets.map(o => <option key={o.id} value={o.id}>{o.name} ({o.code})</option>)}
          </Select>
        </div>
      </Modal>

      <Modal
        open={!!permUser}
        onClose={() => setPermUser(null)}
        title={permUser ? `Permissions — ${permUser.name}` : ""}
        description={permUser ? `Role: ${permUser.role.replace(/_/g, " ").toUpperCase()} — toggle permissions to override role defaults.` : ""}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPermUser(null)}>Cancel</Button>
            <Button onClick={savePerms}>Save Permissions</Button>
          </>
        }
      >
        <div className="flex justify-end mb-3">
          <button onClick={async () => {
            if (!permUser) return;
            try { await api.put(`/users/${permUser.id}`, { permissions: JSON.stringify([]) }); setPermUser(null); fetchUsers(); toast("Reset to role defaults!", "success"); } catch { toast("Failed", "error"); }
          }} className="text-xs text-sales hover:text-sales font-medium">Reset to Role Defaults</button>
        </div>
        <div className="space-y-1 max-h-60 overflow-y-auto">
          {ALL_PERMISSIONS.map((p) => {
            const enabled = permList.includes(p.key);
            return (
              <div key={p.key} className={`flex items-center justify-between gap-4 px-4 py-3 rounded-xl ${enabled ? "bg-sales-light border border-sales/20 dark:bg-sales/20 dark:border-sales/40" : "border border-slate-200 dark:border-slate-700"}`}>
                <span className={`text-sm flex-1 min-w-0 ${enabled ? "text-sales font-medium dark:text-sales" : "text-slate-500"}`}>{p.label}</span>
                <Toggle enabled={enabled} label={p.label} onChange={() => setPermList(enabled ? permList.filter((k) => k !== p.key) : [...permList, p.key])} />
              </div>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}
