import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** UC-04: the link in the verification email lands here. A good link signs the person in and starts their profile. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const supabase = await createClient();

  let ok = false;
  if (code) ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && type) ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;

  // A password reset link goes on to "set a new password"; only known pages are allowed here.
  const reset = url.searchParams.get("next") === "/reset-password" || type === "recovery";
  const to = ok ? (reset ? "/reset-password" : "/onboarding") : reset ? "/forgot-password?link=expired" : "/login?link=expired";

  // Go back to the same address the person used (the dev server reports every request as "localhost").
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return NextResponse.redirect(`${proto}://${host}${to}`);
}
