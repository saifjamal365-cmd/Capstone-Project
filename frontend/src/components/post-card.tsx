import Link from "next/link";
import { addComment, deleteComment, deletePost, toggleLike } from "@/app/(main)/actions";
import { Icon } from "@/components/icons";
import { Avatar, StageBadge } from "@/components/people";
import { PostMedia } from "@/components/post-media";
import { EditableText, EditedMark } from "@/components/editable-text";
import { ReportButton } from "@/components/report-button";
import { POST_TYPE_LABEL } from "@/lib/constants";
import type { FeedPost } from "@/lib/data";
import { timeAgo } from "@/lib/format";


export function PostCard({ post, meId, isAdmin }: { post: FeedPost; meId: string; isAdmin: boolean }) {
  const a = post.author;
  const likes = post.post_likes[0]?.count ?? 0;
  const mine = a?.id === meId;
  return (
    <article id={`post-${post.id}`} className="card scroll-mt-20">
      <header className="flex gap-3 p-4 pb-2">
        {a && (
          <Link href={`/profile/${a.id}`}>
            <Avatar id={a.id} name={a.full_name} size={48} />
          </Link>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {a && (
              <Link href={`/profile/${a.id}`} className="font-bold text-heading hover:text-brand hover:underline">
                {a.full_name}
              </Link>
            )}
            {a && <StageBadge stage={a.stage} />}
          </div>
          <p className="truncate text-xs text-muted">{a?.headline ?? a?.major}</p>
          <p className="text-xs text-muted">
            {timeAgo(post.created_at)}
            <EditedMark at={post.edited_at} />
          </p>
        </div>
        {post.type !== "general" && (
          <span className="chip hidden h-fit border-brand/30 text-brand sm:inline-flex">
            {post.type === "achievement" && <Icon name="award" size={14} />}
            {POST_TYPE_LABEL[post.type]}
          </span>
        )}
      </header>
      {(post.body || mine) && (
        <div className="px-4 pb-3">
          <EditableText kind="post" id={post.id} body={post.body} canEdit={mine} />
        </div>
      )}
      <PostMedia items={post.attachments} />

      <footer className="flex flex-wrap items-center gap-1 border-t border-line px-2 py-1 text-sm">
        <form action={toggleLike.bind(null, post.id)}>
          <button type="submit" aria-pressed={post.liked} className={`btn-ghost ${post.liked ? "text-brand" : ""}`}>
            <Icon name="heart" size={18} fill={post.liked ? "currentColor" : "none"} /> Like{likes ? ` · ${likes}` : ""}
          </button>
        </form>
        <a href={`#comment-${post.id}`} className="btn-ghost">
          <Icon name="comment" size={18} /> Comment{post.comments.length ? ` · ${post.comments.length}` : ""}
        </a>
        <span className="ml-auto flex items-center">
          {mine || isAdmin ? (
            <form action={deletePost.bind(null, post.id)}>
              <button type="submit" className="btn-ghost px-2 text-xs" title="Delete this post">
                <Icon name="trash" size={14} /> Delete
              </button>
            </form>
          ) : null}
          {!mine && <ReportButton type="post" id={post.id} />}
        </span>
      </footer>

      <section className="space-y-3 border-t border-line bg-surface-2 px-4 py-3" aria-label="Comments">
        {post.comments.map((c) => (
          <div key={c.id} className="flex gap-2">
            {c.author && <Avatar id={c.author.id} name={c.author.full_name} size={32} />}
            <div className="min-w-0 flex-1 bg-surface px-3 py-2">
              <div className="flex items-center gap-2 text-xs">
                {c.author && (
                  <Link href={`/profile/${c.author.id}`} className="font-bold text-heading hover:underline">
                    {c.author.full_name}
                  </Link>
                )}
                <span className="text-muted">
                  {timeAgo(c.created_at)}
                  <EditedMark at={c.edited_at} />
                </span>
                {(c.author?.id === meId || isAdmin) && (
                  <form action={deleteComment.bind(null, c.id)} className="ml-auto">
                    <button type="submit" className="text-muted hover:text-danger" aria-label="Delete comment">
                      <Icon name="close" size={14} />
                    </button>
                  </form>
                )}
                {c.author?.id !== meId && (
                  <span className="ml-auto">
                    <ReportButton type="comment" id={c.id} label="" />
                  </span>
                )}
              </div>
              <EditableText kind="comment" id={c.id} body={c.body} canEdit={c.author?.id === meId} className="text-sm" />
            </div>
          </div>
        ))}
        <form action={addComment.bind(null, post.id)} className="flex gap-2">
          <label className="flex-1">
            <span className="sr-only">Write a comment</span>
            <input id={`comment-${post.id}`} name="body" required maxLength={1000} placeholder="Add a comment…" className="input py-1.5" />
          </label>
          <button type="submit" className="btn-outline py-1.5">
            Reply
          </button>
        </form>
      </section>
    </article>
  );
}
