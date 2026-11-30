"use client";

import { useEffect, useState } from "react";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

export default function PwaClient() {
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);

  useEffect(() => {
    if ("serviceWorker" in navigator && window.location.protocol === "https:") {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    }
    const capture = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPrompt);
    };
    window.addEventListener("beforeinstallprompt", capture);
    return () => window.removeEventListener("beforeinstallprompt", capture);
  }, []);

  useEffect(() => { document.body.style.paddingBottom = installPrompt ? "76px" : ""; return () => { document.body.style.paddingBottom = ""; }; }, [installPrompt]);
  if (!installPrompt) return null;
  return <button
    type="button"
    onClick={async () => {
      await installPrompt.prompt();
      await installPrompt.userChoice;
      setInstallPrompt(null);
    }}
    style={{ position: "fixed", zIndex: 1000, insetInlineEnd: 16, bottom: 16, border: 0, borderRadius: 999, padding: "11px 16px", background: "#315f57", color: "#fff", font: "inherit", fontSize: 13, fontWeight: 700, boxShadow: "0 8px 24px #173d3226", cursor: "pointer" }}
  >تثبيت تطبيق مَوعد</button>;
}

