// Who is signed in, and their HTU NEXTSTEP profile. Server only.
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { MyProfile, PrivateFields } from "@/lib/types";

export async function getUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

export async function getMyProfile(): Promise<MyProfile | null> {
  const user = await getUser();
  if (!user) return null;
  const supabase = await createClient();
  // Public columns, plus my private fields (emails, about, LinkedIn link, goals), which only profile_private() returns.
  const [{ data }, { data: priv }] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "id, auth_user_id, role, is_active, verification, full_name, headline, stage, major, graduation_year, open_to_mentor, seeking_mentor, mentor_topics, restricted",
      )
      .eq("auth_user_id", user.id)
      .maybeSingle(),
    supabase.rpc("profile_private"),
  ]);
  if (!data) return null;
  const mine = ((priv ?? []) as PrivateFields[])[0];
  return {
    ...data,
    bio: mine?.bio ?? null,
    linkedin_url: mine?.linkedin_url ?? null,
    university_email: mine?.university_email ?? null,
    verified_alt_email: mine?.verified_alt_email ?? null,
    career_goal: mine?.career_goal ?? null,
    target_roles: mine?.target_roles ?? [],
  } as MyProfile;
}

/** Use in pages that need a finished, active profile: sends people to sign-in, onboarding or the suspended page. */
export async function requireProfile(): Promise<MyProfile> {
  const user = await getUser();
  if (!user) redirect("/login");
  const me = await getMyProfile();
  if (!me) redirect("/onboarding");
  if (!me.is_active) redirect("/suspended");
  return me;
}

/** University staff only. */
export async function requireAdmin(): Promise<MyProfile> {
  const me = await requireProfile();
  if (me.role !== "admin") redirect("/");
  return me;
}
