/**
 * Browser-side Supabase client helper using `@supabase/ssr`.
 *
 * `createBrowserClient` manages a singleton browser client backed by cookies
 * so authentication sessions stay synchronized with Next.js Server Components,
 * Route Handlers, and `src/proxy.ts`.
 */

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getSupabaseConfig } from "@/lib/supabase/config";

/**
 * Returns a configured Supabase client for Client Components and browser storage calls.
 */
export function createClient(): SupabaseClient {
  const { url, anonKey } = getSupabaseConfig();
  return createBrowserClient(url, anonKey);
}
