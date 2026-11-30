"use client";

import { useEffect, useState } from "react";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

export default function PwaClient() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  useEffect(() => {
    if ("serviceWorker" in navigator && location.protocol === "https:") {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    }
    const capture = (event: Event) => { event.preventDefault(); setPrompt(event as InstallPrompt); };
    window.addEventListener("beforeinstallprompt", capture);
    return () => window.removeEventListener("beforeinstallprompt", capture);
  }, []);
  useEffect(() => { document.body.style.paddingBottom = prompt ? "76px" : ""; return () => { document.body.style.paddingBottom = ""; }; }, [prompt]);
  if (!prompt) return null;
  return <button type="button" aria-label="تثبيت تطبيق مَوعد" onClick={async () => { await prompt.prompt(); await prompt.userChoice; setPrompt(null); }} style={{ position: "fixed", zIndex: 1000, insetInlineStart: 16, bottom: 16, border: 0, borderRadius: 999, padding: "11px 16px", background: "#285b50", color: "#fff", font: "inherit", fontSize: 13, fontWeight: 700, boxShadow: "0 8px 24px #173d3226", cursor: "pointer" }}>تثبيت بوابة الطالب</button>;
}
