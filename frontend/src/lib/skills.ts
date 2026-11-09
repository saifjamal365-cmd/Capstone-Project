// Turn "Python, SQL" into skill rows linked to a profile. Server only.
import { createClient } from "@/lib/supabase/server";

/** Split a comma / new-line list, tidy spaces, drop duplicates and silly lengths. */
export function splitList(value: FormDataEntryValue | null, max = 30) {
  return [
    ...new Set(
      String(value ?? "")
        .split(/[,\n]/)
        .map((s) => s.trim().replace(/\s+/g, " "))
        .filter((s) => s.length > 1 && s.length <= 60),
    ),
  ].slice(0, max);
}

/** Make sure the skills exist and link them to the profile (UC-06). */
export async function addSkills(profileId: string, names: string[]) {
  if (!names.length) return;
  const supabase = await createClient();
  await supabase.from("skills").upsert(
    names.map((name) => ({ name })),
    { onConflict: "name", ignoreDuplicates: true },
  );
  const { data: rows } = await supabase.from("skills").select("id, name").in("name", names);
  if (rows?.length) {
    await supabase
      .from("profile_skills")
      .upsert(
        rows.map((r) => ({ profile_id: profileId, skill_id: r.id })),
        { onConflict: "profile_id,skill_id", ignoreDuplicates: true },
      );
  }
}
