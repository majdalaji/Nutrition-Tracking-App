/**
 * Next.js 16 Proxy entry point (replaces deprecated `middleware.ts`).
 *
 * Keeps Supabase SSR sessions refreshed across navigations and redirects
 * unauthenticated visitors from protected pages to `/login`.
 */

import type { NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/proxy";

/** Executes Supabase session refresh and page-level auth redirects. */
export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

/**
 * Exclude static assets, image optimizer outputs, and common image extensions
 * so session checks only run on pages and API routes.
 */
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
