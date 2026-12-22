/**
 * Shared Supabase environment configuration helpers.
 *
 * All reads use **static** `process.env.NEXT_PUBLIC_*` property accesses so
 * Next.js / Turbopack properly inlines public values into client bundles.
 */

/** Public Supabase project configuration required by browser and server clients. */
export interface SupabaseConfig {
  /** Supabase project URL (e.g. `https://<project-ref>.supabase.co`). */
  url: string;
  /** Supabase anonymous or publishable public API key. */
  anonKey: string;
}

/**
 * Thrown when Supabase environment variables are missing or empty.
 */
export class SupabaseConfigError extends Error {
  constructor(
    message = "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local."
  ) {
    super(message);
    this.name = "SupabaseConfigError";
  }
}

/**
 * Reads and validates the public Supabase URL and anon/publishable key.
 * Throws {@link SupabaseConfigError} if either value is unset.
 */
export function getSupabaseConfig(): SupabaseConfig {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    "";

  if (!url || !anonKey) {
    throw new SupabaseConfigError();
  }

  return { url, anonKey };
}

/**
 * Returns `true` when both the Supabase URL and anon/publishable key are set.
 * Safe to call in Proxy and Server Components without throwing.
 */
export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    "";
  return Boolean(url && anonKey);
}
