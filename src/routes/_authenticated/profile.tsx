import { createFileRoute } from "@tanstack/react-router";
import { useAuthUser, useProfile } from "@/hooks/useAuth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/_authenticated/profile")({
  component: ProfilePage,
});

function ProfilePage() {
  const { user } = useAuthUser();
  const { data: profile } = useProfile(user?.id);

  const rows = [
    ["Name", profile?.full_name],
    ["NSS ID", profile?.nss_id],
    ["Roll number", profile?.roll_number],
    ["Department", profile?.department],
    ["Semester", profile?.year_of_study],
    ["Phone", profile?.phone],
    ["Blood group", profile?.blood_group],
    ["Email", user?.email],
  ] as const;

  return (
    <Card className="mx-auto max-w-lg">
      <CardHeader>
        <CardTitle className="font-display">Volunteer profile</CardTitle>
        <CardDescription>Details on record with your NSS unit.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between py-2.5 text-sm">
            <span className="text-muted-foreground">{label}</span>
            <span className="font-medium">{value || "—"}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
