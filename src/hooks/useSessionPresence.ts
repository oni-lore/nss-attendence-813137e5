import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export interface OnlineStudent {
  userId: string;
  name: string;
  present: boolean;
}

interface PresencePayload {
  user_id: string;
  name: string;
  present: boolean;
}

const channelName = (sessionId: string) => `session-presence-${sessionId}`;

/**
 * Student side: announce "I'm online for this session" app-wide.
 * Call from the authenticated layout so the student counts as online on
 * any page, not just home. `present` is re-tracked when it flips so
 * faculty can see who's still pending.
 */
export function useTrackSessionPresence(
  sessionId: string | undefined,
  userId: string | undefined,
  name: string | undefined,
  present: boolean,
  enabled: boolean,
) {
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const presentRef = useRef(present);
  presentRef.current = present;

  useEffect(() => {
    if (!sessionId || !userId || !enabled) return;
    const channel = supabase.channel(channelName(sessionId), {
      config: { presence: { key: userId } },
    });
    channelRef.current = channel;
    channel.subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        await channel.track({
          user_id: userId,
          name: name ?? "Volunteer",
          present: presentRef.current,
        } satisfies PresencePayload);
      }
    });
    return () => {
      channelRef.current = null;
      void channel.untrack();
      supabase.removeChannel(channel);
    };
  }, [sessionId, userId, enabled, name]);

  // Push an updated payload when the student's present flag flips.
  useEffect(() => {
    const channel = channelRef.current;
    if (!channel || !userId || !name) return;
    void channel.track({ user_id: userId, name, present } satisfies PresencePayload);
  }, [present, userId, name]);
}

/**
 * Faculty side: watch who's online for the live session.
 * Observers never track themselves, so staff never appear in the list.
 */
export function useSessionPresence(sessionId: string | undefined) {
  const [online, setOnline] = useState<OnlineStudent[]>([]);

  useEffect(() => {
    if (!sessionId) {
      setOnline([]);
      return;
    }
    const channel = supabase.channel(channelName(sessionId));
    const sync = () => {
      const state = channel.presenceState<PresencePayload>();
      const list: OnlineStudent[] = [];
      for (const presences of Object.values(state)) {
        for (const p of presences) {
          list.push({ userId: p.user_id, name: p.name, present: p.present });
        }
      }
      list.sort((a, b) => Number(a.present) - Number(b.present) || a.name.localeCompare(b.name));
      setOnline(list);
    };
    channel
      .on("presence", { event: "sync" }, sync)
      .on("presence", { event: "join" }, sync)
      .on("presence", { event: "leave" }, sync)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
      setOnline([]);
    };
  }, [sessionId]);

  return online;
}
