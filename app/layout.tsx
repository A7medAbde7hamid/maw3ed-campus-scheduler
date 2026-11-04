import type { Metadata } from "next";
import { Cairo } from "next/font/google";
import PwaClient from "@/components/pwa-client";
import "./globals.css";

const cairo = Cairo({ subsets: ["arabic", "latin"], weight: ["400", "500", "600", "700"], display: "swap", variable: "--font-cairo" });

export const metadata: Metadata = {
  title: "مَوعد | كلية حلوان التكنولوجية الدولية",
  description: "تنسيق الجداول الجامعية وكشف تعارضات القاعات في كلية حلوان التكنولوجية الدولية.",
  applicationName: "مَوعد",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "مَوعد" },
  formatDetection: { telephone: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ar" dir="rtl"><body className={`${cairo.variable} ${cairo.className}`}><PwaClient/>{children}</body></html>;
}

