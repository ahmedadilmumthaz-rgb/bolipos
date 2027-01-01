import type { Metadata, Viewport } from "next";
import "./globals.css";
import {ServiceWorkerRegister} from "./sw-register";
import AuthInit from "@/components/AuthInit";
import {PwaInstallPrompt} from "@/components/PwaInstallPrompt";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://pos.boliflow.com"),
  title: {
    default: "BoliPOS — POS & Business Management",
    template: "%s · BoliPOS",
  },
  description: "BoliPOS — all-in-one point of sale, inventory, purchasing, accounting, delivery and customer management for retail, food & beverage, spa and wholesale businesses.",
  applicationName: "BoliPOS",
  robots: { index: false, follow: false },
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
    shortcut: "/icons/icon-192.png",
  },
  appleWebApp: { capable: true, title: "BoliPOS", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#4A4DF9",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <ServiceWorkerRegister />
        <PwaInstallPrompt />
        <AuthInit>{children}</AuthInit>
      </body>
    </html>
  );
}
