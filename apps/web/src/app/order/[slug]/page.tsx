"use client";

import { useEffect, useState } from "react";
import {useParams} from "next/navigation";
import { Bike } from "lucide-react";
import { Button, Card, Input, LoadingText, Textarea } from "@/components/ui";

type Category = { id: string; name: string };
type Product = { id: string; name: string; sellingPrice: number; description?: string; image?: string; categoryId?: string };

type CartItem = { product: Product; quantity: number };

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

async function publicFetch<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${endpoint}`, {
    headers: { "Content-Type": "application/json", ...options?.headers },
    ...options,
  });
  if (!res.ok) { const err = await res.json().catch(() => ({ message: res.statusText })); throw new Error(err.message || "API Error"); }
  return res.json();
}

export default function DeliveryOrderPage() {
  const params = useParams();
  const slug = params.slug as string;

  const [tenantName, setTenantName] = useState("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    publicFetch<{ tenant: { name: string }; categories: Category[]; products: Product[] }>(`/public/tenant/${slug}/menu`)
      .then((data) => {
        setTenantName(data.tenant.name);
        setCategories(data.categories);
        setProducts(data.products);
        if (data.categories.length > 0) setActiveCategory(data.categories[0].id);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [slug]);

  const filtered = (activeCategory ? products.filter((p) => p.categoryId === activeCategory) : products).filter((p) =>
    !searchInput || p.name.toLowerCase().includes(searchInput.toLowerCase())
  );

  const addToCart = (product: Product) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      return existing ? prev.map((c) => c.product.id === product.id ? { ...c, quantity: c.quantity + 1 } : c) : [...prev, { product, quantity: 1 }];
    });
  };

  const updateQty = (productId: string, delta: number) => {
    setCart((prev) => prev.map((c) => c.product.id === productId ? { ...c, quantity: Math.max(0, c.quantity + delta) } : c).filter((c) => c.quantity > 0));
  };

  const totalItems = cart.reduce((s, c) => s + c.quantity, 0);
  const subtotal = cart.reduce((s, c) => s + c.product.sellingPrice * c.quantity, 0);
  const deliveryFee = Math.max(10, subtotal * 0.05);
  const total = subtotal + deliveryFee;

  const handleSubmit = async () => {
    if (cart.length === 0 || !customerName || !phone || !address) return;
    setSubmitting(true);
    try {
      await publicFetch("/public/delivery-orders", {
        method: "POST",
        body: JSON.stringify({ tenantSlug: slug, items: cart.map((c) => ({ productId: c.product.id, quantity: c.quantity })), customerName, phone, address, note: note || undefined }),
      });
      setSubmitted(true);
      setCart([]);
      setCustomerName(""); setPhone(""); setAddress(""); setNote("");
    } catch (err: any) { setError(err.message || "Failed to place order"); }
    finally { setSubmitting(false); }
  };

  if (loading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><LoadingText label="Loading menu..." /></div>;

  if (submitted) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
      <Card className="max-w-md w-full text-center p-8">
        <div className="text-5xl mb-4 flex justify-center"><Bike className="w-12 h-12 text-sales" /></div>
        <h2 className="text-2xl font-bold text-slate-800 mb-2">Order Placed!</h2>
        <p className="text-slate-500 mb-6">Your delivery order has been received. We&apos;ll prepare it shortly.</p>
        <Button onClick={() => setSubmitted(false)}>Order Again</Button>
      </Card>
    </div>
  );

  const hasValidDetails = customerName && phone && address;

  return (
    <div className="min-h-screen bg-slate-50 pb-32">
      <header className="bg-sales text-white p-6 shadow-lg">
        <h1 className="text-2xl font-bold">{tenantName || slug}</h1>
        <p className="text-white/85 text-sm mt-1">Delivery Order</p>
      </header>

      {error && <div className="bg-red-100 text-red-700 p-4 text-center text-sm">{error}</div>}

      {/* Search */}
      <div className="px-4 pt-3 bg-white sticky top-0 z-10 shadow-sm">
        <Input type="text" placeholder="Search menu items..." value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)} />
      </div>

      <div className="sticky bg-white z-10 shadow-sm overflow-x-auto scrollbar-hide" style={{ top: "52px" }}>
        <div className="flex gap-2 p-4 whitespace-nowrap">
          {categories.map((cat) => (
            <button key={cat.id} onClick={() => setActiveCategory(cat.id)}
              className={`px-5 py-2 rounded-full text-sm font-medium transition ${activeCategory === cat.id ? "bg-sales text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-4xl mx-auto p-4">
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {filtered.map((product) => (
            <div key={product.id} className="bg-white rounded-2xl card-shadow p-4 flex flex-col">
              {product.image && <img src={product.image} alt={product.name} className="w-full h-32 object-cover rounded-xl mb-3" />}
              <div className="flex-1">
                <h3 className="font-semibold text-slate-800">{product.name}</h3>
                {product.description && <p className="text-xs text-slate-400 mt-1 line-clamp-2">{product.description}</p>}
              </div>
              <div className="flex items-center justify-between mt-3">
                <span className="text-lg font-bold text-sales">MVR {product.sellingPrice.toFixed(2)}</span>
                <Button onClick={() => addToCart(product)} size="sm">Add</Button>
              </div>
            </div>
          ))}
        </div>
        {filtered.length === 0 && <p className="text-center text-slate-400 py-20">No items in this category.</p>}
      </div>

      {/* Cart & Checkout */}
      {totalItems > 0 && (
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t shadow-2xl max-h-[80vh] overflow-auto">
          <div className="p-4 border-b max-h-52 overflow-auto">
            {cart.map((item) => (
              <div key={item.product.id} className="flex items-center justify-between py-2">
                <span className="text-sm font-medium text-slate-700 flex-1">{item.product.name}</span>
                <div className="flex items-center gap-3">
                  <button onClick={() => updateQty(item.product.id, -1)} className="w-7 h-7 rounded-full bg-slate-100 text-slate-600 font-bold text-sm hover:bg-slate-200 transition">-</button>
                  <span className="text-sm font-semibold w-5 text-center">{item.quantity}</span>
                  <button onClick={() => updateQty(item.product.id, 1)} className="w-7 h-7 rounded-full bg-sales-light text-sales font-bold text-sm hover:bg-sales/15 transition">+</button>
                  <span className="text-sm font-semibold text-slate-600 w-20 text-right">MVR {(item.product.sellingPrice * item.quantity).toFixed(2)}</span>
                </div>
              </div>
            ))}
          </div>
          <div className="p-4 space-y-2">
            <Input placeholder="Your name *" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
            <Input placeholder="Phone number *" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <Textarea placeholder="Delivery address *" value={address} onChange={(e) => setAddress(e.target.value)} rows={2} />
            <Input placeholder="Special instructions (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="flex items-center justify-between pt-2 border-t text-sm">
              <div className="text-slate-500">
                <p>Subtotal: MVR {subtotal.toFixed(2)}</p>
                <p>Delivery fee: MVR {deliveryFee.toFixed(2)}</p>
              </div>
              <div className="text-right">
                <p className="text-lg font-bold">MVR {total.toFixed(2)}</p>
              </div>
            </div>
            <Button onClick={handleSubmit} loading={submitting} disabled={!hasValidDetails || cart.length === 0}
              className="w-full text-base" size="lg">
              {submitting ? "Placing Order..." : "Place Delivery Order"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
