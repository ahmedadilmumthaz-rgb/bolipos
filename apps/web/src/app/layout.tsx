import type { Metadata, Viewport } from "next";
import "./globals.css";
import {ServiceWorkerRegister} from "./sw-register";
import AuthInit from "@/components/AuthInit";
import {PwaInstallPrompt} from "@/components/PwaInstallPrompt";

export const metadata: Metadata = {
  title: "BoliPOS — Dashboard",
  description: "Restaurant & Retail POS SaaS Platform",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/icons/icon-192.png",
  },
  appleWebApp: { capable: true, title: "BoliPOS", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#4F46E5",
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
