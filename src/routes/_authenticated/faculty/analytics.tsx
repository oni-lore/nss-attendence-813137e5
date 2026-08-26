import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { CalendarDays, Clock3, Download, Loader2, UserCheck, Users } from "lucide-react";
import * as XLSX from "xlsx";
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { DEPARTMENTS } from "@/lib/member-options";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";

export const Route = createFileRoute("/_authenticated/faculty/analytics")({
  head: () => ({
    meta: [
      { title: "Analytics — NSS Attendance" },
      {
        name: "description",
        content: "Unit-wide attendance trends, department breakdown and the defaulter list.",
      },
      { property: "og:title", content: "Analytics — NSS Attendance" },
      {
        property: "og:description",
        content: "Unit-wide attendance trends, department breakdown and the defaulter list.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AnalyticsPage,
});

type SessionRow = {
  id: string;
  started_at: string;
  events: { title: string; hours_credit: number } | null;
};
type AttendanceRow = { session_id: string; student_id: string; method: string };
type ProfileRow = {
  id: string;
  full_name: string;
  nss_id: string | null;
  roll_number: string | null;
  department: string | null;
  year_of_study: number | null;
};

const METHOD_META: Record<string, { label: string; color: string }> = {
  ultrasonic: { label: "Tone", color: "var(--chart-1)" },
  proximity: { label: "Code", color: "var(--chart-2)" },
  manual: { label: "Manual", color: "var(--chart-3)" },
};

const TOOLTIP_STYLE = {
  backgroundColor: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: "0.75rem",
  color: "var(--popover-foreground)",
  fontSize: "0.8rem",
} as const;

function AnalyticsPage() {
  const [threshold, setThreshold] = useState(50);

  const sessionsQ = useQuery({
    queryKey: ["analytics-sessions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sessions")
        .select("id, started_at, events(title, hours_credit)")
        .order("started_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as SessionRow[];
    },
  });

  const attendanceQ = useQuery({
    queryKey: ["analytics-attendance"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("attendance")
        .select("session_id, student_id, method");
      if (error) throw error;
      return (data ?? []) as AttendanceRow[];
    },
  });

  const profilesQ = useQuery({
    queryKey: ["analytics-profiles"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, nss_id, roll_number, department, year_of_study");
      if (error) throw error;
      return (data ?? []) as ProfileRow[];
    },
  });

  const loading = sessionsQ.isLoading || attendanceQ.isLoading || profilesQ.isLoading;

  const analytics = useMemo(() => {
    const sessions = sessionsQ.data ?? [];
    const attendance = attendanceQ.data ?? [];
    const profiles = profilesQ.data ?? [];

    const sessionById = new Map(sessions.map((s) => [s.id, s]));
    const profileById = new Map(profiles.map((p) => [p.id, p]));
    const totalSessions = sessions.length;
    const totalHours = attendance.reduce(
      (sum, row) => sum + (sessionById.get(row.session_id)?.events?.hours_credit ?? 0),
      0,
    );
    const avgTurnout = totalSessions ? attendance.length / totalSessions : 0;

    const perSession = new Map<string, number>();
    for (const row of attendance) {
      perSession.set(row.session_id, (perSession.get(row.session_id) ?? 0) + 1);
    }
    const trend = sessions.slice(-20).map((s) => ({
      label: new Date(s.started_at).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
      }),
      present: perSession.get(s.id) ?? 0,
    }));

    const deptMap = new Map<string, { present: number; hours: number }>();
    for (const row of attendance) {
      const dept = profileById.get(row.student_id)?.department || "Other";
      const entry = deptMap.get(dept) ?? { present: 0, hours: 0 };
      entry.present += 1;
      entry.hours += sessionById.get(row.session_id)?.events?.hours_credit ?? 0;
      deptMap.set(dept, entry);
    }
    const departments = [...DEPARTMENTS, "Other"]
      .filter((d) => d !== "Other" || deptMap.has(d))
      .map((d) => ({ department: d, ...(deptMap.get(d) ?? { present: 0, hours: 0 }) }));

    const methodCounts = new Map<string, number>();
    for (const row of attendance) {
      methodCounts.set(row.method, (methodCounts.get(row.method) ?? 0) + 1);
    }
    const methods = Object.entries(METHOD_META)
      .map(([key, meta]) => ({
        name: meta.label,
        value: methodCounts.get(key) ?? 0,
        color: meta.color,
      }))
      .filter((m) => m.value > 0);

    // One session counts once per volunteer even if a duplicate row slipped in.
    const attendedByStudent = new Map<string, { sessions: Set<string>; hours: number }>();
    for (const row of attendance) {
      const entry =
        attendedByStudent.get(row.student_id) ?? { sessions: new Set<string>(), hours: 0 };
      if (!entry.sessions.has(row.session_id)) {
        entry.sessions.add(row.session_id);
        entry.hours += sessionById.get(row.session_id)?.events?.hours_credit ?? 0;
      }
      attendedByStudent.set(row.student_id, entry);
    }

    const volunteers = profiles
      .map((p) => {
        const entry = attendedByStudent.get(p.id);
        const attended = entry?.sessions.size ?? 0;
        return {
          ...p,
          attended,
          hours: entry?.hours ?? 0,
          pct: totalSessions ? Math.round((attended / totalSessions) * 100) : 0,
        };
      })
      .sort(
        (a, b) =>
          (a.department ?? "").localeCompare(b.department ?? "") ||
          a.full_name.localeCompare(b.full_name),
      );

    const defaulters = volunteers.filter((v) => v.pct < threshold).sort((a, b) => a.pct - b.pct);

    return {
      totalSessions,
      totalHours,
      avgTurnout,
      volunteerCount: profiles.length,
      trend,
      departments,
      methods,
      volunteers,
      defaulters,
    };
  }, [sessionsQ.data, attendanceQ.data, profilesQ.data, threshold]);

  function exportSemester() {
    const rows = analytics.volunteers.map((v) => ({
      Name: v.full_name,
      "NSS ID": v.nss_id ?? "",
      "Roll number": v.roll_number ?? "",
      Department: v.department ?? "",
      Semester: v.year_of_study ?? "",
      "Sessions attended": v.attended,
      "Attendance %": v.pct,
      "Hours credited": v.hours,
    }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    sheet["!cols"] = [
      { wch: 26 },
      { wch: 14 },
      { wch: 12 },
      { wch: 16 },
      { wch: 10 },
      { wch: 18 },
      { wch: 13 },
      { wch: 14 },
    ];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Semester report");
    XLSX.writeFile(book, "nss-semester-report.xlsx");
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Crunching the numbers…
      </div>
    );
  }

  const stats = [
    { icon: CalendarDays, label: "Sessions held", value: String(analytics.totalSessions) },
    { icon: Clock3, label: "Hours credited", value: String(analytics.totalHours) },
    {
      icon: UserCheck,
      label: "Avg turnout",
      value: analytics.avgTurnout.toFixed(1),
    },
    { icon: Users, label: "Volunteers", value: String(analytics.volunteerCount) },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold">Analytics</h1>
          <p className="text-sm text-muted-foreground">
            How the whole unit is doing across every session.
          </p>
        </div>
        <Button variant="secondary" onClick={exportSemester} disabled={analytics.volunteerCount === 0}>
          <Download className="h-4 w-4" /> Export semester report
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((stat, index) => (
          <Card
            key={stat.label}
            className="glass-hoverable rise-in"
            style={{ animationDelay: `${index * 45}ms` }}
          >
            <CardContent className="flex flex-col gap-2 p-4">
              <span className="flex items-center gap-1.5 text-xs uppercase tracking-widest text-muted-foreground">
                <stat.icon className="h-3.5 w-3.5" /> {stat.label}
              </span>
              <span className="tnum font-display text-3xl font-bold">{stat.value}</span>
            </CardContent>
          </Card>
        ))}
      </div>

      {analytics.totalSessions === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No sessions yet — charts will appear once attendance has been taken.
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader className="pb-2">
                <CardTitle className="font-display text-base">Attendance trend</CardTitle>
                <CardDescription>Volunteers present per session (latest 20).</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={analytics.trend} margin={{ left: -18, right: 4, top: 4 }}>
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "var(--muted)" }} />
                    <Bar dataKey="present" fill="var(--chart-1)" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="font-display text-base">How volunteers check in</CardTitle>
                <CardDescription>Tone vs code vs manual entries.</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={180}>
                  <PieChart>
                    <Pie
                      data={analytics.methods}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={3}
                      strokeWidth={0}
                    >
                      {analytics.methods.map((m) => (
                        <Cell key={m.name} fill={m.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1">
                  {analytics.methods.map((m) => (
                    <span
                      key={m.name}
                      className="flex items-center gap-1.5 text-xs text-muted-foreground"
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: m.color }}
                      />
                      {m.name} · {m.value}
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="font-display text-base">By department</CardTitle>
              <CardDescription>Check-ins and credited hours per department.</CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer
                width="100%"
                height={Math.max(160, analytics.departments.length * 42)}
              >
                <BarChart
                  data={analytics.departments}
                  layout="vertical"
                  margin={{ left: 12, right: 12, top: 4 }}
                >
                  <XAxis type="number" hide />
                  <YAxis
                    type="category"
                    dataKey="department"
                    width={104}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "var(--muted)" }} />
                  <Bar
                    dataKey="present"
                    name="Check-ins"
                    fill="var(--chart-2)"
                    radius={[0, 6, 6, 0]}
                  />
                  <Bar
                    dataKey="hours"
                    name="Hours"
                    fill="var(--chart-3)"
                    radius={[0, 6, 6, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="font-display text-base">Needs attention</CardTitle>
                  <CardDescription>
                    Volunteers below {threshold}% attendance ({analytics.defaulters.length} of{" "}
                    {analytics.volunteerCount}).
                  </CardDescription>
                </div>
                <div className="flex w-48 items-center gap-3">
                  <span className="tnum text-xs text-muted-foreground">{threshold}%</span>
                  <Slider
                    value={[threshold]}
                    onValueChange={(v) => setThreshold(v[0] ?? 50)}
                    min={10}
                    max={100}
                    step={5}
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent className="divide-y divide-border">
              {analytics.defaulters.map((v) => (
                <div key={v.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{v.full_name || "Unnamed"}</p>
                    <p className="text-xs text-muted-foreground">
                      {v.nss_id || "—"} · {v.department || "—"}
                    </p>
                  </div>
                  <span className="tnum shrink-0 text-xs text-muted-foreground">
                    {v.attended}/{analytics.totalSessions} sessions ·{" "}
                    <span className="font-semibold text-destructive">{v.pct}%</span>
                  </span>
                </div>
              ))}
              {analytics.defaulters.length === 0 && (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Nobody is below {threshold}% — the unit is in good shape.
                </p>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
