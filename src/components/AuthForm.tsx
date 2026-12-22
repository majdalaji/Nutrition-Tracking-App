"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
} from "lucide-react";

import { createClient } from "@/lib/supabase/client";
import { SupabaseConfigError } from "@/lib/supabase/config";

/** Active authentication mode rendered by {@link AuthForm}. */
type AuthMode = "signin" | "signup";

/** Validates that a post-login redirect target stays strictly same-origin. */
function getSafeNextPath(rawNext: string | null): string {
  if (!rawNext || !rawNext.startsWith("/") || rawNext.startsWith("//")) {
    return "/";
  }
  return rawNext;
}

/** Maps query-string error codes from redirects into user-friendly notices. */
function getInitialErrorFromQuery(code: string | null): string | null {
  if (code === "auth_callback_failed") {
    return "Your confirmation link expired or could not be verified. Please try signing in again.";
  }
  if (code === "config") {
    return "Supabase environment variables are missing. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local.";
  }
  return null;
}

/**
 * Email + password Sign In and Create Account form backed by Supabase Auth.
 *
 * Designed in the MacroLens Warm Editorial Athletic aesthetic with accessible
 * segmented mode switching, inline validation, password visibility toggling,
 * and clean confirmation/error states.
 */
export function AuthForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const safeNext = getSafeNextPath(searchParams.get("next"));
  const queryError = getInitialErrorFromQuery(searchParams.get("error"));

  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(queryError);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    setInfoMessage(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }

    if (mode === "signup" && password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setIsSubmitting(true);

    try {
      const supabase = createClient();

      if (mode === "signin") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });

        if (signInError) {
          setError(signInError.message || "Invalid email or password.");
          return;
        }

        router.replace(safeNext);
        router.refresh();
        return;
      }

      const emailRedirectTo =
        safeNext === "/"
          ? `${window.location.origin}/auth/callback`
          : `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo,
        },
      });

      if (signUpError) {
        setError(signUpError.message || "Could not create your account.");
        return;
      }

      if (data.session) {
        router.replace(safeNext);
        router.refresh();
        return;
      }

      if (
        data.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        setError(
          "An account with this email already exists. Switch to Sign In to access it."
        );
        return;
      }

      setInfoMessage(
        "Check your email inbox to confirm your account, then sign in here to start logging meals."
      );
      setPassword("");
    } catch (err) {
      if (err instanceof SupabaseConfigError) {
        setError(err.message);
      } else {
        setError(
          "Unable to reach Supabase right now. Please check your connection and try again."
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="card-surface animate-enter w-full rounded-3xl p-6 sm:p-7">
      {/* Segmented Sign In / Create Account Switcher */}
      <div
        role="tablist"
        aria-label="Authentication mode"
        className="mb-6 grid grid-cols-2 gap-1 rounded-xl bg-surface-muted p-1"
      >
        <button
          id="auth-tab-signin"
          type="button"
          role="tab"
          aria-selected={mode === "signin"}
          onClick={() => switchMode("signin")}
          className={`h-10 rounded-lg text-xs font-bold transition sm:text-sm ${
            mode === "signin"
              ? "bg-surface text-ink shadow-sm"
              : "text-ink-secondary hover:text-ink"
          }`}
        >
          Sign In
        </button>
        <button
          id="auth-tab-signup"
          type="button"
          role="tab"
          aria-selected={mode === "signup"}
          onClick={() => switchMode("signup")}
          className={`h-10 rounded-lg text-xs font-bold transition sm:text-sm ${
            mode === "signup"
              ? "bg-surface text-ink shadow-sm"
              : "text-ink-secondary hover:text-ink"
          }`}
        >
          Create Account
        </button>
      </div>

      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <label
            htmlFor="auth-email-input"
            className="block text-xs font-bold uppercase tracking-wider text-ink-secondary"
          >
            Email
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              id="auth-email-input"
              type="email"
              name="email"
              autoComplete="email"
              required
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-11 w-full rounded-xl border border-border bg-surface-subtle pl-10 pr-3.5 text-sm font-medium text-ink outline-none transition focus:border-emerald focus:bg-surface focus:ring-2 focus:ring-emerald/15"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="auth-password-input"
            className="block text-xs font-bold uppercase tracking-wider text-ink-secondary"
          >
            Password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              id="auth-password-input"
              type={showPassword ? "text" : "password"}
              name="password"
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              required
              minLength={mode === "signup" ? 6 : undefined}
              placeholder={mode === "signup" ? "At least 6 characters" : "Enter your password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="h-11 w-full rounded-xl border border-border bg-surface-subtle pl-10 pr-11 text-sm font-medium text-ink outline-none transition focus:border-emerald focus:bg-surface focus:ring-2 focus:ring-emerald/15"
            />
            <button
              id="auth-toggle-password"
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted transition hover:bg-surface-muted hover:text-ink"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl bg-danger-soft px-3.5 py-3 text-xs font-medium leading-relaxed text-danger"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {infoMessage && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl bg-emerald-soft px-3.5 py-3 text-xs font-medium leading-relaxed text-emerald"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{infoMessage}</span>
          </div>
        )}

        <button
          id="auth-submit-btn"
          type="submit"
          disabled={isSubmitting}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald px-5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-hover active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {mode === "signin" ? "Signing in…" : "Creating account…"}
            </>
          ) : (
            <>
              <span>{mode === "signin" ? "Sign In" : "Create Account"}</span>
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <p className="mt-5 text-center text-xs leading-relaxed text-ink-muted">
        {mode === "signin" ? "New to MacroLens? " : "Already have an account? "}
        <button
          type="button"
          onClick={() => switchMode(mode === "signin" ? "signup" : "signin")}
          className="font-bold text-emerald hover:underline"
        >
          {mode === "signin" ? "Create a free account" : "Sign in instead"}
        </button>
      </p>
    </div>
  );
}
