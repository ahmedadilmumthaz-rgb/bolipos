"use client";

import FeatureGate from "@/components/FeatureGate";

import { useEffect, useState } from "react";
import {Smartphone} from "lucide-react";

import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import {
  Button,
  Card,
  CardBody,
  Badge,
  statusVariant,
  EmptyState,
} from "@/components/ui";

interface QROrder {
  id: string;
  tableName: string;
  items: { name: string; qty: number; price: number }[];
  total: number;
  status: string;
  note?: string;
  createdAt: string;
}

function QROrdersPageInner() {
  const {toast} = useToast();
  const [orders, setOrders] = useState<QROrder[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<QROrder[]>("/orders/qr")
      .then(setOrders)
      .finally(() => setLoading(false));
  }, []);

  const updateStatus = async (id: string, status: string) => {
    try {
      await api.put(`/orders/qr/${id}/status`, {status});
      setOrders((prev) =>
        prev.map((o) => (o.id === id ? { ...o, status } : o))
      );
      toast(`Order ${status}`, "success");
    } catch {
      toast("Failed to update order", "error");
    }
  };

  if (loading)
    return <p className="text-slate-500 dark:text-slate-400">Loading QR orders...</p>;

  const grouped = {
    pending: orders.filter((o) => o.status === "pending"),
    confirmed: orders.filter((o) => o.status === "confirmed"),
    preparing: orders.filter((o) => o.status === "preparing"),
    served: orders.filter((o) => o.status === "served"),
  };

  return (
    <div>
      <h2 className="page-title mb-6">QR Orders</h2>

      {orders.length === 0 ? (
        <EmptyState
          icon={<Smartphone className="w-8 h-8" />}
          title="No QR orders yet"
          description="Orders from the public menu will appear here"
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {orders.map((order) => (
            <Card key={order.id}>
              <CardBody className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-bold">{order.tableName}</h3>
                    <p className="text-xs text-slate-400 dark:text-slate-500">
                      {new Date(order.createdAt).toLocaleTimeString()}
                    </p>
                  </div>
                  <Badge variant={statusVariant(order.status)}>
                    {order.status}
                  </Badge>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-700 text-sm">
                  {order.items.map((item, i) => (
                    <div key={i} className="flex justify-between py-1.5">
                      <span>
                        {item.name} x{item.qty}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        MVR {item.price}
                      </span>
                    </div>
                  ))}
                </div>

                {order.note && (
                  <p className="text-xs text-slate-400 bg-slate-50 dark:bg-slate-700/50 dark:text-slate-500 rounded-xl p-2">
                    Note: {order.note}
                  </p>
                )}

                <div className="flex justify-between font-bold border-t border-slate-100 dark:border-slate-700 pt-3">
                  <span>Total</span>
                  <span>MVR {order.total.toFixed(2)}</span>
                </div>

                <div className="flex gap-2 pt-1">
                  {order.status === "pending" && (
                    <>
                      <Button
                        onClick={() => updateStatus(order.id, "confirmed")}
                        size="sm"
                        className="flex-1 bg-sales text-white hover:bg-sales/90"
                      >
                        Confirm
                      </Button>
                      <Button
                        onClick={() => updateStatus(order.id, "cancelled")}
                        variant="secondary"
                        size="sm"
                        className="flex-1"
                      >
                        Cancel
                      </Button>
                    </>
                  )}
                  {order.status === "confirmed" && (
                    <Button
                      onClick={() => updateStatus(order.id, "preparing")}
                      size="sm"
                      className="w-full bg-kitchen text-white hover:bg-kitchen/90"
                    >
                      Start Preparing
                    </Button>
                  )}
                  {order.status === "preparing" && (
                    <Button
                      onClick={() => updateStatus(order.id, "served")}
                      variant="success"
                      size="sm"
                      className="w-full"
                    >
                      Mark Served
                    </Button>
                  )}
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export default function QROrdersPage() {
  return <FeatureGate route="/qr-orders"><QROrdersPageInner /></FeatureGate>;
}
