"use client";

import FeatureGate from "@/components/FeatureGate";

import { useEffect, useState } from "react";
import {Shirt} from "lucide-react";

import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import { Button, Card, CardBody, Badge, Input, Label, EmptyState, Modal } from "@/components/ui";

interface Waiter {
  id: string;
  name: string;
  email: string;
  phone?: string;
  active: boolean;
  assignedTables: number;
}

function WaitersPageInner() {
  const {toast} = useToast();
  const [waiters, setWaiters] = useState<Waiter[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", phone: "" });

  useEffect(() => {
    api
      .get<Waiter[]>("/waiters")
      .then(setWaiters)
      .finally(() => setLoading(false));
  }, []);

  const toggleActive = async (id: string, active: boolean) => {
    try {
      await api.put(`/waiters/${id}`, { active: !active });
      setWaiters((prev) =>
        prev.map((w) => (w.id === id ? { ...w, active: !active } : w))
      );
      toast(`Waiter ${active ? "deactivated" : "activated"}`, "success");
    } catch {
      toast("Failed to update waiter", "error");
    }
  };

  const handleAdd = async () => {
    if (!form.name || !form.email) return;
    try {
      const created = await api.post<Waiter>("/waiters", form);
      setWaiters([...waiters, created]);
      setShowAdd(false);
      setForm({ name: "", email: "", phone: "" });
      toast("Waiter added!", "success");
    } catch {
      toast("Failed to add waiter", "error");
    }
  };

  if (loading) return <p className="text-slate-500">Loading waiters...</p>;

  return (
    <div className="space-y-6">
      <div className="page-header">
        <h2 className="page-title">Waiters</h2>
        <Button onClick={() => setShowAdd(true)}>+ Add Waiter</Button>
      </div>

      {waiters.length === 0 ? (
        <Card><EmptyState icon={<Shirt className="w-8 h-8" />} title="No waiters yet" /></Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {waiters.map((waiter) => (
            <Card key={waiter.id}>
              <CardBody className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-bold">{waiter.name}</h3>
                    <p className="text-sm text-slate-500">{waiter.email}</p>
                    {waiter.phone && (
                      <p className="text-xs text-slate-400">{waiter.phone}</p>
                    )}
                  </div>
                  <span
                    className={`w-3 h-3 rounded-full ${
                      waiter.active ? "bg-success" : "bg-slate-300 dark:bg-slate-600"
                    }`}
                  />
                </div>

                <div className="flex items-center gap-3 text-sm text-slate-500">
                  <span>{waiter.assignedTables} tables assigned</span>
                </div>

                <Button
                  variant={waiter.active ? "secondary" : "success"}
                  className="w-full"
                  size="sm"
                  onClick={() => toggleActive(waiter.id, waiter.active)}
                >
                  {waiter.active ? "Deactivate" : "Activate"}
                </Button>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title="Add Waiter"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button onClick={handleAdd} disabled={!form.name || !form.email}>Save</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <Label>Name</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <Label>Email</Label>
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div>
            <Label>Phone</Label>
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default function WaitersPage() {
  return <FeatureGate route="/waiters"><WaitersPageInner /></FeatureGate>;
}
