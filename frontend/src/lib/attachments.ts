// Rules for pictures, videos and files on posts. Used by the composer (browser) and by createPost (server).
// The database and the "post-media" storage bucket enforce the same rules again.

export const POST_MEDIA_BUCKET = "post-media";
export const MAX_ATTACHMENTS = 4;

export type AttachmentKind = "image" | "video" | "file";

const MB = 1024 * 1024;
export const MAX_SIZE: Record<AttachmentKind, number> = { image: 10 * MB, video: 50 * MB, file: 20 * MB };

const TYPES: Record<string, AttachmentKind> = {
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "image/gif": "image",
  "video/mp4": "video",
  "video/webm": "video",
  "video/quicktime": "video",
  "application/pdf": "file",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "file",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "file",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "file",
  "text/plain": "file",
  "text/csv": "file",
};

/** What the file picker offers for each button. */
export const ACCEPT: Record<AttachmentKind, string> = {
  image: "image/jpeg,image/png,image/webp,image/gif",
  video: "video/mp4,video/webm,video/quicktime",
  file: ".pdf,.docx,.pptx,.xlsx,.txt,.csv",
};

/** Some systems give no type for .csv files; fall back to the file name. */
export function mimeOf(file: { type: string; name: string }): string {
  if (file.type) return file.type;
  return /\.csv$/i.test(file.name) ? "text/csv" : /\.txt$/i.test(file.name) ? "text/plain" : "";
}

export function kindOf(mime: string): AttachmentKind | null {
  return TYPES[mime] ?? null;
}

/** The problem with a file, or null if it can be attached. */
export function checkFile(file: { type: string; name: string; size: number }): string | null {
  const kind = kindOf(mimeOf(file));
  if (!kind) return `"${file.name}" is not a supported type. Use pictures (JPG, PNG, WebP, GIF), videos (MP4, WebM, MOV) or PDF, Word, PowerPoint, Excel, TXT and CSV files.`;
  if (file.size > MAX_SIZE[kind]) return `"${file.name}" is too big. The limit is ${MAX_SIZE[kind] / MB} MB for ${kind === "file" ? "files" : `${kind}s`}.`;
  if (file.size === 0) return `"${file.name}" is empty.`;
  return null;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}

/** A storage path inside the member's own folder; the file name is kept readable but safe. */
export function storagePath(profileId: string, fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  const ext = dot > 0 ? fileName.slice(dot).replace(/[^\w.]/g, "").slice(0, 10) : "";
  const base = (dot > 0 ? fileName.slice(0, dot) : fileName).replace(/[^\w-]+/g, "_").slice(0, 60) || "file";
  return `${profileId}/${crypto.randomUUID()}-${base}${ext}`;
}

/** What the composer sends to createPost for each uploaded file. */
export type UploadedAttachment = { path: string; name: string; size: number; mime: string };
