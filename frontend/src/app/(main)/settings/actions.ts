"use server";

import { redirect } from "next/navigation";
import { getMyProfile, getUser } from "@/lib/auth";
import { removeAllMyPostFiles } from "@/lib/post-files";
import { createClient } from "@/lib/supabase/server";

export type SettingsState = { error?: string; done?: boolean } | undefined;

/** Change password: the current password is checked first, so someone at an unlocked computer cannot change it. */
export async function changePassword(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  const current = String(form.get("current") ?? "");
  const password = String(form.get("password") ?? "");
  const again = String(form.get("again") ?? "");
  if (password.length < 8) return { error: "Use at least 8 characters for the new password." };
  if (password !== again) return { error: "The two new passwords do not match." };
  if (password === current) return { error: "The new password must be different from the current one." };

  const user = await getUser();
  if (!user?.email) redirect("/login");
  const supabase = await createClient();
  const check = await supabase.auth.signInWithPassword({ email: user.email, password: current });
  if (check.error) return { error: "Your current password is not right." };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: "Could not change the password. Try again." };
  return { done: true };
}

/** Delete my account: removes the profile, everything posted, the chats and the sign-in. Cannot be undone. */
export async function deleteAccount(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  if (String(form.get("confirm") ?? "").trim() !== "DELETE") return { error: "Type DELETE in capital letters to confirm." };
  const me = await getMyProfile();
  if (me?.role === "admin") return { error: "Admins cannot delete their own account. Ask another admin." };
  const supabase = await createClient();
  // Stored post pictures, videos and files first: once the account is gone, nobody may delete them.
  if (me) await removeAllMyPostFiles(supabase, me.id);
  const { error } = await supabase.rpc("delete_my_account");
  if (error) return { error: error.message.includes("Admins") ? error.message : "Could not delete the account. Try again." };
  await supabase.auth.signOut().catch(() => undefined); // the sign-in no longer exists; clear the cookie anyway
  redirect("/login?account=deleted");
}
