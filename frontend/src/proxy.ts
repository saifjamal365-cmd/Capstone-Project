// Runs before each page request. Keeps the user's login session fresh.
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let response = NextResponse.next({ request });
  if (!url || !key) return response; // not configured yet (first local run)

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // refreshes the session cookie if needed
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Everything except the welcome and sign-in pages needs a signed-in member.
  const path = request.nextUrl.pathname;
  const isAuthPage = path === "/login" || path === "/signup";
  if (path.startsWith("/auth/")) return response; // the email confirmation link
  if (path === "/forgot-password") return response; // open whether signed in or not
  // The main address is the front door: visitors see the welcome page there, members see their home feed.
  if (!user && path === "/") return rewriteKeepingCookies(request, response, "/welcome");
  if (path === "/welcome") return redirectKeepingCookies(request, response, "/"); // one address for the welcome page
  if (!user && !isAuthPage) return redirectKeepingCookies(request, response, "/login");
  if (user && isAuthPage) return redirectKeepingCookies(request, response, "/");
  return response;
}

/** Shows another page's content while the address bar keeps the address the person typed. */
function rewriteKeepingCookies(request: NextRequest, from: NextResponse, to: string) {
  const res = NextResponse.rewrite(new URL(to, request.url));
  from.cookies.getAll().forEach((c) => res.cookies.set(c));
  return res;
}

function redirectKeepingCookies(request: NextRequest, from: NextResponse, to: string) {
  const res = NextResponse.redirect(new URL(to, request.url));
  from.cookies.getAll().forEach((c) => res.cookies.set(c));
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|.*\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
