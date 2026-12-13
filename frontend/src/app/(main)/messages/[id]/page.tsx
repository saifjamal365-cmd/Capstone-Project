import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { LiveRefresh } from "@/components/live-refresh";
import { Avatar, StageBadge } from "@/components/people";
import { ReportButton } from "@/components/report-button";
import { requireProfile } from "@/lib/auth";
import { REACTION_LABEL, REACTIONS } from "@/lib/constants";
import { withinHour } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { MyProfile, ProfileSummary } from "@/lib/types";
import { toggleReaction } from "../actions";
import { ChatComposer } from "./composer";
import { MessageTools } from "./message-tools";

export const metadata: Metadata = { title: "Messages" };

export default function ChatPage({ params, searchParams }: PageProps<"/messages/[id]">) {
  return (
    <Suspense fallback={<div className="flex-1 animate-pulse bg-surface-2" />}>
      <Chat params={params} searchParams={searchParams} />
    </Suspense>
  );
}

type Reaction = { profile_id: string; emoji: string };
type Msg = {
  id: string;
  body: string;
  created_at: string;
  sender_id: string;
  edited_at: string | null;
  deleted_at: string | null;
  message_reactions: Reaction[];
};

/** Reaction chips under a message: "👍 1". Click one to add or remove your reaction. */
function Reactions({
  messageId,
  mine,
  reactions,
  meId,
  otherName,
}: {
  messageId: string;
  mine: boolean;
  reactions: Reaction[];
  meId: string;
  otherName: string;
}) {
  const groups = REACTIONS.map((e) => ({ e, who: reactions.filter((r) => r.emoji === e) })).filter((g) => g.who.length);
  return (
    <div className={`-mt-1 flex gap-1 ${mine ? "justify-end pr-9" : "pl-1"}`}>
      {groups.map(({ e, who }) => {
        const byMe = who.some((r) => r.profile_id === meId);
        const names = who.map((r) => (r.profile_id === meId ? "You" : otherName.split(" ")[0])).join(" and ");
        return (
          <form key={e} action={toggleReaction.bind(null, messageId, e)}>
            <button
              type="submit"
              title={`${names} reacted ${REACTION_LABEL[e]}${byMe ? " (click to remove yours)" : ""}`}
              aria-label={`${REACTION_LABEL[e]}: ${names}`}
              className={`flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-xs shadow-sm ${
                byMe ? "border-brand bg-brand-soft text-heading" : "border-line bg-surface text-muted"
              }`}
            >
              <span className="text-sm leading-none">{e}</span>
              {who.length > 1 && who.length}
            </button>
          </form>
        );
      })}
    </div>
  );
}

async function Chat({ params, searchParams }: PageProps<"/messages/[id]">) {
  const [{ id }, sp, me] = await Promise.all([params, searchParams, requireProfile()]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: members }, { data: msgs }] = await Promise.all([
    supabase
      .from("conversation_members")
      .select("profile_id, profiles(id, full_name, headline, stage, major, graduation_year, auth_user_id)")
      .eq("conversation_id", id),
    supabase
      .from("messages")
      .select("id, body, created_at, sender_id, edited_at, deleted_at, message_reactions(profile_id, emoji)")
      .eq("conversation_id", id)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);
  type Member = { profile_id: string; profiles: (ProfileSummary & { auth_user_id: string | null }) | null };
  const list = (members ?? []) as unknown as Member[];
  if (!list.some((m) => m.profile_id === me.id)) notFound();
  const other = list.find((m) => m.profile_id !== me.id)?.profiles;
  if (!other) notFound();
  await Promise.all([
    supabase.rpc("mark_conversation_read", { conv: id }),
    supabase.from("notifications").update({ is_read: true }).eq("profile_id", me.id).eq("link", `/messages/${id}`).eq("is_read", false),
  ]);

  const messages = (msgs ?? []) as Msg[]; // newest first; shown bottom-up
  // Only students and interns ask for guidance; a graduate never gets this draft.
  const draft = sp.draft === "guidance" && !messages.length && me.stage !== "graduate" ? guidanceDraft(me, other.full_name) : "";

  return (
    <>
      {/* New messages, edits and deletes, and reactions all show up live for both people. */}
      <LiveRefresh table="messages" event="*" filter={`conversation_id=eq.${id}`} channel={`chat-${id}`} />
      <LiveRefresh table="message_reactions" event="*" filter={`conversation_id=eq.${id}`} channel={`reactions-${id}`} />
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <Link href="/messages" className="text-muted md:hidden" aria-label="Back to conversations">
          <Icon name="chevron" size={20} className="rotate-180" />
        </Link>
        <Link href={`/profile/${other.id}`} className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar id={other.id} name={other.full_name} size={40} />
          <span className="min-w-0">
            <span className="flex items-center gap-2 font-bold text-heading hover:underline">
              <span className="truncate">{other.full_name}</span> <StageBadge stage={other.stage} />
            </span>
            <span className="block truncate text-xs text-muted">{other.headline ?? other.major}</span>
          </span>
        </Link>
        <ReportButton type="profile" id={other.id} label="" />
      </header>

      <div className="flex min-h-0 flex-1 flex-col-reverse gap-2 overflow-y-auto bg-surface-2 px-4 py-4" aria-live="polite">
        {messages.map((m, i) => {
          const mine = m.sender_id === me.id;
          const older = messages[i + 1];
          const newDay = !older || day(older.created_at) !== day(m.created_at);
          // Say who wrote it at the start of each run of messages, so the direction is never in doubt.
          const newSender = newDay || older?.sender_id !== m.sender_id;
          const deleted = !!m.deleted_at;
          return (
            <div key={m.id} className="flex flex-col">
              {newDay && <p className="my-2 text-center text-xs font-semibold text-muted">{day(m.created_at)}</p>}
              {newSender && (
                <p className={`mt-1 flex items-center gap-1.5 text-xs font-semibold text-muted ${mine ? "justify-end" : ""}`}>
                  {!mine && <Avatar id={other.id} name={other.full_name} size={20} />}
                  {mine ? "You" : other.full_name}
                </p>
              )}
              <div className={`group relative flex items-end gap-1 ${mine ? "flex-row-reverse" : ""}`}>
                {deleted ? (
                  <p className="rounded-lg border border-dashed border-line px-3 py-2 text-sm text-muted italic">
                    {mine ? "You deleted this message" : "This message was deleted"}
                    <span className="ml-2 text-[10px] not-italic">{time(m.created_at)}</span>
                  </p>
                ) : (
                  <>
                    <div
                      className={`max-w-[75%] px-3 py-2 text-sm whitespace-pre-line shadow-sm ${
                        mine ? "rounded-l-lg rounded-tr-lg bg-brand-fill text-white" : "rounded-r-lg rounded-tl-lg bg-surface"
                      }`}
                    >
                      {m.body}
                      <span className={`mt-0.5 block text-right text-[10px] ${mine ? "text-white/75" : "text-muted"}`}>
                        {m.edited_at && <span title={`Edited ${time(m.edited_at)}`}>Edited · </span>}
                        {time(m.created_at)}
                      </span>
                    </div>
                    <MessageTools
                      messageId={m.id}
                      body={m.body}
                      mine={mine}
                      canChange={mine && withinHour(m.created_at)}
                      myReaction={m.message_reactions.find((r) => r.profile_id === me.id)?.emoji ?? null}
                    />
                  </>
                )}
              </div>
              {!deleted && m.message_reactions.length > 0 && (
                <Reactions messageId={m.id} mine={mine} reactions={m.message_reactions} meId={me.id} otherName={other.full_name} />
              )}
            </div>
          );
        })}
        {!messages.length && (
          <div className="m-auto max-w-sm text-center text-sm text-muted">
            <Avatar id={other.id} name={other.full_name} size={64} />
            <p className="mt-2 font-bold text-heading">Start your conversation with {other.full_name}</p>
            {!other.auth_user_id && <p>They have not joined HTU NEXTSTEP yet. They will see your message when they join.</p>}
          </div>
        )}
      </div>

      <ChatComposer conversationId={id} draft={draft} />
    </>
  );
}

const TZ = "Asia/Amman";
function day(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
}
function time(iso: string) {
  return new Date(iso).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
}

/** UC-24: a polite first message asking for guidance. */
function guidanceDraft(me: MyProfile, otherName: string) {
  const first = otherName.split(" ")[0];
  const who = [me.stage === "intern" ? "an intern" : "a student", me.major && `in ${me.major}`].filter(Boolean).join(" ");
  const aim = (me.career_goal ?? "").trim().replace(/^(to|i want to)\s+/i, "").replace(/\.$/, "");
  const goal = aim ? ` My goal is to ${aim[0]!.toLowerCase()}${aim.slice(1)}.` : "";
  return `Hi ${first}, I'm ${who} at HTU.${goal} I saw your journey on HTU NEXTSTEP and would really value your guidance. Could I ask you a few questions about how you got there?`;
}
