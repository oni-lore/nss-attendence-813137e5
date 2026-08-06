import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/_authenticated/moderator/students")({
  component: StudentsPage,
});

function StudentsPage() {
  const students = useQuery({
    queryKey: ["all-volunteers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, nss_id, department, year_of_study, phone, blood_group")
        .order("full_name");
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="font-display text-base">
          Volunteers ({students.data?.length ?? 0})
        </CardTitle>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        {(students.data ?? []).map((s) => (
          <div key={s.id} className="flex items-center justify-between py-3">
            <div>
              <p className="font-medium">{s.full_name}</p>
              <p className="text-xs text-muted-foreground">
                {s.nss_id} · {s.department || "—"} · Year {s.year_of_study || "—"}
              </p>
            </div>
            <span className="text-xs text-muted-foreground">{s.blood_group || ""}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
