import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuthUser } from "@/hooks/useAuth";
import { sensors } from "@/lib/sensors";
import { BLOOD_GROUPS, DEPARTMENTS, SEMESTERS } from "@/lib/member-options";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — NSS Attendance" },
      { name: "description", content: "Sign in or register as an NSS volunteer to mark attendance." },
      { property: "og:title", content: "Sign in — NSS Attendance" },
      { property: "og:description", content: "Sign in or register as an NSS volunteer." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { user, ready } = useAuthUser();
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (ready && user) navigate({ to: "/home", replace: true });
  }, [ready, user, navigate]);

  async function handleSignIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    if (error) {
      setLoading(false);
      toast.error(error.message);
      return;
    }
    // Re-arm the sensors inside the click that signed the user in.
    await sensors.start();
    sensors.release();
    setLoading(false);
    navigate({ to: "/home" });
  }

  async function handleSignUp(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setLoading(true);
    const { data, error } = await supabase.auth.signUp({
      email: String(form.get("email")),
      password: String(form.get("password")),
      options: {
        emailRedirectTo: window.location.origin,
        data: {
          full_name: String(form.get("full_name") ?? ""),
          nss_id: String(form.get("nss_id") ?? ""),
          roll_number: String(form.get("roll_number") ?? ""),
          department: String(form.get("department") ?? ""),
          year_of_study: String(form.get("year_of_study") ?? ""),
          phone: String(form.get("phone") ?? ""),
          blood_group: String(form.get("blood_group") ?? ""),
        },
      },
    });
    if (error) {
      setLoading(false);
      toast.error(error.message);
      return;
    }
    // Ask for mic + location once, right here inside the user gesture. The
    // browser remembers the grant, so later visits turn both on silently.
    const granted = await sensors.start();
    sensors.release();
    if (granted.mic !== "on" || granted.location !== "on") {
      toast.warning("Allow microphone and location so attendance can mark you automatically.");
    }
    setLoading(false);
    if (data.session) {
      navigate({ to: "/home" });
    } else {
      toast.success("Check your email to confirm your account, then sign in.");
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="font-display text-2xl">NSS Attendance</CardTitle>
          <CardDescription>Sign in with your volunteer account.</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="signin">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="signin">Sign in</TabsTrigger>
              <TabsTrigger value="signup">Register</TabsTrigger>
            </TabsList>

            <TabsContent value="signin">
              <form onSubmit={handleSignIn} className="space-y-4 pt-4">
                <div className="space-y-1.5">
                  <Label htmlFor="si-email">Email</Label>
                  <Input id="si-email" name="email" type="email" required autoComplete="email" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="si-password">Password</Label>
                  <Input
                    id="si-password"
                    name="password"
                    type="password"
                    required
                    autoComplete="current-password"
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? "Signing in…" : "Sign in"}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="signup">
              <form onSubmit={handleSignUp} className="space-y-3 pt-4">
                <div className="space-y-1.5">
                  <Label htmlFor="su-name">Full name</Label>
                  <Input id="su-name" name="full_name" required />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="su-nss">NSS ID</Label>
                    <Input id="su-nss" name="nss_id" required />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="su-roll">Roll number</Label>
                    <Input id="su-roll" name="roll_number" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="su-dept">Department</Label>
                    <select
                      id="su-dept"
                      name="department"
                      defaultValue=""
                      className="h-9 w-full rounded-md border border-input bg-input/40 backdrop-blur px-3 text-sm"
                    >
                      <option value="">Select</option>
                      {DEPARTMENTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="su-sem">Semester</Label>
                    <select
                      id="su-sem"
                      name="year_of_study"
                      defaultValue=""
                      className="h-9 w-full rounded-md border border-input bg-input/40 backdrop-blur px-3 text-sm"
                    >
                      <option value="">Select</option>
                      {SEMESTERS.map((s) => (
                        <option key={s} value={s}>
                          Semester {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="su-phone">Phone</Label>
                    <Input id="su-phone" name="phone" type="tel" inputMode="tel" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="su-blood">Blood group</Label>
                    <select
                      id="su-blood"
                      name="blood_group"
                      defaultValue=""
                      className="h-9 w-full rounded-md border border-input bg-input/40 backdrop-blur px-3 text-sm"
                    >
                      <option value="">Select</option>
                      {BLOOD_GROUPS.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="su-email">Email</Label>
                  <Input id="su-email" name="email" type="email" required autoComplete="email" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="su-password">Password</Label>
                  <Input
                    id="su-password"
                    name="password"
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? "Creating account…" : "Create account"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
