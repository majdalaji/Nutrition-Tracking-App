import { Suspense } from "react";
import { redirect } from "next/navigation";

import { MacroLensApp } from "@/components/MacroLensApp";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

/**
 * Lightweight skeleton shell streamed while the server verifies the Supabase
 * session cookie inside `<Suspense>` (required with Next.js 16 Cache Components).
 */
function DashboardLoadingShell() {
  return (
    <div className="min-h-screen bg-canvas">
      <div className="border-b border-border bg-canvas/90">
        <div className="mx-auto flex h-15 w-full max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="h-9 w-36 animate-pulse rounded-xl bg-surface-muted" />
          <div className="h-9 w-48 animate-pulse rounded-full bg-surface-muted" />
        </div>
      </div>
      <main className="mx-auto w-full max-w-5xl space-y-4 px-4 pt-6 sm:px-6">
        <div className="h-10 w-56 animate-pulse rounded-xl bg-surface-muted" />
        <div className="h-44 w-full animate-pulse rounded-2xl bg-surface" />
        <div className="h-28 w-full animate-pulse rounded-2xl bg-surface" />
      </main>
    </div>
  );
}

/**
 * Server Component verifying the visitor's Supabase session before mounting
 * the authenticated MacroLens client workspace.
 */
async function AuthenticatedHome() {
  if (!isSupabaseConfigured()) {
    redirect("/login?error=config");
  }

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    redirect("/login");
  }

  return <MacroLensApp userId={user.id} userEmail={user.email ?? ""} />;
}

/**
 * Protected entry page rendering the mobile-first MacroLens nutrition tracker.
 */
export default function HomePage() {
  return (
    <Suspense fallback={<DashboardLoadingShell />}>
      <AuthenticatedHome />
    </Suspense>
  );
}
