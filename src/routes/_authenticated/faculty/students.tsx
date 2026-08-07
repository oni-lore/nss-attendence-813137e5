import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuthUser, useRoles } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/_authenticated/faculty/students")({
  component: StudentsPage,
});

function StudentsPage() {
  const { user } = useAuthUser();
  const { data: myRoles } = useRoles(user?.id);
  const isAdmin = Boolean(myRoles?.includes("admin"));
  const queryClient = useQueryClient();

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

  const roles = useQuery({
    queryKey: ["all-roles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("user_roles").select("user_id, role");
      if (error) throw error;
      return data ?? [];
    },
  });

  const toggleFaculty = useMutation({
    mutationFn: async ({ userId, make }: { userId: string; make: boolean }) => {
      if (make) {
        const { error } = await supabase
          .from("user_roles")
          .insert({ user_id: userId, role: "moderator" });
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("user_roles")
          .delete()
          .eq("user_id", userId)
          .eq("role", "moderator");
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Roles updated.");
      void queryClient.invalidateQueries({ queryKey: ["all-roles"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  function rolesFor(id: string) {
    return (roles.data ?? []).filter((r) => r.user_id === id).map((r) => r.role as string);
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="font-display text-base">
          Volunteers ({students.data?.length ?? 0})
        </CardTitle>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        {(students.data ?? []).map((s) => {
          const list = rolesFor(s.id);
          const isFaculty = list.includes("moderator") || list.includes("admin");
          return (
            <div key={s.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 font-medium">
                  {s.full_name || "Unnamed"}
                  {list.includes("admin") && <Badge>Admin</Badge>}
                  {list.includes("moderator") && <Badge variant="secondary">Faculty</Badge>}
                </p>
                <p className="text-xs text-muted-foreground">
                  {s.nss_id || "—"} · {s.department || "—"} · Year {s.year_of_study || "—"}
                  {s.blood_group ? ` · ${s.blood_group}` : ""}
                </p>
              </div>
              {isAdmin && !list.includes("admin") && (
                <Button
                  size="sm"
                  variant={isFaculty ? "outline" : "secondary"}
                  disabled={toggleFaculty.isPending}
                  onClick={() =>
                    toggleFaculty.mutate({ userId: s.id, make: !isFaculty })
                  }
                >
                  {isFaculty ? "Remove faculty" : "Make faculty"}
                </Button>
              )}
            </div>
          );
        })}
        {students.data?.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">No volunteers yet.</p>
        )}
      </CardContent>
    </Card>
  );
}
