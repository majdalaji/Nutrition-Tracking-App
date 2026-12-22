/**
 * Supabase SSR session refresh and route-protection helper for Next.js 16 `proxy.ts`.
 *
 * Refreshes expired auth tokens on every matched request, propagates updated
 * cookies and anti-caching headers to both the downstream request and HTTP
 * response, and redirects unauthenticated page navigations to `/login`.
 *
 * API routes (`/api/*`) are intentionally excluded from redirects so route
 * handlers such as `POST /api/analyze-food` can return proper HTTP `401` JSON.
 */

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { getSupabaseConfig, isSupabaseConfigured } from "@/lib/supabase/config";

/**
 * Copies Supabase-refreshed cookies and anti-caching headers onto a redirect
 * or replacement response so tokens never desynchronize between browser and server.
 */
function copyResponseAuthState(
  source: NextResponse,
  target: NextResponse
): NextResponse {
  source.cookies.getAll().forEach((cookie) => {
    target.cookies.set(cookie);
  });

  for (const header of ["cache-control", "expires", "pragma"]) {
    const value = source.headers.get(header);
    if (value) {
      target.headers.set(header, value);
    }
  }

  return target;
}

/**
 * Refreshes the Supabase session cookie and enforces authentication redirects
 * for protected application pages.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const pathname = request.nextUrl.pathname;
  if (pathname === "/auth/signout") {
    return NextResponse.next({ request });
  }
  const isApiPath = pathname.startsWith("/api/");
  const isAuthPath = pathname === "/login" || pathname.startsWith("/auth");
  const isPublicPath = isApiPath || isAuthPath;

  if (!isSupabaseConfigured()) {
    if (isPublicPath) {
      return NextResponse.next({ request });
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("error", "config");
    return NextResponse.redirect(loginUrl);
  }

  let supabaseResponse = NextResponse.next({ request });
  const { url, anonKey } = getSupabaseConfig();

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });

        supabaseResponse = NextResponse.next({ request });

        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });

        Object.entries(headers).forEach(([key, value]) => {
          supabaseResponse.headers.set(key, value);
        });
      },
    },
  });

  // Always verify session validity on the server via `getUser()`.
  // Avoid placing logic between `createServerClient` and this call to prevent
  // subtle token-refresh desynchronization issues.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && !isPublicPath) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    if (pathname !== "/") {
      loginUrl.searchParams.set(
        "next",
        `${pathname}${request.nextUrl.search}`
      );
    }
    return copyResponseAuthState(
      supabaseResponse,
      NextResponse.redirect(loginUrl)
    );
  }

  if (user && pathname === "/login") {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = "/";
    homeUrl.search = "";
    return copyResponseAuthState(
      supabaseResponse,
      NextResponse.redirect(homeUrl)
    );
  }

  return supabaseResponse;
}
