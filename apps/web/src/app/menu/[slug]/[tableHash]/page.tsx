"use client";

import { useEffect, useState } from "react";
import {useParams} from "next/navigation";
import { Button, Card, Input, LoadingText, Modal } from "@/components/ui";

type Category = { id: string; name: string };
type Modifier = { id: string; name: string; price: number };
type ModifierGroup = {
  id: string;
  name: string;
  required: boolean;
  maxSelect: number;
  modifiers: Modifier[];
};
type Product = {
  id: string;
  name: string;
  sellingPrice: number;
  description?: string;
  image?: string;
  categoryId?: string;
  modifierGroups: ModifierGroup[];
};

type CartItem = {
  product: Product;
  quantity: number;
  selectedModifiers: { groupId: string; modifiers: Modifier[] }[];
  unitPrice: number;
};

type ModifierSelection = {
  groupId: string;
  modifiers: Modifier[];
};

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

async function publicFetch<T>(
  endpoint: string,
  options?: RequestInit
): Promise<T> {
  const res = await fetch(`${API_BASE}${endpoint}`, {
    headers: { "Content-Type": "application/json", ...options?.headers },
    ...options,
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(error.message || "API Error");
  }
  return res.json();
}

export default function MenuPage() {
  const params = useParams();
  const slug = params.slug as string;
  const tableHash = params.tableHash as string;

  const [tenantName, setTenantName] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [showCart, setShowCart] = useState(false);
  const [searchInput, setSearchInput] = useState("");

  // Modifier modal
  const [modifierModal, setModifierModal] = useState<{
    product: Product;
    selections: ModifierSelection[];
  } | null>(null);

  useEffect(() => {
    publicFetch<{
      tenant: { name: string; slug: string };
      categories: Category[];
      products: Product[];
    }>(`/public/tenant/${slug}/menu`)
      .then((data) => {
        setTenantName(data.tenant.name);
        setCategories(data.categories);
        setProducts(data.products);
        if (data.categories.length > 0) {
          setActiveCategory(data.categories[0].id);
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [slug]);

  const filtered = (activeCategory ? products.filter((p) => p.categoryId === activeCategory) : products).filter((p) =>
    !searchInput || p.name.toLowerCase().includes(searchInput.toLowerCase())
  );

  const handleAddClick = (product: Product) => {
    if (product.modifierGroups && product.modifierGroups.length > 0) {
      setModifierModal({
        product,
        selections: product.modifierGroups.map((g) => ({
          groupId: g.id,
          modifiers: [],
        })),
      });
    } else {
      addToCart(product, []);
    }
  };

  const toggleModifier = (
    groupId: string,
    modifier: Modifier,
    maxSelect: number
  ) => {
    if (!modifierModal) return;
    setModifierModal((prev) => {
      if (!prev) return prev;
      const selections = prev.selections.map((s) => {
        if (s.groupId !== groupId) return s;
        const exists = s.modifiers.find((m) => m.id === modifier.id);
        if (exists) {
          return { ...s, modifiers: s.modifiers.filter((m) => m.id !== modifier.id) };
        }
        if (maxSelect > 0 && s.modifiers.length >= maxSelect) return s;
        return { ...s, modifiers: [...s.modifiers, modifier] };
      });
      return { ...prev, selections };
    });
  };

  const confirmModifiers = () => {
    if (!modifierModal) return;
    const required = modifierModal.product.modifierGroups.filter((g) => g.required);
    for (const group of required) {
      const selection = modifierModal.selections.find(
        (s) => s.groupId === group.id
      );
      if (!selection || selection.modifiers.length === 0) return;
    }
    addToCart(modifierModal.product, modifierModal.selections);
    setModifierModal(null);
  };

  const addToCart = (
    product: Product,
    selectedModifiers: ModifierSelection[]
  ) => {
    const modPrice = selectedModifiers.reduce(
      (sum, s) => sum + s.modifiers.reduce((mSum, m) => mSum + m.price, 0),
      0
    );
    const unitPrice = product.sellingPrice + modPrice;
    setCart((prev) => {
      const existing = prev.find(
        (c) =>
          c.product.id === product.id &&
          JSON.stringify(c.selectedModifiers) ===
            JSON.stringify(selectedModifiers)
      );
      if (existing) {
        return prev.map((c) =>
          c === existing ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [...prev, { product, quantity: 1, selectedModifiers, unitPrice }];
    });
  };

  const updateQty = (index: number, delta: number) => {
    setCart((prev) => {
      const updated = prev
        .map((c, i) =>
          i === index ? { ...c, quantity: Math.max(0, c.quantity + delta) } : c
        )
        .filter((c) => c.quantity > 0);
      return updated;
    });
  };

  const totalItems = cart.reduce((sum, c) => sum + c.quantity, 0);
  const totalPrice = cart.reduce(
    (sum, c) => sum + c.unitPrice * c.quantity,
    0
  );

  const handleSubmit = async () => {
    if (cart.length === 0) return;
    setSubmitting(true);
    try {
      await publicFetch("/public/orders", {
        method: "POST",
        body: JSON.stringify({
          tenantSlug: slug,
          tableHash,
          items: cart.map((c) => ({
            productId: c.product.id,
            quantity: c.quantity,
            modifiers: c.selectedModifiers
              .flatMap((s) => s.modifiers)
              .map((m) => m.name)
              .join(", "),
          })),
          customerName: customerName || undefined,
          note: note || undefined,
        }),
      });
      setSubmitted(true);
      setCart([]);
      setCustomerName("");
      setNote("");
    } catch (err: any) {
      setError(err.message || "Failed to submit order");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading)
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <LoadingText label="Loading menu..." />
      </div>
    );

  if (submitted)
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <Card className="max-w-md w-full text-center p-8">
          <div className="text-5xl mb-4">✅</div>
          <h2 className="text-2xl font-bold text-slate-800 mb-2">
            Order Submitted!
          </h2>
          <p className="text-slate-500 mb-6">
            Your order has been sent to the kitchen. Please wait while we
            prepare your food.
          </p>
          <Button onClick={() => setSubmitted(false)}>
            Order More
          </Button>
        </Card>
      </div>
    );

  return (
    <div className="min-h-screen bg-slate-50 pb-28 md:pb-8">
      <header className="bg-sales text-white p-6 shadow-lg">
        <h1 className="text-2xl font-bold">{tenantName || slug}</h1>
        <p className="text-white/85 text-sm mt-1">Scan & Order</p>
      </header>

      {error && (
        <div className="bg-red-100 text-red-700 p-4 text-center text-sm">
          {error}
        </div>
      )}

      {/* Search */}
      <div className="px-4 pt-3 bg-white sticky top-0 z-10 shadow-sm">
        <Input type="text" placeholder="Search menu items..." value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)} />
      </div>

      <div className="sticky bg-white z-10 shadow-sm overflow-x-auto" style={{ top: "52px" }}>
        <div className="flex gap-2 p-4 whitespace-nowrap">
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setActiveCategory(cat.id)}
              className={`px-5 py-2 rounded-full text-sm font-medium transition ${
                activeCategory === cat.id
                  ? "bg-sales text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-4xl mx-auto p-4">
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {filtered.map((product) => (
            <div
              key={product.id}
              className="bg-white rounded-2xl card-shadow p-4 flex flex-col"
            >
              {product.image && (
                <img
                  src={product.image}
                  alt={product.name}
                  className="w-full h-32 object-cover rounded-xl mb-3"
                />
              )}
              <div className="flex-1">
                <h3 className="font-semibold text-slate-800">
                  {product.name}
                </h3>
                {product.description && (
                  <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                    {product.description}
                  </p>
                )}
              </div>
              <div className="flex items-center justify-between mt-3">
                <span className="text-lg font-bold text-sales">
                  MVR {product.sellingPrice.toFixed(2)}
                </span>
                {cart.find((c) => c.product.id === product.id) ? (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => updateQty(cart.findIndex((c) => c.product.id === product.id), -1)}
                      className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 font-bold hover:bg-slate-200 transition"
                    >
                      -
                    </button>
                    <span className="font-semibold text-sm">
                      {cart
                        .filter((c) => c.product.id === product.id)
                        .reduce((s, c) => s + c.quantity, 0)}
                    </span>
                    <button
                      onClick={() => handleAddClick(product)}
                      className="w-8 h-8 rounded-full bg-sales-light text-sales font-bold hover:bg-sales/15 transition"
                    >
                      +
                    </button>
                  </div>
                ) : (
                  <Button onClick={() => handleAddClick(product)} size="sm">
                    Add
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
        {filtered.length === 0 && (
          <p className="text-center text-slate-400 py-20">
            No items in this category.
          </p>
        )}
      </div>

      {/* Modifier Modal */}
      <Modal
        open={modifierModal !== null}
        onClose={() => setModifierModal(null)}
        title={modifierModal ? `Customize ${modifierModal.product.name}` : undefined}
        size="sm"
        footer={
          <>
            <Button className="flex-1" onClick={confirmModifiers}>
              Add to Order
            </Button>
            <Button variant="secondary" onClick={() => setModifierModal(null)}>
              Cancel
            </Button>
          </>
        }
      >
        {modifierModal && (
          <div className="space-y-4">
            {modifierModal.product.modifierGroups.map((group) => (
              <div key={group.id}>
                <p className="text-sm font-medium text-slate-600 mb-2">
                  {group.name}
                  {group.required && (
                    <span className="text-red-500 ml-1">*</span>
                  )}
                </p>
                <div className="space-y-2">
                  {group.modifiers.map((mod) => {
                    const selected = modifierModal.selections
                      .find((s) => s.groupId === group.id)
                      ?.modifiers.some((m) => m.id === mod.id);
                    return (
                      <button
                        key={mod.id}
                        onClick={() =>
                          toggleModifier(group.id, mod, group.maxSelect)
                        }
                        className={`w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm transition ${
                          selected
                            ? "bg-sales-light text-sales border border-sales/30"
                            : "bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        <span>{mod.name}</span>
                        {mod.price > 0 && (
                          <span className="font-medium">
                            +MVR {mod.price.toFixed(2)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {totalItems > 0 && (
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t shadow-2xl md:static md:border-t-0 md:shadow-none md:bg-transparent">
          {showCart && (
            <div className="p-4 border-b max-h-60 overflow-auto">
              {cart.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between py-2"
                >
                  <div className="flex-1">
                    <span className="text-sm font-medium text-slate-700">
                      {item.product.name}
                    </span>
                    {item.selectedModifiers.some((s) => s.modifiers.length > 0) && (
                      <p className="text-xs text-slate-400">
                        {item.selectedModifiers
                          .flatMap((s) => s.modifiers.map((m) => m.name))
                          .join(", ")}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => updateQty(idx, -1)}
                      className="w-7 h-7 rounded-full bg-slate-100 text-slate-600 font-bold text-sm hover:bg-slate-200 transition"
                    >
                      -
                    </button>
                    <span className="text-sm font-semibold">
                      {item.quantity}
                    </span>
                    <button
                      onClick={() => updateQty(idx, 1)}
                      className="w-7 h-7 rounded-full bg-sales-light text-sales font-bold text-sm hover:bg-sales/15 transition"
                    >
                      +
                    </button>
                    <span className="text-sm font-semibold text-slate-600 w-16 text-right">
                      MVR {(item.unitPrice * item.quantity).toFixed(2)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="p-4">
            <Input
              placeholder="Your name (optional)"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="mb-2"
            />
            <Input
              placeholder="Special instructions (optional)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mb-3"
            />
            <div className="flex items-center gap-4">
              <Button
                onClick={() => setShowCart(!showCart)}
                variant="ghost"
                size="sm"
                className="text-sales"
              >
                {showCart ? "Hide" : "View"} cart ({totalItems})
              </Button>
              <div className="flex-1 text-right font-bold text-lg">
                MVR {totalPrice.toFixed(2)}
              </div>
              <Button
                onClick={handleSubmit}
                loading={submitting}
                disabled={cart.length === 0}
                className="px-8"
              >
                {submitting ? "Submitting..." : "Place Order"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
