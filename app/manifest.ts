import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "مَوعد | كلية حلوان التكنولوجية الدولية",
    short_name: "مَوعد",
    description: "بوابة الجداول الدراسية لكلية حلوان التكنولوجية الدولية.",
    lang: "ar-EG",
    dir: "rtl",
    start_url: "/login",
    scope: "/",
    display: "standalone",
    background_color: "#f5f7f3",
    theme_color: "#315f57",
    icons: [
      { src: "/maw3ed-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/maw3ed-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}

