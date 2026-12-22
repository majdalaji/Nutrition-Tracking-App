import type { Metadata } from "next";
import { Suspense } from "react";
import { Camera, Leaf, ScanBarcode, ShieldCheck } from "lucide-react";

import { AuthForm } from "@/components/AuthForm";

export const metadata: Metadata = {
  title: "Sign In — MacroLens",
  description:
    "Sign in or create an account to sync your meals, daily macro targets, and saved favorites securely with Supabase.",
};

/** Fallback skeleton displayed briefly while query params hydrate inside Suspense. */
function AuthFormFallback() {
  return (
    <div className="card-surface w-full rounded-3xl p-6 sm:p-7">
      <div className="mb-6 h-12 animate-pulse rounded-xl bg-surface-muted" />
      <div className="space-y-4">
        <div className="h-11 animate-pulse rounded-xl bg-surface-muted" />
        <div className="h-11 animate-pulse rounded-xl bg-surface-muted" />
        <div className="h-11 animate-pulse rounded-xl bg-emerald-soft" />
      </div>
    </div>
  );
}

/**
 * Login / Sign Up route rendered for unauthenticated visitors.
 * Wraps {@link AuthForm} in `<Suspense>` to satisfy Next.js 16 Cache Components
 * requirements when reading `useSearchParams()`.
 */
export default function LoginPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-10 sm:px-6">
      <div className="w-full max-w-md space-y-6">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald text-white shadow-sm">
            <Leaf className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
            MacroLens
          </h1>
          <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-ink-secondary">
            Hybrid barcode scanning and AI food photo tracking, synced securely to
            your account.
          </p>
        </div>

        {/* Auth Card */}
        <Suspense fallback={<AuthFormFallback />}>
          <AuthForm />
        </Suspense>

        {/* Quiet Capability Summary */}
        <div className="grid grid-cols-3 gap-2 pt-1 text-center">
          <div className="rounded-xl bg-surface-muted/70 px-2.5 py-2.5">
            <ScanBarcode className="mx-auto h-4 w-4 text-emerald" />
            <p className="mt-1 text-[11px] font-semibold text-ink-secondary">
              Barcode Lookup
            </p>
          </div>
          <div className="rounded-xl bg-surface-muted/70 px-2.5 py-2.5">
            <Camera className="mx-auto h-4 w-4 text-carbs" />
            <p className="mt-1 text-[11px] font-semibold text-ink-secondary">
              AI Photo Math
            </p>
          </div>
          <div className="rounded-xl bg-surface-muted/70 px-2.5 py-2.5">
            <ShieldCheck className="mx-auto h-4 w-4 text-fat" />
            <p className="mt-1 text-[11px] font-semibold text-ink-secondary">
              Private RLS Sync
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
