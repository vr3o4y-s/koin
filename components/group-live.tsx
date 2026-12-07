"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Keeps a group page up to date: when anyone adds a bill, records a payment or joins,
 * the page refreshes by itself. Uses Supabase Realtime, which still applies RLS, so you only
 * hear about groups you're in. Needs supabase/11_budgets_avatars_live.sql; without it the
 * page simply works as before (refresh by hand).
 */
export function GroupLive({ groupId }: { groupId: string }) {
  const router = useRouter();
  const [live, setLive] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A bill is a few rows (the expense, then everyone's share): wait for the burst to finish, refresh once
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 700);
    };

    const channel = supabase
      .channel(`group-${groupId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "splits", filter: `group_id=eq.${groupId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "group_members", filter: `group_id=eq.${groupId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "groups", filter: `id=eq.${groupId}` }, refresh)
      // Shares have no group column to filter on; RLS already limits these to your groups
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "split_shares" }, refresh)
      .subscribe((status) => setLive(status === "SUBSCRIBED"));

    return () => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [groupId, router]);

  if (!live) return null;
  return (
    <span
      title="This page updates by itself when someone adds a bill or a payment"
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
    >
      <span aria-hidden className="size-2 animate-pulse bg-current motion-reduce:animate-none" />
      Live
    </span>
  );
}
