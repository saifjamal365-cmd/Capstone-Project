"use server";

import { refresh } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { getInsights } from "@/lib/insights";
import { addSkills } from "@/lib/skills";
import { createClient } from "@/lib/supabase/server";

/** "Save as my goal": puts the role first in the member's target roles (kept to 5). */
export async function saveGoal(roleId: string) {
  const me = await requireProfile();
  const insights = await getInsights("members");
  const role = insights?.data.roles?.find((r) => r.id === roleId);
  if (!role) return;
  const others = me.target_roles.filter((t) => t.toLowerCase().trim() !== role.name.toLowerCase());
  const supabase = await createClient();
  await supabase.from("profiles").update({ target_roles: [role.name, ...others].slice(0, 5) }).eq("id", me.id);
  refresh();
}

/** "I have this skill": adds one skill of the role to the member's profile. */
export async function addGoalSkill(skill: string) {
  const me = await requireProfile();
  const name = skill.trim().slice(0, 60);
  if (name) await addSkills(me.id, [name]);
  refresh();
}
