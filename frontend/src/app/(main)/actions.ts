"use server";

import { refresh } from "next/cache";
import { getMyProfile } from "@/lib/auth";
import { kindOf, MAX_ATTACHMENTS, MAX_SIZE, type UploadedAttachment } from "@/lib/attachments";
import { POST_TYPES_BY_STAGE } from "@/lib/constants";
import { deletePostsWithFiles } from "@/lib/post-files";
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
  const files = readAttachments(form.get("attachments"), me.id);
  if (typeof files === "string") return { error: files };
  if (body.length > 3000) return { error: "Posts can be up to 3000 characters." };
  if (!files.length && body.length < 2) return { error: "Write something or add a photo, video or file." };
  if (type === "achievement" && body.length < 2) return { error: "Say what you achieved." };

  const supabase = await createClient();
  const { data: post, error } = await supabase.from("posts").insert({ author_id: me.id, body, type }).select("id").single();
  if (error) return { error: error.message };
  if (files.length) {
    const rows = files.map((f, position) => ({ post_id: post.id, position, ...f }));
    const { error: attachError } = await supabase.from("post_attachments").insert(rows);
    if (attachError) {
      await supabase.from("posts").delete().eq("id", post.id);
      return { error: "Could not attach the files. Try again." };
    }
  }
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

/**
 * Checks the list of uploaded files sent by the composer. Returns the rows to save, or a message.
 * Each file must sit in the member's own folder; the database checks the same rules again.
 */
function readAttachments(raw: FormDataEntryValue | null, meId: string) {
  if (!raw) return [];
  let list: unknown;
  try {
    list = JSON.parse(String(raw));
  } catch {
    return "Could not read the attached files.";
  }
  if (!Array.isArray(list)) return "Could not read the attached files.";
  if (list.length > MAX_ATTACHMENTS) return `A post can have up to ${MAX_ATTACHMENTS} attachments.`;
  const rows = [];
  for (const item of list as Partial<UploadedAttachment>[]) {
    const path = String(item?.path ?? "");
    const name = String(item?.name ?? "").trim().slice(0, 200);
    const mime = String(item?.mime ?? "");
    const size = Number(item?.size);
    const kind = kindOf(mime);
    if (!path.startsWith(`${meId}/`) || path.includes("..") || !name || !kind) return "One of the files is not allowed.";
    if (!Number.isFinite(size) || size <= 0 || size > MAX_SIZE[kind]) return `"${name}" is too big.`;
    rows.push({ path, name, mime, size, kind });
  }
  return rows;
}

/** Row-level security makes sure only the author (or an admin) can delete. Its stored files go too. */
export async function deletePost(postId: string) {
  const supabase = await createClient();
  await deletePostsWithFiles(supabase, [postId]);
  refresh();
}

export async function deleteComment(commentId: string) {
  const supabase = await createClient();
  await supabase.from("post_comments").delete().eq("id", commentId);
  refresh();
}
