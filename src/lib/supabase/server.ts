/**
 * Server-side Supabase client helper using `@supabase/ssr`.
 *
 * Creates a fresh request-scoped client bound to Next.js `cookies()` for use
 * inside Server Components, Route Handlers, and Server Actions.
 */

import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

import { getSupabaseConfig } from "@/lib/supabase/config";

/**
 * Instantiates a per-request Supabase server client hydrated from incoming cookies.
 *
 * In Server Components, `cookieStore.set` throws because response headers are
 * read-only; that error is safely ignored because `src/proxy.ts` refreshes and
 * persists auth session cookies on every request.
 */
export async function createClient(): Promise<SupabaseClient> {
  const { url, anonKey } = getSupabaseConfig();
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component where mutating cookies is disallowed;
          // session cookie refreshes are handled by `src/proxy.ts`.
        }
      },
    },
  });
}
