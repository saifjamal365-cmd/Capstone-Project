import { POST_MEDIA_BUCKET } from "@/lib/attachments";
import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * Deletes posts and then their stored pictures, videos and files.
 * Row-level security decides which posts this person may delete; only the files of posts that were
 * really deleted are removed from storage.
 */
export async function deletePostsWithFiles(supabase: Client, postIds: string[]) {
  if (!postIds.length) return;
  const { data: files } = await supabase.from("post_attachments").select("post_id, path").in("post_id", postIds);
  const { data: deleted } = await supabase.from("posts").delete().in("id", postIds).select("id");
  const gone = new Set((deleted ?? []).map((p) => p.id as string));
  const paths = (files ?? []).filter((f) => gone.has(f.post_id as string)).map((f) => f.path as string);
  if (paths.length) await supabase.storage.from(POST_MEDIA_BUCKET).remove(paths);
}

/** Removes every post file in this member's folder (used when they delete their account). */
export async function removeAllMyPostFiles(supabase: Client, profileId: string) {
  for (let round = 0; round < 20; round++) {
    const { data } = await supabase.storage.from(POST_MEDIA_BUCKET).list(profileId, { limit: 100 });
    if (!data?.length) return;
    const { error } = await supabase.storage.from(POST_MEDIA_BUCKET).remove(data.map((f) => `${profileId}/${f.name}`));
    if (error) return;
  }
}
