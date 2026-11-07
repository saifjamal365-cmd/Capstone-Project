"use server";

import { refresh } from "next/cache";
import { getMyProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type PostState = { error?: string; ok?: number } | undefined;

const TYPES = ["general", "achievement", "tip", "story", "teammate_request"];

export async function createPost(_prev: PostState, form: FormData): Promise<PostState> {
  const me = await getMyProfile();
  if (!me) return { error: "Finish your profile first." };
  const body = String(form.get("body") ?? "").trim();
  const type = String(form.get("type") ?? "general");
  if (body.length < 2) return { error: "Write something first." };
  if (body.length > 3000) return { error: "Posts can be up to 3000 characters." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("posts")
    .insert({ author_id: me.id, body, type: TYPES.includes(type) ? type : "general" });
  if (error) return { error: error.message };
  refresh();
  return { ok: Date.now() };
}

export async function toggleLike(postId: string) {
  const me = await getMyProfile();
  if (!me) return;
  const supabase = await createClient();
  const { data } = await supabase
    .from("post_likes")
    .select("post_id")
    .eq("post_id", postId)
    .eq("profile_id", me.id)
    .maybeSingle();
  if (data) await supabase.from("post_likes").delete().eq("post_id", postId).eq("profile_id", me.id);
  else await supabase.from("post_likes").insert({ post_id: postId, profile_id: me.id });
  refresh();
}
