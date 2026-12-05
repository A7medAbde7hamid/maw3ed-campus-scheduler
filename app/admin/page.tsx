"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

// /admin has no screen of its own: send each role to the page it actually uses
// instead of leaving a dead end at the panel root.
export default function AdminIndex() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const role = (session?.user as ({ campusRole?: string } | undefined))?.campusRole;
  useEffect(() => {
    if (isPending) return;
    if (!session) router.replace("/login");
    else if (role === "student") router.replace("/student");
    else router.replace("/admin/buildings");
  }, [isPending, role, router, session]);
  return <main className="auth-loading">جارٍ فتح لوحة الإدارة…</main>;
}
