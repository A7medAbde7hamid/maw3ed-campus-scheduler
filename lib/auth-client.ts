"use client";

import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { CampusUser } from "@/lib/auth";

type SessionState = { data: { user: CampusUser } | null; isPending: boolean };

async function loadAccount(): Promise<CampusUser | null> {
  const { data: { user }, error } = await supabaseBrowser.auth.getUser();
  if (error || !user) return null;
  const response = await fetch("/api/session", { cache: "no-store" });
  if (!response.ok) return null;
  const result = await response.json();
  return result.user as CampusUser;
}

async function bootstrapIfNeeded() {
  const status = await fetch("/api/setup-status", { cache: "no-store" }).then((r) => r.json()).catch(() => null);
  if (!status) return null;
  if (!status.initialized) {
    const created = await fetch("/api/bootstrap", { method: "POST" });
    if (!created.ok) return null;
  }
  const response = await fetch("/api/session", { cache: "no-store" });
  return response.ok ? response.json() : null;
}

export const authClient = {
  useSession(): SessionState {
    const [state, setState] = useState<SessionState>({ data: null, isPending: true });
    useEffect(() => {
      let active = true;
      const refresh = async () => {
        const account = await loadAccount();
        if (active) setState({ data: account ? { user: account } : null, isPending: false });
      };
      void refresh();
      const { data: { subscription } } = supabaseBrowser.auth.onAuthStateChange(() => {
        window.setTimeout(() => { if (active) void refresh(); }, 0);
      });
      return () => { active = false; subscription.unsubscribe(); };
    }, []);
    return state;
  },
  signIn: {
    async email({ email, password }: { email: string; password: string }) {
      const result = await supabaseBrowser.auth.signInWithPassword({ email, password });
      if (result.error) return { error: result.error, data: null };
      let profile = await bootstrapIfNeeded();
      if (!profile) {
        const response = await fetch("/api/session", { cache: "no-store" });
        if (response.ok) profile = await response.json();
      }
      if (!profile?.user) {
        await supabaseBrowser.auth.signOut();
        return { error: { message: "الحساب لم يُربط بصلاحية في نظام الكلية." }, data: null };
      }
      return { error: null, data: { user: profile.user } };
    },
  },
  async signOut() { return supabaseBrowser.auth.signOut(); },
  async signUpFirstAdmin({ name, email, password }: { name: string; email: string; password: string }) {
    // Who may create the first administrator is decided by the server
    // (INITIAL_ADMIN_EMAIL in the function's secrets), so no address is baked
    // into the bundle.
    const check = await fetch("/api/bootstrap/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) })
      .then((response) => response.json())
      .catch(() => null);
    if (!check?.allowed) {
      return { error: { message: check?.error ?? "هذا البريد غير مخول بإنشاء مسؤول النظام الأول." }, needsConfirmation: false };
    }
    const result = await supabaseBrowser.auth.signUp({
      email,
      password,
      options: { data: { full_name: name.trim() }, emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    if (result.error) return { error: result.error, needsConfirmation: false };
    if (!result.data.session) return { error: null, needsConfirmation: true };
    const bootstrap = await fetch("/api/bootstrap", { method: "POST" });
    if (!bootstrap.ok) {
      const body = await bootstrap.json().catch(() => ({}));
      return { error: { message: body.error ?? "تعذر إعداد الحساب الأول." }, needsConfirmation: false };
    }
    return { error: null, needsConfirmation: false };
  },
};

