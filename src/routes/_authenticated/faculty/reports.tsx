import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChevronDown, Download } from "lucide-react";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/_authenticated/faculty/reports")({
  component: ReportsPage,
});

type EventInfo = { title: string; event_type: string; hours_credit: number } | null;

function ReportsPage() {
  const [openId, setOpenId] = useState<string | null>(null);

  const sessions = useQuery({
    queryKey: ["past-sessions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sessions")
        .select(
          "id, started_at, closed_at, radius_m, events(title, event_type, hours_credit), attendance(count)",
        )
        .order("started_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });

  const roster = useQuery({
    queryKey: ["report-roster", openId],
    enabled: Boolean(openId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("attendance")
        .select(
          "id, marked_at, method, distance_m, profiles!attendance_student_id_profiles_fkey(full_name, nss_id, department)",
        )
        .eq("session_id", openId!)
        // Newest check-in on top, older ones pushed down — a stack.
        .order("marked_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  function exportXlsx(title: string) {
    const rows = (roster.data ?? []).map((r) => {
      const p = r.profiles as unknown as {
        full_name: string;
        nss_id: string | null;
        department: string | null;
      } | null;
      return {
        Name: p?.full_name ?? "",
        "NSS ID": p?.nss_id ?? "",
        Department: p?.department ?? "",
        Method: r.method,
        "Distance (m)": r.distance_m == null ? "" : Math.round(r.distance_m),
        "Marked at": new Date(r.marked_at).toLocaleString(),
      };
    });
    const sheet = XLSX.utils.json_to_sheet(rows);
    sheet["!cols"] = [{ wch: 26 }, { wch: 14 }, { wch: 20 }, { wch: 12 }, { wch: 14 }, { wch: 22 }];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Attendance");
    XLSX.writeFile(
      book,
      `${title.replaceAll(/[^a-z0-9]+/gi, "-").toLowerCase()}-attendance.xlsx`,
    );
  }


  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="font-display text-base">Session reports</CardTitle>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        {(sessions.data ?? []).map((s, index) => {
          const event = s.events as EventInfo;
          const count = (s.attendance as { count: number }[] | null)?.[0]?.count ?? 0;
          const open = openId === s.id;
          const minutes = s.closed_at
            ? Math.max(
                1,
                Math.round(
                  (new Date(s.closed_at).getTime() - new Date(s.started_at).getTime()) / 60000,
                ),
              )
            : null;
          return (
            <div
              key={s.id}
              className="rise-in py-3"
              style={{ animationDelay: `${Math.min(index, 12) * 35}ms` }}
            >
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 text-left"
                onClick={() => setOpenId(open ? null : s.id)}
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{event?.title ?? "Session"}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(s.started_at).toLocaleString()}
                    {minutes ? ` · ${minutes} min` : " · live"}
                    {event ? ` · ${event.event_type} · ${event.hours_credit} h credit` : ""}
                  </p>
                </div>
                <span className="flex shrink-0 items-center gap-2 text-sm font-medium">
                  {count} present
                  <ChevronDown
                    className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}
                  />
                </span>
              </button>

              {open && (
                <div className="mt-3 rounded-xl border border-border/60 p-3">
                  <div className="mb-2 flex justify-end">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={(roster.data ?? []).length === 0}
                      onClick={() => exportXlsx(event?.title ?? "session")}
                    >
                      <Download className="h-4 w-4" /> Export Excel
                    </Button>
                  </div>
                  {(roster.data ?? []).map((r) => {
                    const p = r.profiles as unknown as {
                      full_name: string;
                      nss_id: string | null;
                      department: string | null;
                    } | null;
                    return (
                      <div key={r.id} className="flex items-center justify-between py-2 text-sm">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{p?.full_name ?? "Volunteer"}</p>
                          <p className="text-xs text-muted-foreground">
                            {p?.nss_id || "—"} · {p?.department || "—"} ·{" "}
                            {new Date(r.marked_at).toLocaleTimeString()}
                          </p>
                        </div>
                        <span className="text-xs uppercase tracking-wide text-muted-foreground">
                          {r.method}
                          {r.distance_m != null ? ` · ${Math.round(r.distance_m)} m` : ""}
                        </span>
                      </div>
                    );
                  })}
                  {roster.isLoading && (
                    <p className="py-3 text-sm text-muted-foreground">Loading…</p>
                  )}
                  {!roster.isLoading && (roster.data ?? []).length === 0 && (
                    <p className="py-3 text-sm text-muted-foreground">Nobody was marked.</p>
                  )}
                </div>
              )}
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
