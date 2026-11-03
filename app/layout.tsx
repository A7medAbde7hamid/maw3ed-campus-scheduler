import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "مَوعد | تنسيق الجداول الجامعية",
  description: "منصة موحدة لتنسيق قاعات الجداول الجامعية وكشف التعارضات قبل النشر.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ar" dir="rtl"><body>{children}</body></html>;
}
