"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Re-renders the page when new rows arrive (Supabase Realtime, row-level security still applies).
 * Example: <LiveRefresh table="messages" filter={`conversation_id=eq.${id}`} />
 */
export function LiveRefresh({
  table,
  filter,
  channel,
  event = "INSERT",
}: {
  table: string;
  filter?: string;
  channel: string;
  /** "*" also catches edits (UPDATE) and removals (DELETE). */
  event?: "INSERT" | "*";
}) {
  const router = useRouter();
  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sub = supabase
      .channel(channel)
      .on("postgres_changes", { event, schema: "public", table, filter }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => router.refresh(), 150);
      })
      .subscribe();
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(sub);
    };
  }, [table, filter, channel, event, router]);
  return null;
}
