import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/AppShell";
import { useAuthUser, useIsStaff, useProfile } from "@/hooks/useAuth";
import { useTrackSessionPresence } from "@/hooks/useSessionPresence";
import { getActiveSession } from "@/lib/attendance.functions";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { user } = useAuthUser();
  const { isStaff } = useIsStaff(user?.id);
  const profile = useProfile(user?.id);
  const fetchActiveSession = useServerFn(getActiveSession);

  // Session lookup is polled so students appear online the moment a
  // session opens, whichever page they happen to be on.
  const activeSession = useQuery({
    queryKey: ["active-session"],
    refetchInterval: 5000,
    queryFn: async () => (await fetchActiveSession()) ?? null,
  });
  const sessionId = activeSession.data?.id;

  const myRecord = useQuery({
    queryKey: ["my-attendance", sessionId, user?.id],
    enabled: Boolean(sessionId && user?.id && !isStaff),
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("attendance")
        .select("id")
        .eq("session_id", sessionId!)
        .eq("student_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  useTrackSessionPresence(
    sessionId,
    user?.id,
    profile.data?.full_name ?? undefined,
    Boolean(myRecord.data),
    !isStaff,
  );

  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
