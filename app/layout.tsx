import type { Metadata } from "next";
import localFont from "next/font/local";
import PwaClient from "@/components/pwa-client";
import "./globals.css";

// The Cairo font ships with the app (brief INF-01): the build used to download it
// from Google, which made the build depend on the network and on Google staying up.
// One variable file covers Arabic and Latin, weights 200-1000.
const cairo = localFont({ src: "./fonts/cairo-variable.woff2", weight: "200 1000", display: "swap", variable: "--font-cairo" });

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

