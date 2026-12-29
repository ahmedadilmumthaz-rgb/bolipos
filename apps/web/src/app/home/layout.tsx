import type { Metadata } from "next";

const title = "BoliPOS — POS, Inventory & Business Management";
const description =
  "One platform for point of sale, inventory, purchasing, accounting, delivery and customer management — built for retail shops, restaurants, cafes, spas, wholesalers and service businesses.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/home" },
  robots: { index: true, follow: true },
  openGraph: {
    title,
    description,
    url: "/home",
    siteName: "BoliPOS",
    type: "website",
    images: [{ url: "/icons/icon-512.png", width: 512, height: 512, alt: "BoliPOS" }],
  },
  twitter: {
    card: "summary",
    title,
    description,
    images: ["/icons/icon-512.png"],
  },
};

export default function HomeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
