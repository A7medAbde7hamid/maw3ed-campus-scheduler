import type { Metadata } from "next";
import PwaClient from "@/components/pwa-client";
import "./style.css";

export const metadata: Metadata = {
  title: "بوابة الطالب | مَوعد",
  description: "الجدول الدراسي لطلاب كلية حلوان التكنولوجية الدولية.",
  applicationName: "مَوعد للطلاب",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "مَوعد" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ar" dir="rtl"><body><PwaClient />{children}</body></html>;
}
