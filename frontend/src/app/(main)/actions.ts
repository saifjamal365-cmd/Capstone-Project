"use server";

import { refresh } from "next/cache";
import { getMyProfile } from "@/lib/auth";
import { POST_TYPES_BY_STAGE } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";

export type PostState = { error?: string; ok?: number } | undefined;

/** UC-22/23/26/29: share a post. An achievement is also added to the person's journey timeline (UC-16). */
export async function createPost(_prev: PostState, form: FormData): Promise<PostState> {
  const me = await getMyProfile();
  if (!me) return { error: "Finish your profile first." };
  const body = String(form.get("body") ?? "").trim();
  const raw = String(form.get("type") ?? "general");
  const allowed: readonly string[] = POST_TYPES_BY_STAGE[me.stage];
  if (!allowed.includes(raw)) return { error: "This post type is not available for your stage." };
  const type = raw;
  if (body.length < 2) return { error: "Write something first." };
  if (body.length > 3000) return { error: "Posts can be up to 3000 characters." };

  const supabase = await createClient();
  const { error } = await supabase.from("posts").insert({ author_id: me.id, body, type });
  if (error) return { error: error.message };
  if (type === "achievement") {
    const firstLine = body.split("\n")[0]!.slice(0, 120);
    await supabase.from("milestones").insert({ profile_id: me.id, type: "achievement", title: firstLine });
  }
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

export async function addComment(postId: string, form: FormData) {
  const me = await getMyProfile();
  const body = String(form.get("body") ?? "").trim().slice(0, 1000);
  if (!me || !body) return;
  const supabase = await createClient();
  await supabase.from("post_comments").insert({ post_id: postId, author_id: me.id, body });
  refresh();
}

/** Row-level security makes sure only the author (or an admin) can delete. */
export async function deletePost(postId: string) {
  const supabase = await createClient();
  await supabase.from("posts").delete().eq("id", postId);
  refresh();
}

export async function deleteComment(commentId: string) {
  const supabase = await createClient();
  await supabase.from("post_comments").delete().eq("id", commentId);
  refresh();
}
