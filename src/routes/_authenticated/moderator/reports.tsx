import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/_authenticated/moderator/reports")({
  component: ReportsPage,
});

function ReportsPage() {
  const sessions = useQuery({
    queryKey: ["past-sessions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sessions")
        .select("id, started_at, closed_at, events(title), attendance(count)")
        .order("started_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="font-display text-base">Session reports</CardTitle>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        {(sessions.data ?? []).map((s) => {
          const event = s.events as { title: string } | null;
          const count = (s.attendance as { count: number }[] | null)?.[0]?.count ?? 0;
          return (
            <div key={s.id} className="flex items-center justify-between py-3">
              <div>
                <p className="font-medium">{event?.title ?? "Session"}</p>
                <p className="text-xs text-muted-foreground">
                  {new Date(s.started_at).toLocaleString()}
                  {s.closed_at ? "" : " · live"}
                </p>
              </div>
              <span className="text-sm font-medium">{count} present</span>
            </div>
          );
        })}
        {sessions.data?.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">No sessions yet.</p>
        )}
      </CardContent>
    </Card>
  );
}
