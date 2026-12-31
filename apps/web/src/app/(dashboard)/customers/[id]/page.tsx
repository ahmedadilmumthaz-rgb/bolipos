"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import CustomerView from "@/components/customers/CustomerView";

export default function CustomerDetailPage() {
  const params = useParams();
  const id = params.id as string;

  return (
    <div className="space-y-4">
      <Link href="/customers" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
        &larr; Back to Customers
      </Link>
      <div className="bg-white dark:bg-slate-800 rounded-3xl card-shadow border border-slate-200 dark:border-slate-700 p-6 pb-5">
        <CustomerView customerId={id} />
      </div>
    </div>
  );
}
