import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuthUser } from "@/hooks/useAuth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/_authenticated/attendance")({
  component: MyAttendance,
});

function MyAttendance() {
  const { user } = useAuthUser();
  const records = useQuery({
    queryKey: ["my-records", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("attendance")
        .select("id, marked_at, method, sessions(events(title, hours_credit))")
        .eq("student_id", user!.id)
        .order("marked_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const totalHours = (records.data ?? []).reduce((sum, row) => {
    const session = row.sessions as { events?: { hours_credit: number } } | null;
    return sum + (session?.events?.hours_credit ?? 0);
  }, 0);

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardDescription className="uppercase tracking-widest">Total credit</CardDescription>
          <CardTitle className="tnum font-display text-4xl">{totalHours} hours</CardTitle>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="font-display text-base">History</CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-border">
          {(records.data ?? []).map((row, index) => {
            const session = row.sessions as { events?: { title: string; hours_credit: number } } | null;
            return (
              <div
                key={row.id}
                className="rise-in flex items-center justify-between py-3"
                style={{ animationDelay: `${Math.min(index, 12) * 35}ms` }}
              >
                <div>
                  <p className="font-medium">{session?.events?.title ?? "Session"}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(row.marked_at).toLocaleString()}
                  </p>
                </div>
                <span className="text-sm font-medium">{session?.events?.hours_credit ?? 0} h</span>
              </div>
            );
          })}
          {records.data?.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">No attendance yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
