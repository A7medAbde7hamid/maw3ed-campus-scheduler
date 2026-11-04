import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "مَوعد | بوابة الطالب", short_name: "مَوعد",
    description: "الجدول الدراسي لطلاب كلية حلوان التكنولوجية الدولية.",
    lang: "ar-EG", dir: "rtl", start_url: "/", scope: "/", display: "standalone",
    background_color: "#f3f6f2", theme_color: "#285b50",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }, { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" }],
  };
}
