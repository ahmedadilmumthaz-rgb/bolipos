import type {Metadata} from "next";

export const metadata: Metadata = {
  title: "BoliPOS POS — Point of Sale for Every Business",
  description: "Modern cloud-based POS system for retail, restaurant, cafe, and wholesale businesses. Multi-tenant, offline-capable, with real-time reporting.",
  openGraph: { title: "BoliPOS POS", description: "Modern cloud-based POS system for every business" },
};

export default function HomeLayout({children}: { children: React.ReactNode }) {
  return <>{children}</>;
}
