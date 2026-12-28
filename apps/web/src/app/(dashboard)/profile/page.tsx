"use client";

import { useEffect, useState } from "react";
import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import {useAuth} from "@/store/auth";
import { Button, Card, CardBody, Badge, Input, Label } from "@/components/ui";

const ALL_PERMISSION_LABELS: Record<string, string> = {
  can_refund: "Refund Sales",
  can_void: "Void Sales",
  can_discount: "Apply Discounts",
  can_edit_price: "Edit Prices",
  can_view_reports: "View Reports",
  can_adjust_inventory: "Adjust Inventory",
  can_verify_payments: "Verify Payments",
  can_manage_users: "Manage Users",
  can_manage_settings: "Manage Settings",
  can_view_accounting: "View Accounting",
  can_manage_global_catalog: "Manage Global Catalog",
  can_manage_platform: "Manage Platform",
};

export default function ProfilePage() {
  const {toast} = useToast();
  const user = useAuth((s) => s.user);
  const tenant = useAuth((s) => s.tenant);
  const [name, setName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [permissions, setPermissions] = useState<string[]>([]);

  useEffect(() => {
    if (user) {
      setName(user.name);
      if (user.permissions) {
        try { setPermissions(JSON.parse(user.permissions)); } catch {}
      }
    }
  }, [user]);

  const handleSave = async () => {
    if (!name.trim()) { toast("Name is required", "error"); return; }
    if (password) {
      if (!currentPassword) { toast("Enter your current password to change it", "error"); return; }
      if (password.length < 6) { toast("New password must be at least 6 characters", "error"); return; }
      if (password !== confirmPassword) { toast("Passwords do not match", "error"); return; }
    }
    setSaving(true);
    try {
      // Name update — allowed for every role via the self-profile endpoint
      if (name.trim() !== user!.name) {
        await api.put("/auth/profile", { name: name.trim() });
      }
      if (password) {
        await api.post("/auth/change-password", { currentPassword, newPassword: password });
        setCurrentPassword("");
        setPassword("");
        setConfirmPassword("");
      }
      toast("Profile updated!", "success");
      // Refresh the cached user in the store so the header/sidebar reflect the new name
      await useAuth.getState().fetchProfile();
    } catch (e) {
      toast((e as { message?: string })?.message || "Failed to update profile", "error");
    }
    setSaving(false);
  };

  if (!user) return <p className="text-slate-500">Loading...</p>;

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h2 className="page-title">My Profile</h2>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Account Info */}
        <Card>
          <CardBody className="space-y-4">
            <h3 className="font-bold text-sm text-slate-600 uppercase tracking-wider">Account</h3>
            <div>
              <Label className="text-slate-400">Email</Label>
              <p className="text-sm text-slate-800 font-medium">{user.email}</p>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-slate-400">Email Verified</Label>
                <Badge variant={user.emailVerified ? "success" : "warning"}>
                  {user.emailVerified ? "Verified" : "Not verified"}
                </Badge>
              </div>
            </div>
            <div>
              <Label className="text-slate-400">Role</Label>
              <p className="text-sm text-slate-800 font-medium capitalize">{user.role?.replace(/_/g, " ")}</p>
            </div>

            {/* Name Edit */}
            <div>
              <Label className="text-slate-400">Name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>

            {/* Password Change */}
            <hr className="border-slate-100 dark:border-slate-700" />
            <p className="text-sm font-medium text-slate-600">Change Password</p>
            <div>
              <Label className="text-slate-400">Current Password</Label>
              <Input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Your current password" autoComplete="current-password" />
            </div>
            <div>
              <Label className="text-slate-400">New Password</Label>
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Leave blank to keep current" autoComplete="new-password" />
            </div>
            <div>
              <Label className="text-slate-400">Confirm Password</Label>
              <Input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Repeat new password" autoComplete="new-password" />
            </div>
            <Button onClick={handleSave} loading={saving} className="w-full" size="sm">
              {saving ? "Saving..." : "Save Profile"}
            </Button>
          </CardBody>
        </Card>

        {/* Store Info & Permissions */}
        <div className="space-y-6">
          {/* Store Info */}
          <Card>
            <CardBody className="space-y-3">
              <h3 className="font-bold text-sm text-slate-600 uppercase tracking-wider">Store</h3>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <Label className="text-slate-400">Name</Label>
                  <p className="text-slate-800 font-medium">{tenant?.name || "—"}</p>
                </div>
                <div>
                  <Label className="text-slate-400">Store ID</Label>
                  <p className="text-slate-800 font-mono font-medium">{tenant?.storeId || "—"}</p>
                </div>
                <div>
                  <Label className="text-slate-400">Slug</Label>
                  <p className="text-slate-800 font-mono text-xs">{tenant?.slug || "—"}</p>
                </div>
                <div>
                  <Label className="text-slate-400">Plan</Label>
                  <p className="text-slate-800 font-medium capitalize">{tenant?.plan || "—"}</p>
                </div>
              </div>
            </CardBody>
          </Card>

          {/* Permissions */}
          <Card>
            <CardBody className="space-y-3">
              <h3 className="font-bold text-sm text-slate-600 uppercase tracking-wider">Permissions</h3>
              {permissions.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {permissions.map((p) => (
                    <Badge key={p} variant="primary">
                      {ALL_PERMISSION_LABELS[p] || p}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-400">No specific permissions assigned. Role defaults apply.</p>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
