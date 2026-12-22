/**
 * API Route: `POST /auth/signout`
 *
 * Clears Supabase SSR authentication cookies reliably on the server so signing
 * out works even if client-side token revocation or browser locks stall.
 * Defensively expires any remaining `sb-*-auth-token*` cookies and emits
 * anti-caching headers.
 */

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { getSupabaseConfig, isSupabaseConfigured } from "@/lib/supabase/config";

/** Matches Supabase SSR session cookies (including chunked `.0`, `.1`, etc.). */
const SUPABASE_AUTH_COOKIE_RE = /^sb-[^-]+-auth-token(?:\.\d+)?$/;

/**
 * Terminates the local Supabase session cookie on the server response.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const response = NextResponse.json({ ok: true }, { status: 200 });
  response.headers.set(
    "Cache-Control",
    "private, no-cache, no-store, must-revalidate, max-age=0"
  );
  response.headers.set("Expires", "0");
  response.headers.set("Pragma", "no-cache");

  if (isSupabaseConfigured()) {
    try {
      const { url, anonKey } = getSupabaseConfig();
      const supabase = createServerClient(url, anonKey, {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet, headers) {
            cookiesToSet.forEach(({ name, value, options }) => {
              response.cookies.set(name, value, options);
            });
            Object.entries(headers).forEach(([key, value]) => {
              response.headers.set(key, value);
            });
          },
        },
      });

      // Local scope avoids blocking on upstream network revocation before
      // clearing the browser's auth cookies.
      await supabase.auth.signOut({ scope: "local" });
    } catch (error) {
      console.error("[auth/signout] Server signOut error:", error);
    }
  }

  // Defensively expire any remaining Supabase auth token cookies present on the request.
  for (const cookie of request.cookies.getAll()) {
    if (
      SUPABASE_AUTH_COOKIE_RE.test(cookie.name) ||
      cookie.name.includes("-auth-token")
    ) {
      response.cookies.set({
        name: cookie.name,
        value: "",
        path: "/",
        maxAge: 0,
      });
    }
  }

  return response;
}
