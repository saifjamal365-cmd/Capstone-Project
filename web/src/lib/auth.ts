// Who is signed in, and their NEXTSTEP profile. Server only.
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { MyProfile } from "@/lib/types";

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
  const { data } = await supabase
    .from("profiles")
    .select(
      "id, auth_user_id, role, full_name, headline, stage, major, graduation_year, career_goal, target_roles, open_to_mentor, seeking_mentor, mentor_topics",
    )
    .eq("auth_user_id", user.id)
    .maybeSingle();
  return data as MyProfile | null;
}

/** Use in pages that need a finished profile: sends people to sign-in or onboarding. */
export async function requireProfile(): Promise<MyProfile> {
  const user = await getUser();
  if (!user) redirect("/login");
  const me = await getMyProfile();
  if (!me) redirect("/onboarding");
  return me;
}
