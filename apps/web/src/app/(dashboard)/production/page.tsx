"use client";

import FeatureGate from "@/components/FeatureGate";

import { useEffect, useMemo, useState } from "react";
import { Factory } from "lucide-react";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import {
  Button,
  Card,
  CardBody,
  Badge,
  statusVariant,
  Input,
  Select,
  Modal,
  EmptyState,
  Table,
  TableScroll,
  TableContainer,
  THead,
  TBody,
  Tr,
  Th,
  Td,
} from "@/components/ui";

interface Requirement {
  ingredientId: string;
  name: string;
  unit: string;
  stock: number;
  costPrice: number;
  perUnit: number;
}

interface RecipeProduct {
  id: string;
  name: string;
  sku: string | null;
  sellingPrice: number;
  costPrice: number | null;
  stock: number;
  requirements: Requirement[];
  maxProducible: number;
}

interface RunItem {
  id: string;
  ingredientName: string;
  unit: string;
  requiredQty: number;
  stockBefore: number;
  stockAfter: number;
  costPrice: number;
}

interface ProductionRun {
  id: string;
  batchRef: string | null;
  quantity: number;
  status: string;
  notes: string | null;
  createdBy: string | null;
  createdByName?: string | null;
  createdAt: string;
  product: { id: string; name: string; sku: string | null } | null;
  items: RunItem[];
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ProductionPageInner() {
  const [runs, setRuns] = useState<ProductionRun[]>([]);
  const [total, setTotal] = useState(0);
  const [recipeProducts, setRecipeProducts] = useState<RecipeProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [detail, setDetail] = useState<ProductionRun | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    productId: "",
    quantity: 1,
    batchRef: "",
    notes: "",
  });

  const load = () => {
    api.get<{ items: ProductionRun[]; total: number }>("/production").then((r) => {
      setRuns(r.items);
      setTotal(r.total);
    });
  };

  useEffect(() => {
    load();
    api
      .get<RecipeProduct[]>("/production/products")
      .then(setRecipeProducts)
      .finally(() => setLoading(false));
  }, []);

  const selectedProduct = useMemo(
    () => recipeProducts.find((p) => p.id === form.productId) || null,
    [recipeProducts, form.productId]
  );

  const selectedRequirements = useMemo(() => {
    if (!selectedProduct) return [];
    return selectedProduct.requirements.map((r) => ({
      ...r,
      needed: r.perUnit * form.quantity,
      sufficient: r.stock >= r.perUnit * form.quantity,
    }));
  }, [selectedProduct, form.quantity]);

  const openNew = () => {
    setError(null);
    setForm({ productId: recipeProducts[0]?.id || "", quantity: 1, batchRef: "", notes: "" });
    setShowNew(true);
  };

  const handleProduce = async () => {
    if (!form.productId) return;
    setError(null);
    setSubmitting(true);
    try {
      await api.post("/production", {
        productId: form.productId,
        quantity: form.quantity,
        batchRef: form.batchRef || undefined,
        notes: form.notes || undefined,
      });
      setShowNew(false);
      setForm({ productId: "", quantity: 1, batchRef: "", notes: "" });
      load();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || "Failed to produce");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading)
    return <p className="text-slate-500 dark:text-slate-400">Loading production...</p>;

  return (
    <div>
      <div className="page-header">
        <h2 className="page-title">Production</h2>
        <Button onClick={openNew} disabled={recipeProducts.length === 0}>
          + New Production
        </Button>
      </div>

      {recipeProducts.length === 0 && (
        <Card className="mb-6">
          <CardBody className="p-6">
            <p className="text-slate-600 dark:text-slate-300">
              No products have recipes yet. Add ingredients to a recipe on the{" "}
              <a href="/products" className="text-sales font-medium">Products</a> page, then come
              back to run production.
            </p>
          </CardBody>
        </Card>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <Card>
          <CardBody className="p-4">
            <p className="text-xs text-slate-500 uppercase tracking-wide">Total Runs</p>
            <p className="text-2xl font-bold mt-1">{total}</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="p-4">
            <p className="text-xs text-slate-500 uppercase tracking-wide">Produciable Products</p>
            <p className="text-2xl font-bold mt-1">{recipeProducts.length}</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="p-4">
            <p className="text-xs text-slate-500 uppercase tracking-wide">Units Produced</p>
            <p className="text-2xl font-bold mt-1">
              {runs.filter((r) => r.status === "completed").reduce((s, r) => s + r.quantity, 0)}
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="p-4">
            <p className="text-xs text-slate-500 uppercase tracking-wide">Unit Cost (pack)</p>
            <p className="text-md font-bold mt-1">
              {selectedProduct
                ? formatCurrency(
                    selectedProduct.requirements.reduce((s, r) => s + r.costPrice * r.perUnit, 0)
                  )
                : "â€”"}
            </p>
          </CardBody>
        </Card>
      </div>

      <TableContainer>
        <TableScroll>
          <Table className="min-w-[760px]">
            <THead>
              <Tr>
                <Th>Product</Th>
                <Th>Quantity</Th>
                <Th>Batch Ref</Th>
                <Th>Status</Th>
                <Th>Date</Th>
                <Th>Created By</Th>
                <Th>Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {runs.map((r) => (
                <Tr key={r.id}>
                  <Td className="font-medium">{r.product?.name || "â€”"}</Td>
                  <Td>{r.quantity}</Td>
                  <Td className="text-slate-500 dark:text-slate-400">{r.batchRef || "-"}</Td>
                  <Td>
                    <Badge variant={statusVariant(r.status === "completed" ? "active" : "pending")}>
                      {r.status}
                    </Badge>
                  </Td>
                  <Td className="text-slate-500 dark:text-slate-400">{formatDate(r.createdAt)}</Td>
                  <Td className="text-slate-500 dark:text-slate-400">{r.createdByName || "â€”"}</Td>
                  <Td>
                    <Button variant="ghost" size="sm" onClick={() => setDetail(r)}>
                      Details
                    </Button>
                  </Td>
                </Tr>
              ))}
              {runs.length === 0 && (
                <Tr>
                  <Td colSpan={7} className="text-center">
                    <EmptyState
                      icon={<Factory className="w-8 h-8" />}
                      title="No production runs yet"
                      description="Produce product batches from recipes to consume ingredient stock."
                    />
                  </Td>
                </Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      <Modal
        open={showNew}
        onClose={() => setShowNew(false)}
        size="lg"
        title="New Production Run"
        description="Produce units from a recipe. Ingredient stock is consumed and product stock increases."
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowNew(false)}>
              Cancel
            </Button>
            <Button
              variant="success"
              onClick={handleProduce}
              loading={submitting}
              disabled={!selectedProduct || form.quantity <= 0}
            >
              Produce
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium text-slate-600 dark:text-slate-300 mb-1 block">
              Product
            </label>
            <Select
              value={form.productId}
              onChange={(e) => {
                const product = recipeProducts.find((p) => p.id === e.target.value);
                setForm({
                  ...form,
                  productId: e.target.value,
                  quantity: product ? Math.min(1, Math.max(1, product.maxProducible)) : 1,
                });
              }}
            >
              <option value="">Select a product</option>
              {recipeProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.sku ? ` (${p.sku})` : ""}
                </option>
              ))}
            </Select>
          </div>

          {selectedProduct && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="text-sm font-medium text-slate-600 dark:text-slate-300 mb-1 block">
                    Quantity to produce
                  </label>
                  <Input
                    type="number"
                    min={1}
                    value={form.quantity || ""}
                    onChange={(e) =>
                      setForm({ ...form, quantity: Math.max(1, Number(e.target.value)) })
                    }
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-slate-600 dark:text-slate-300 mb-1 block">
                    Max from current stock
                  </label>
                  <p className="h-[var(--input-h)] flex items-center text-sm text-slate-500 dark:text-slate-400">
                    {selectedProduct.maxProducible > 0
                      ? selectedProduct.maxProducible
                      : "0 â€” out of stock"}
                  </p>
                </div>
                <div>
                  <label className="text-sm font-medium text-slate-600 dark:text-slate-300 mb-1 block">
                    Batch Ref
                  </label>
                  <Input
                    placeholder="e.g. BATCH-001"
                    value={form.batchRef}
                    onChange={(e) => setForm({ ...form, batchRef: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="text-sm font-medium text-slate-600 dark:text-slate-300 mb-1 block">
                  Ingredient Usage
                </label>
                <TableContainer>
                  <TableScroll>
                    <Table className="min-w-[520px]">
                      <THead>
                        <Tr>
                          <Th>Ingredient</Th>
                          <Th>Per Unit</Th>
                          <Th>Needed</Th>
                          <Th>Stock</Th>
                          <Th>Covered</Th>
                          <Th>Cost</Th>
                        </Tr>
                      </THead>
                      <TBody>
                        {selectedRequirements.map((r) => (
                          <Tr key={r.ingredientId}>
                            <Td className="font-medium">{r.name}</Td>
                            <Td>
                              {r.perUnit} {r.unit}
                            </Td>
                            <Td>
                              {r.needed.toFixed(2)} {r.unit}
                            </Td>
                            <Td className="text-slate-500 dark:text-slate-400">
                              {r.stock.toFixed(2)} {r.unit}
                            </Td>
                            <Td>
                              <Badge variant={statusVariant(r.sufficient ? "active" : "inactive")}>
                                {r.sufficient ? "Covered" : "Short"}
                              </Badge>
                            </Td>
                            <Td>
                              {formatCurrency(r.costPrice * r.needed)}
                            </Td>
                          </Tr>
                        ))}
                      </TBody>
                    </Table>
                  </TableScroll>
                </TableContainer>
              </div>

              <div>
                <label className="text-sm font-medium text-slate-600 dark:text-slate-300 mb-1 block">
                  Notes
                </label>
                <Input
                  placeholder="Optional notes"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </div>
            </>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        size="md"
        title={`Production Run${detail ? ` â€” ${detail.product?.name || ""}` : ""}`}
        footer={
          <Button variant="secondary" onClick={() => setDetail(null)}>
            Close
          </Button>
        }
      >
        {detail && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-slate-500 dark:text-slate-400">Quantity</p>
                <p className="font-semibold">{detail.quantity}</p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Batch Ref</p>
                <p className="font-semibold">{detail.batchRef || "-"}</p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Status</p>
                <p className="font-semibold capitalize">{detail.status}</p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Date</p>
                <p className="font-semibold">{formatDate(detail.createdAt)}</p>
              </div>
            </div>
            {detail.notes && (
              <p className="text-sm text-slate-600 dark:text-slate-300">Notes: {detail.notes}</p>
            )}
            <div>
              <p className="text-sm font-semibold mb-2">Ingredient Consumption</p>
              <TableContainer>
                <TableScroll>
                  <Table className="min-w-[460px]">
                    <THead>
                      <Tr>
                        <Th>Ingredient</Th>
                        <Th>Consumed</Th>
                        <Th>Before</Th>
                        <Th>After</Th>
                      </Tr>
                    </THead>
                    <TBody>
                      {detail.items.map((i) => (
                        <Tr key={i.id}>
                          <Td className="font-medium">{i.ingredientName}</Td>
                          <Td>
                            {i.requiredQty.toFixed(2)} {i.unit}
                          </Td>
                          <Td className="text-slate-500 dark:text-slate-400">
                            {i.stockBefore.toFixed(2)}
                          </Td>
                          <Td className="text-slate-500 dark:text-slate-400">
                            {i.stockAfter.toFixed(2)}
                          </Td>
                        </Tr>
                      ))}
                    </TBody>
                  </Table>
                </TableScroll>
              </TableContainer>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function ProductionPage() {
  return <FeatureGate route="/production"><ProductionPageInner /></FeatureGate>;
}
