"use client";

import { useEffect, useRef, useState } from "react";

// A small in-app dialog for the two places that used window.prompt (brief UI-03):
// the reason a head returns a schedule, and a new password for an account.
// window.prompt cannot be labelled, styled, validated, or used comfortably on a
// phone, and it blocks the whole page.
type Props = {
  open: boolean;
  title: string;
  label: string;
  hint?: string;
  initialValue?: string;
  maxLength: number;
  minLength?: number;
  multiline?: boolean;
  inputType?: "text" | "password";
  confirmLabel: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (value: string) => void;
};

export default function PromptDialog({ open, title, label, hint, initialValue = "", maxLength, minLength = 1, multiline = false, inputType = "text", confirmLabel, busy = false, onCancel, onConfirm }: Props) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState("");
  const field = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setValue(initialValue);
    setError("");
    const timer = window.setTimeout(() => field.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [open, initialValue]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); onCancel(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;

  function submit() {
    const trimmed = value.trim();
    if (trimmed.length < minLength) { setError(minLength > 1 ? `لازم ${minLength} حرفًا على الأقل.` : "اكتب قيمة أولًا."); return; }
    if (trimmed.length > maxLength) { setError(`الحد الأقصى ${maxLength} حرفًا.`); return; }
    setError("");
    onConfirm(trimmed);
  }

  const fieldStyle: React.CSSProperties = { width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #dfe5df", font: "14px inherit", color: "#26332d", background: "#fff" };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(20,32,27,.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 60 }} onClick={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="prompt-dialog-title" dir="rtl" style={{ background: "#fff", borderRadius: 14, padding: 20, width: "min(100%, 460px)", boxShadow: "0 24px 60px rgba(20,32,27,.25)" }}>
        <h2 id="prompt-dialog-title" style={{ margin: "0 0 6px", fontSize: 17, color: "#1d2a24" }}>{title}</h2>
        {hint && <p style={{ margin: "0 0 12px", fontSize: 12.5, color: "#67736d", lineHeight: 1.7 }}>{hint}</p>}
        <label htmlFor="prompt-dialog-field" style={{ display: "block", fontSize: 12.5, color: "#41504a", margin: "12px 0 6px" }}>{label}</label>
        {multiline ? (
          <textarea
            id="prompt-dialog-field"
            ref={(node) => { field.current = node; }}
            value={value}
            rows={4}
            maxLength={maxLength}
            onChange={(event) => { setValue(event.target.value); setError(""); }}
            style={{ ...fieldStyle, resize: "vertical", lineHeight: 1.7 }}
          />
        ) : (
          <input
            id="prompt-dialog-field"
            ref={(node) => { field.current = node; }}
            type={inputType}
            value={value}
            maxLength={maxLength}
            autoComplete="new-password"
            onChange={(event) => { setValue(event.target.value); setError(""); }}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); submit(); } }}
            style={fieldStyle}
          />
        )}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6, gap: 8 }}>
          <span style={{ fontSize: 11, color: error ? "#b42318" : "#8a978f" }} role={error ? "alert" : undefined}>{error || `${value.trim().length}/${maxLength}`}</span>
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-start", marginTop: 16 }}>
          <button type="button" className="button button-primary" disabled={busy} onClick={submit} style={{ padding: "9px 16px", borderRadius: 8, border: 0, background: "#0f766e", color: "#fff", fontSize: 13, cursor: busy ? "default" : "pointer", opacity: busy ? 0.6 : 1 }}>{busy ? "جارٍ التنفيذ…" : confirmLabel}</button>
          <button type="button" onClick={onCancel} disabled={busy} style={{ padding: "9px 16px", borderRadius: 8, border: "1px solid #dfe5df", background: "#fff", color: "#41504a", fontSize: 13, cursor: "pointer" }}>إلغاء</button>
        </div>
      </div>
    </div>
  );
}
