"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { RESOURCE_CATEGORIES } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";

const TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "image/png",
  "image/jpeg",
  "text/plain",
];

export type ResourceState = { error?: string } | undefined;

/** UC-20: share a link or a file (PDF, Word, PowerPoint, Excel, image, text; up to 10 MB). */
export async function shareResource(_prev: ResourceState, form: FormData): Promise<ResourceState> {
  const me = await requireProfile();
  const title = String(form.get("title") ?? "").trim().slice(0, 150);
  const category = String(form.get("category") ?? "");
  const link = String(form.get("link") ?? "").trim();
  const file = form.get("file");
  const hasFile = file instanceof File && file.size > 0;
  if (title.length < 3) return { error: "Give the resource a title." };
  if (!RESOURCE_CATEGORIES.includes(category)) return { error: "Choose a category." };
  if (!hasFile && !link) return { error: "Add a link or choose a file." };
  if (link && !/^https?:\/\/\S+$/i.test(link)) return { error: "The link must start with http:// or https://" };

  const supabase = await createClient();
  let filePath: string | null = null;
  if (hasFile) {
    if (file.size > 10 * 1024 * 1024) return { error: "The file is bigger than 10 MB." };
    if (!TYPES.includes(file.type)) return { error: "Use a PDF, Word, PowerPoint, Excel, image or text file." };
    const safeName = file.name.replace(/[^\w.-]+/g, "_").slice(-80);
    filePath = `${me.id}/${crypto.randomUUID()}-${safeName}`;
    const { error } = await supabase.storage.from("resources").upload(filePath, file, { contentType: file.type });
    if (error) return { error: `Upload failed: ${error.message}` };
  }

  const { error } = await supabase.from("resources").insert({
    uploaded_by: me.id,
    title,
    category,
    link: link || null,
    file_path: filePath,
  });
  if (error) {
    if (filePath) await supabase.storage.from("resources").remove([filePath]);
    return { error: error.message };
  }
  redirect("/resources?shared=1");
}

export async function deleteResource(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("resources").delete().eq("id", id).select("file_path").maybeSingle();
  if (data?.file_path) await supabase.storage.from("resources").remove([data.file_path]);
  refresh();
}
