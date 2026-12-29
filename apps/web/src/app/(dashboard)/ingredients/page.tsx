"use client";

import FeatureGate from "@/components/FeatureGate";

import { useEffect, useState } from "react";
import {UtensilsCrossed} from "lucide-react";

import {api} from "@/lib/api";
import {
  Button,
  Card,
  CardBody,
  Badge,
  statusVariant,
  Input,
  Select,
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

interface Ingredient {
  id: string;
  name: string;
  sku: string;
  unit: string;
  costPrice: number;
  stock: number;
  lowStockThreshold: number;
  isActive: boolean;
}

const units = ["pcs", "g", "kg", "ml", "l", "oz", "lb", "cup", "tbsp", "tsp"];

function IngredientsPageInner() {
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Ingredient | null>(null);
  const [form, setForm] = useState({
    name: "",
    sku: "",
    unit: "pcs",
    costPrice: 0,
    stock: 0,
    lowStockThreshold: 10,
  });

  useEffect(() => {
    api
      .get<Ingredient[]>("/ingredients")
      .then(setIngredients)
      .finally(() => setLoading(false));
  }, []);

  const resetForm = () =>
    setForm({ name: "", sku: "", unit: "pcs", costPrice: 0, stock: 0, lowStockThreshold: 10 });

  const handleSave = async () => {
    try {
      if (editing) {
        const updated = await api.put<Ingredient>(`/ingredients/${editing.id}`, form);
        setIngredients(ingredients.map((i) => (i.id === editing.id ? updated : i)));
      } else {
        const created = await api.post<Ingredient>("/ingredients", form);
        setIngredients([created, ...ingredients]);
      }
      setShowForm(false);
      setEditing(null);
      resetForm();
    } catch (err) {
      console.error("Failed to save ingredient", err);
    }
  };

  const handleEdit = (ingredient: Ingredient) => {
    setEditing(ingredient);
    setForm({
      name: ingredient.name,
      sku: ingredient.sku || "",
      unit: ingredient.unit,
      costPrice: ingredient.costPrice,
      stock: ingredient.stock,
      lowStockThreshold: ingredient.lowStockThreshold || 10,
    });
    setShowForm(true);
  };

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/ingredients/${id}`);
      setIngredients(ingredients.filter((i) => i.id !== id));
    } catch (err) {
      console.error("Failed to delete ingredient", err);
    }
  };

  if (loading)
    return <p className="text-slate-500 dark:text-slate-400">Loading ingredients...</p>;

  return (
    <div>
      <div className="page-header">
        <h2 className="page-title">Ingredients</h2>
        <Button
          onClick={() => {
            setEditing(null);
            resetForm();
            setShowForm(true);
          }}
        >
          + Add Ingredient
        </Button>
      </div>

      {showForm && (
        <Card className="mb-6">
          <CardBody className="p-6">
            <h3 className="font-bold mb-4">
              {editing ? "Edit Ingredient" : "New Ingredient"}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Input
                placeholder="Name *"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
              <Input
                placeholder="SKU"
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
              />
              <Select
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
              >
                {units.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </Select>
              <Input
                type="number"
                placeholder="Cost Price"
                value={form.costPrice || ""}
                onChange={(e) => setForm({ ...form, costPrice: Number(e.target.value) })}
              />
              <Input
                type="number"
                placeholder="Stock"
                value={form.stock || ""}
                onChange={(e) => setForm({ ...form, stock: Number(e.target.value) })}
              />
              <Input
                type="number"
                placeholder="Low Stock Threshold"
                value={form.lowStockThreshold || ""}
                onChange={(e) =>
                  setForm({ ...form, lowStockThreshold: Number(e.target.value) })
                }
              />
            </div>
            <div className="flex gap-2 mt-4">
              <Button onClick={handleSave}>
                {editing ? "Update" : "Save"}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setShowForm(false);
                  setEditing(null);
                  resetForm();
                }}
              >
                Cancel
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      <TableContainer>
        <TableScroll>
          <Table className="min-w-[700px]">
            <THead>
              <Tr>
                <Th>Name</Th>
                <Th>SKU</Th>
                <Th>Unit</Th>
                <Th>Cost Price</Th>
                <Th>Stock</Th>
                <Th>Status</Th>
                <Th>Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {ingredients.map((i) => (
                <Tr key={i.id}>
                  <Td className="font-medium">{i.name}</Td>
                  <Td className="text-slate-500 dark:text-slate-400">{i.sku || "-"}</Td>
                  <Td className="text-slate-500 dark:text-slate-400">{i.unit}</Td>
                  <Td>MVR {i.costPrice.toFixed(2)}</Td>
                  <Td>
                    <Badge
                      variant={statusVariant(
                        i.stock <= 0
                          ? "out_of_stock"
                          : i.lowStockThreshold && i.stock <= i.lowStockThreshold
                            ? "pending"
                            : "in_stock"
                      )}
                    >
                      {i.stock} {i.unit}
                    </Badge>
                  </Td>
                  <Td>
                    <Badge variant={statusVariant(i.isActive ? "active" : "inactive")}>
                      {i.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </Td>
                  <Td className="space-x-3">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-sales hover:text-sales dark:text-sales dark:hover:text-sales"
                      onClick={() => handleEdit(i)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300"
                      onClick={() => handleDelete(i.id)}
                    >
                      Delete
                    </Button>
                  </Td>
                </Tr>
              ))}
              {ingredients.length === 0 && (
                <Tr>
                  <Td colSpan={7} className="text-center">
                    <EmptyState
                      icon={<UtensilsCrossed className="w-8 h-8" />}
                      title="No ingredients yet"
                      description="Add your first ingredient."
                    />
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

export default function IngredientsPage() {
  return <FeatureGate route="/ingredients"><IngredientsPageInner /></FeatureGate>;
}
