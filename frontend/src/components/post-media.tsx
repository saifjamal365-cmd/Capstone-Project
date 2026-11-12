import { Icon } from "@/components/icons";
import { formatSize } from "@/lib/attachments";
import type { FeedAttachment } from "@/lib/data";

const FILE_LABEL: Record<string, string> = {
  "application/pdf": "PDF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PowerPoint",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel",
  "text/plain": "Text",
  "text/csv": "CSV",
};

/** The pictures, videos and files of a post: pictures in a grid, videos with a player, files as download rows. */
export function PostMedia({ items }: { items: FeedAttachment[] }) {
  const ready = items.filter((a) => a.url);
  const images = ready.filter((a) => a.kind === "image");
  const videos = ready.filter((a) => a.kind === "video");
  const files = ready.filter((a) => a.kind === "file");
  if (!ready.length) return null;

  return (
    <div className="space-y-2 pb-3">
      {images.length > 0 && (
        <div className={`grid gap-0.5 ${images.length > 1 ? "grid-cols-2" : ""}`}>
          {images.map((img, i) => (
            <a
              key={img.id}
              href={img.url!}
              target="_blank"
              rel="noopener noreferrer"
              className={`block bg-surface-2 ${images.length === 3 && i === 0 ? "col-span-2" : ""}`}
              aria-label={`Open picture ${img.name}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- private signed links change every hour */}
              <img
                src={img.url!}
                alt={img.name}
                loading="lazy"
                className={
                  images.length === 1
                    ? "max-h-[36rem] w-full object-contain"
                    : images.length === 3 && i === 0
                      ? "aspect-video w-full object-cover"
                      : "aspect-square w-full object-cover"
                }
              />
            </a>
          ))}
        </div>
      )}

      {videos.map((v) => (
        <video key={v.id} src={v.url!} controls preload="metadata" playsInline className="max-h-[36rem] w-full bg-black">
          <a href={v.url!}>Download the video</a>
        </video>
      ))}

      {files.length > 0 && (
        <ul className="space-y-2 px-4">
          {files.map((f) => (
            <li key={f.id}>
              <a
                href={f.url!}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 border border-line bg-surface-2 px-3 py-2 hover:border-brand"
              >
                <span className="grid size-10 shrink-0 place-items-center bg-brand-soft text-brand">
                  <Icon name="file" size={22} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-heading">{f.name}</span>
                  <span className="block text-xs text-muted">
                    {FILE_LABEL[f.mime] ?? "File"} · {formatSize(f.size)}
                  </span>
                </span>
                <span className="text-xs font-semibold text-brand">Open</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
