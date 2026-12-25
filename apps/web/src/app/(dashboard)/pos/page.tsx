"use client";

import { useEffect, useState } from "react";
import {useRouter} from "next/navigation";
import { cachedGet } from "@/lib/api";
import {posModeFromBusinessMode, POS_MODE_ROUTE} from "@/lib/pos/posMode";
import {LoadingText} from "@/components/ui";

export default function POSRedirect() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    cachedGet<any>("/settings")
      .then((s) => {
        router.replace(POS_MODE_ROUTE[posModeFromBusinessMode(s.businessMode)]);
      })
      .catch(() => {
        router.replace(POS_MODE_ROUTE.retail);
      })
      .finally(() => setLoading(false));
  }, [router]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-140px)]">
        <LoadingText label="Loading POS..." />
      </div>
    );
  }

  return null;
}
