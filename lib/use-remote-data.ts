"use client";

import { useCallback, useEffect, useState } from "react";

// One loading pattern for every page that reads from the campus API:
//   idle    -> not started yet (no session, or waiting for auth)
//   loading -> request in flight, nothing to show
//   error   -> request failed; the page must say so and offer a retry
//   ready   -> data parsed and safe to display
// A page never falls back to demo data on failure: an empty screen and a broken
// screen must never look the same.
//
// `parse` must be a module-level function (stable identity), so the request is
// not repeated on every render.
export type RemoteStatus = "idle" | "loading" | "error" | "ready";

export type RemoteData<T> = {
  status: RemoteStatus;
  data: T | null;
  error: string;
  reload: () => void;
};

export function useRemoteData<T>(url: string | null, parse: (raw: unknown) => T | null): RemoteData<T> {
  const [status, setStatus] = useState<RemoteStatus>(url ? "loading" : "idle");
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    if (!url) {
      setStatus("idle");
      setData(null);
      setError("");
      return;
    }
    let cancelled = false;
    setStatus("loading");
    setError("");
    fetch(url, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const raw = await response.json();
        const parsed = parse(raw);
        if (!parsed) throw new Error("incomplete payload");
        return parsed;
      })
      .then((parsed) => {
        if (cancelled) return;
        setData(parsed);
        setStatus("ready");
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setData(null);
        setError(cause instanceof Error ? cause.message : "unknown");
        setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [url, parse, attempt]);

  return { status, data, error, reload };
}
