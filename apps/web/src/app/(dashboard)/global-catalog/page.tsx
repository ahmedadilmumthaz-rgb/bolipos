"use client";

import { useEffect, useState } from "react";
import {api} from "@/lib/api";
import Pagination from "@/components/Pagination";
import {
  Input,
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
  imageUrl: string | null;
  description: string | null;
  unit?: string | null;
  type?: string | null;
  sellingPrice?: number | null;
}

const PAGE_SIZE = 20;

export default function GlobalCatalogPage() {
  const [products, setProducts] = useState<GlobalProduct[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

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
            Reference catalogue managed by BoliPOS. While adding a product, enter its barcode and press Lookup to pre-fill the form.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3 mb-4">
        <Input type="text" placeholder="Search by name, barcode, or brand..." value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="flex-1 max-w-md" />
        <span className="text-sm text-slate-400 dark:text-slate-500">{totalCount} products</span>
      </div>

      <TableContainer className="responsive-table">
        <TableScroll>
          <Table className="w-full">
            <THead>
              <Tr className="border-b">
                <Th className="p-3 lg:p-5">Barcode</Th>
                <Th className="p-3 lg:p-5">Name</Th>
                <Th className="p-3 lg:p-5">Brand</Th>
                <Th className="p-3 lg:p-5">Category</Th>
                <Th className="p-3 lg:p-5">Unit</Th>
                <Th className="p-3 lg:p-5">Image</Th>
              </Tr>
            </THead>
            <TBody>
              {pageData.map((p) => (
                <Tr key={p.id}>
                  <Td className="p-3 lg:p-5 font-mono text-xs">{p.barcode}</Td>
                  <Td className="p-3 lg:p-5 font-medium">{p.name}</Td>
                  <Td className="p-3 lg:p-5 text-slate-500 dark:text-slate-400 text-sm">{p.brand || "—"}</Td>
                  <Td className="p-3 lg:p-5 text-slate-500 dark:text-slate-400 text-sm">{p.category || "—"}</Td>
                  <Td className="p-3 lg:p-5 text-slate-500 dark:text-slate-400 text-sm">{p.unit || "—"}</Td>
                  <Td className="p-3 lg:p-5">
                    {p.imageUrl ? <img src={p.imageUrl} alt="" className="w-10 h-10 rounded-lg object-cover border" /> : <span className="text-slate-300 text-xs dark:text-slate-600">—</span>}
                  </Td>
                </Tr>
              ))}
              {!loading && pageData.length === 0 && (
                <Tr><Td colSpan={6} className="p-10 text-center text-slate-400 dark:text-slate-500">No global products found.</Td></Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      <Pagination page={page} totalPages={totalPages} onPageChange={setPage} totalItems={totalCount} />
    </div>
  );
}
