"use client";

import type { ReactNode } from "react";

type Props = {
  tone: "loading" | "error";
  message?: string;
  onRetry?: () => void;
  children?: ReactNode;
};

// The single place a page says "I am still loading" or "I could not load".
// Both states keep the page shell visible so the user never sees a blank screen
// and never mistakes a failed request for an empty result.
export default function DataState({ tone, message, onRetry, children }: Props) {
  if (tone === "loading") {
    return (
      <main className="auth-loading" dir="rtl" role="status" aria-live="polite">
        <div>{message ?? "جارٍ تحميل البيانات…"}</div>
      </main>
    );
  }
  return (
    <main className="auth-loading" dir="rtl" role="alert">
      <div>
        {message ?? "تعذر تحميل البيانات من الخادم."}
        <br />
        <button type="button" className="button button-primary" onClick={onRetry} disabled={!onRetry}>
          إعادة المحاولة
        </button>
        {children}
      </div>
    </main>
  );
}
