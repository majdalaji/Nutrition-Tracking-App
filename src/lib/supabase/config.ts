/**
 * Shared Supabase environment configuration helpers.
 *
 * All reads use **static** `process.env.NEXT_PUBLIC_*` property accesses so
 * Next.js / Turbopack properly inlines public values into client bundles.
 */

/** Public Supabase project configuration required by browser and server clients. */
export interface SupabaseConfig {
  /** Normalized Supabase project base URL (e.g. `https://<project-ref>.supabase.co`). */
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

/** Regex matching accidentally appended Supabase service API path prefixes. */
const SERVICE_PATH_SUFFIX_RE =
  /\/(?:rest|auth|storage|realtime|functions)\/v1(?:\/.*)?$/i;

/**
 * Trims surrounding whitespace and matching accidental single/double quotes
 * from environment variable values (common when pasting `.env` snippets into
 * hosting dashboards).
 */
function stripQuotesAndTrim(raw: string): string {
  const trimmed = raw.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Normalizes a Supabase project URL by removing whitespace, accidental quotes,
 * trailing slashes, and service-specific API path suffixes (such as `/rest/v1`
 * or `/auth/v1` copied from the Supabase Data API settings screen).
 *
 * Leaving `/rest/v1` on `NEXT_PUBLIC_SUPABASE_URL` causes auth requests to hit
 * PostgREST and fail with `Invalid path specified in request URL` (`PGRST125`).
 *
 * Valid base origins and custom reverse-proxy prefixes appearing before the
 * service suffix are preserved intact.
 */
export function normalizeSupabaseUrl(rawUrl: string): string {
  const cleaned = stripQuotesAndTrim(rawUrl);
  if (!cleaned) return "";

  try {
    const parsed = new URL(cleaned);
    const normalizedPath = parsed.pathname
      .replace(SERVICE_PATH_SUFFIX_RE, "")
      .replace(/\/+$/, "");
    return `${parsed.origin}${normalizedPath}`;
  } catch {
    return cleaned
      .replace(/[?#].*$/, "")
      .replace(SERVICE_PATH_SUFFIX_RE, "")
      .replace(/\/+$/, "");
  }
}

/**
 * Reads and validates the public Supabase URL and anon/publishable key.
 * Throws {@link SupabaseConfigError} if either value is unset.
 */
export function getSupabaseConfig(): SupabaseConfig {
  const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
  const anonKey = stripQuotesAndTrim(
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      ""
  );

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
  const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
  const anonKey = stripQuotesAndTrim(
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      ""
  );
  return Boolean(url && anonKey);
}
