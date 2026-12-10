// Supabase client for code that runs on the server (server components, actions, route handlers).
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";

export async function createClient() {
  // Database reads are per user and per request: never prerender them.
  // (The auth library also reads the clock, which is only allowed at request time.)
  await connection();
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Called from a server component: cookies are read-only there.
            // The proxy (src/proxy.ts) refreshes the session instead.
          }
        },
      },
    },
  );
}
