/**
 * API Route: `GET /auth/callback`
 *
 * Exchanges Supabase Auth PKCE `code` parameters (or email OTP `token_hash` +
 * `type` confirmations) for cookie-backed sessions, then redirects the user
 * safely back to an internal application route.
 */

import type { EmailOtpType } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

/**
 * Ensures the redirect target is a relative same-origin path (blocks open redirects).
 */
function getSafeNextPath(rawNext: string | null): string {
  if (!rawNext || !rawNext.startsWith("/") || rawNext.startsWith("//")) {
    return "/";
  }
  return rawNext;
}

/**
 * Completes email confirmation and PKCE auth flows redirected from Supabase Auth.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const nextPath = getSafeNextPath(searchParams.get("next"));

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(`${origin}/login?error=config`);
  }

  try {
    const supabase = await createClient();

    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        return NextResponse.redirect(`${origin}${nextPath}`);
      }
    } else if (tokenHash && type) {
      const { error } = await supabase.auth.verifyOtp({
        type,
        token_hash: tokenHash,
      });
      if (!error) {
        return NextResponse.redirect(`${origin}${nextPath}`);
      }
    }
  } catch (error) {
    console.error("[auth/callback] Failed to exchange auth token:", error);
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
