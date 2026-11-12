"use client";

import { useActionState, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import {
  ACCEPT,
  type AttachmentKind,
  checkFile,
  formatSize,
  kindOf,
  MAX_ATTACHMENTS,
  mimeOf,
  POST_MEDIA_BUCKET,
  storagePath,
  type UploadedAttachment,
} from "@/lib/attachments";
import { POST_TYPE_LABEL, POST_TYPES_BY_STAGE } from "@/lib/constants";
import { createClient } from "@/lib/supabase/client";
import type { Stage } from "@/lib/types";
import { createPost, type PostState } from "./actions";

const PLACEHOLDER: Record<Stage, string> = {
  student: "Share an achievement, or ask for teammates for a project or competition…",
  intern: "Share an application tip for students, or an update from your internship…",
  graduate: "Share how you got your job, or an application tip for students and interns…",
};

const ADD_BUTTONS: { kind: AttachmentKind; label: string }[] = [
  { kind: "image", label: "Photo" },
  { kind: "video", label: "Video" },
  { kind: "file", label: "File" },
];

type Picked = { id: string; file: File; kind: AttachmentKind; preview: string | null };

/**
 * The post types offered depend on the person's stage (students, interns and graduates each have their own).
 * Pictures, videos and files go straight from the browser to storage (so big videos never pass through the
 * website server), then the post is saved with the list of uploaded files.
 */
export function Composer({ meId, avatar, stage }: { meId: string; avatar: React.ReactNode; stage: Stage }) {
  const [picked, setPicked] = useState<Picked[]>([]);
  const [pickError, setPickError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  /** After a successful post: empty the text box and the attachment list. */
  function finish(result: PostState) {
    if (result?.ok) {
      formRef.current?.reset();
      for (const p of picked) if (p.preview) URL.revokeObjectURL(p.preview);
      setPicked([]);
      setPickError(null);
    }
    return result;
  }

  const [state, action, pending] = useActionState<PostState, FormData>(async (prev, form) => {
    const files = picked;
    if (!files.length) return finish(await createPost(prev, form));

    const supabase = createClient();
    const uploaded: UploadedAttachment[] = [];
    for (const [i, p] of files.entries()) {
      setStatus(`Uploading ${i + 1} of ${files.length}…`);
      const path = storagePath(meId, p.file.name);
      const mime = mimeOf(p.file);
      const { error } = await supabase.storage.from(POST_MEDIA_BUCKET).upload(path, p.file, { contentType: mime });
      if (error) {
        if (uploaded.length) await supabase.storage.from(POST_MEDIA_BUCKET).remove(uploaded.map((u) => u.path));
        setStatus(null);
        return { error: `Could not upload "${p.file.name}". ${error.message}` };
      }
      uploaded.push({ path, name: p.file.name.slice(0, 200), size: p.file.size, mime });
    }
    setStatus(null);
    form.set("attachments", JSON.stringify(uploaded));
    const result = await createPost(prev, form);
    // The post was not saved: do not leave the files behind.
    if (result?.error) await supabase.storage.from(POST_MEDIA_BUCKET).remove(uploaded.map((u) => u.path));
    return finish(result);
  }, undefined);

  function openPicker(kind: AttachmentKind) {
    if (!inputRef.current) return;
    inputRef.current.accept = ACCEPT[kind];
    inputRef.current.click();
  }

  function addFiles(list: FileList | null) {
    const chosen = Array.from(list ?? []);
    if (inputRef.current) inputRef.current.value = "";
    let error: string | null = null;
    const next = [...picked];
    for (const file of chosen) {
      const problem = checkFile(file);
      if (problem) {
        error = problem;
        continue;
      }
      if (next.length >= MAX_ATTACHMENTS) {
        error = `A post can have up to ${MAX_ATTACHMENTS} attachments.`;
        break;
      }
      const kind = kindOf(mimeOf(file))!;
      next.push({ id: crypto.randomUUID(), file, kind, preview: kind === "file" ? null : URL.createObjectURL(file) });
    }
    setPicked(next);
    setPickError(error);
  }

  function removePicked(id: string) {
    const p = picked.find((x) => x.id === id);
    if (p?.preview) URL.revokeObjectURL(p.preview);
    setPicked(picked.filter((x) => x.id !== id));
    setPickError(null);
  }

  const full = picked.length >= MAX_ATTACHMENTS;

  return (
    <form ref={formRef} action={action} className="card p-4">
      <div className="flex gap-3">
        {avatar}
        <label className="flex-1">
          <span className="sr-only">Write a post</span>
          <textarea name="body" rows={2} maxLength={3000} placeholder={PLACEHOLDER[stage]} className="input min-h-12 resize-y text-base" />
        </label>
      </div>

      {picked.length > 0 && (
        <ul className="mt-3 grid grid-cols-2 gap-2 pl-15 sm:grid-cols-4" aria-label="Attachments">
          {picked.map((p) => (
            <li key={p.id} className="relative overflow-hidden border border-line bg-surface-2">
              {p.kind === "image" && p.preview && (
                // eslint-disable-next-line @next/next/no-img-element -- a local preview of a file not uploaded yet
                <img src={p.preview} alt={p.file.name} className="aspect-square w-full object-cover" />
              )}
              {p.kind === "video" && p.preview && <video src={p.preview} muted preload="metadata" className="aspect-square w-full bg-black object-cover" />}
              {p.kind === "file" && (
                <div className="flex aspect-square flex-col items-center justify-center gap-1 p-2 text-center">
                  <Icon name="file" size={28} className="text-brand" />
                  <span className="line-clamp-2 text-xs break-all text-heading">{p.file.name}</span>
                </div>
              )}
              <span className="absolute bottom-0 left-0 bg-black/60 px-1.5 py-0.5 text-[11px] whitespace-nowrap text-white">
                {p.kind === "video" && "Video · "}
                {formatSize(p.file.size)}
              </span>
              <button
                type="button"
                onClick={() => removePicked(p.id)}
                disabled={pending}
                aria-label={`Remove ${p.file.name}`}
                className="absolute top-1 right-1 grid size-7 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80"
              >
                <Icon name="close" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <input ref={inputRef} type="file" multiple hidden onChange={(e) => addFiles(e.target.files)} />

      <div className="mt-3 flex flex-wrap items-center gap-1 pl-15">
        {ADD_BUTTONS.map((b) => (
          <button
            key={b.kind}
            type="button"
            onClick={() => openPicker(b.kind)}
            disabled={pending || full}
            className="btn-ghost px-2 text-sm"
            title={full ? `Up to ${MAX_ATTACHMENTS} attachments` : `Add a ${b.label.toLowerCase()}`}
          >
            <Icon name={b.kind} size={18} className="text-brand" /> {b.label}
          </button>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pl-15">
        <fieldset className="flex flex-wrap gap-1.5">
          <legend className="sr-only">Post type</legend>
          {POST_TYPES_BY_STAGE[stage].map((t, i) => (
            <label key={t} className="chip cursor-pointer has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand">
              <input type="radio" name="type" value={t} defaultChecked={i === 0} className="sr-only" />
              {POST_TYPE_LABEL[t]}
            </label>
          ))}
        </fieldset>
        <button type="submit" disabled={pending} className="btn-primary">
          {pending ? (status ?? "Posting…") : "Post"}
        </button>
      </div>
      {(pickError || state?.error) && <p className="mt-2 text-sm text-danger">{pickError ?? state?.error}</p>}
    </form>
  );
}
