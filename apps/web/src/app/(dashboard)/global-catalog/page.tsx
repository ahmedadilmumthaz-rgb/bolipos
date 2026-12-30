"use client";

import { useEffect, useState } from "react";
import {api, assetUrl} from "@/lib/api";
import Pagination from "@/components/Pagination";
import {
  Button,
  Input,
  Modal,
  TableContainer,
  TableScroll,
  Table,
  THead,
  TBody,
  Tr,
  Th,
  Td,
} from "@/components/ui";

interface GlobalProduct {
  id: string;
  barcode: string;
  name: string;
  brand: string | null;
  category: string | null;
  unit: string | null;
  type: string | null;
  description: string | null;
  imageUrl: string | null;
  tags: string | null;
}

const PAGE_SIZE = 20;

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-2 border-b border-slate-100 dark:border-slate-700 last:border-0">
      <span className="w-40 shrink-0 text-xs text-slate-500 dark:text-slate-400">{label}</span>
      <span className="text-sm text-slate-800 dark:text-slate-200 break-words">{value ?? "—"}</span>
    </div>
  );
}

export default function GlobalCatalogPage() {
  const [products, setProducts] = useState<GlobalProduct[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<GlobalProduct | null>(null);

  const fetchProducts = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    params.set("skip", String((page - 1) * PAGE_SIZE));
    params.set("take", String(PAGE_SIZE));
    api.get<{ data: GlobalProduct[]; total: number }>(`/global-products?${params}`)
      .then((r) => { setProducts(r.data); setTotalCount(r.total); })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchProducts(); }, [search, page]);

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);
  const pageData = products;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Global Product Catalog</h2>
          <p className="text-sm text-slate-500 mt-1 dark:text-slate-400">
            Reference catalogue managed by BoliPOS. While adding a product, enter its barcode and press Lookup to pre-fill descriptive details — prices, tax and stock stay yours to set.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <Input type="text" placeholder="Search by name, barcode, brand, category, unit or tags..." value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="flex-1 min-w-[220px] max-w-md" />
        <span className="text-sm text-slate-400 dark:text-slate-500">{totalCount} products</span>
        <Button variant="secondary" size="sm" className="ml-auto" onClick={fetchProducts} disabled={loading}>
          {loading ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <TableContainer className="responsive-table">
        <TableScroll>
          <Table className="w-full">
            <THead>
              <Tr className="border-b">
                <Th className="p-3 lg:p-4">Barcode</Th>
                <Th className="p-3 lg:p-4">Name</Th>
                <Th className="p-3 lg:p-4">Brand</Th>
                <Th className="p-3 lg:p-4">Category</Th>
                <Th className="p-3 lg:p-4">Unit</Th>
                <Th className="p-3 lg:p-4">Type</Th>
                <Th className="p-3 lg:p-4">Image</Th>
                <Th className="p-3 lg:p-4">Details</Th>
              </Tr>
            </THead>
            <TBody>
              {pageData.map((p) => (
                <Tr key={p.id}>
                  <Td className="p-3 lg:p-4 font-mono text-xs">{p.barcode}</Td>
                  <Td className="p-3 lg:p-4 font-medium">{p.name}</Td>
                  <Td className="p-3 lg:p-4 text-slate-500 dark:text-slate-400 text-sm">{p.brand || "—"}</Td>
                  <Td className="p-3 lg:p-4 text-slate-500 dark:text-slate-400 text-sm">{p.category || "—"}</Td>
                  <Td className="p-3 lg:p-4 text-slate-500 dark:text-slate-400 text-sm">{p.unit || "—"}</Td>
                  <Td className="p-3 lg:p-4 text-slate-500 dark:text-slate-400 text-sm capitalize">{(p.type || "standard").replace("_", " ")}</Td>
                  <Td className="p-3 lg:p-4">
                    {p.imageUrl ? <img src={assetUrl(p.imageUrl)} alt="" className="w-10 h-10 rounded-lg object-cover border" /> : <span className="text-slate-300 text-xs dark:text-slate-600">—</span>}
                  </Td>
                  <Td className="p-3 lg:p-4">
                    <Button variant="ghost" size="xs" className="text-sales hover:text-sales" onClick={() => setViewing(p)}>View</Button>
                  </Td>
                </Tr>
              ))}
              {!loading && pageData.length === 0 && (
                <Tr><Td colSpan={8} className="p-10 text-center text-slate-400 dark:text-slate-500">No global products found.</Td></Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      <Pagination page={page} totalPages={totalPages} onPageChange={setPage} totalItems={totalCount} />

      <Modal
        open={!!viewing}
        onClose={() => setViewing(null)}
        title={viewing ? viewing.name : ""}
        size="md"
        footer={<Button variant="secondary" onClick={() => setViewing(null)}>Close</Button>}
      >
        {viewing && (
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
              Tip: In <strong>Products → Add Product</strong>, enter barcode <span className="font-mono font-semibold">{viewing.barcode}</span> and press <strong>Lookup</strong> to pre-fill the product form with these details.
            </p>
            {viewing.imageUrl && (
              <img src={assetUrl(viewing.imageUrl)} alt="" className="w-full max-h-48 object-contain rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 mb-3" />
            )}
            <div>
              <DetailRow label="Barcode" value={<span className="font-mono">{viewing.barcode}</span>} />
              <DetailRow label="Brand" value={viewing.brand} />
              <DetailRow label="Category" value={viewing.category} />
              <DetailRow label="Unit" value={viewing.unit} />
              <DetailRow label="Product Type" value={<span className="capitalize">{(viewing.type || "standard").replace("_", " ")}</span>} />
              <DetailRow label="Description" value={viewing.description} />
              <DetailRow label="Tags" value={viewing.tags} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
