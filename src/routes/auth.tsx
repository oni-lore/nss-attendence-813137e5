import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuthUser } from "@/hooks/useAuth";
import { sensors } from "@/lib/sensors";
import { BLOOD_GROUPS, DEPARTMENTS, SEMESTERS } from "@/lib/member-options";
import { FormSelect } from "@/components/FormSelect";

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
  const [tab, setTab] = useState("signin");
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelHeight, setPanelHeight] = useState<number | undefined>(undefined);

  useEffect(() => {
    if (ready && user) navigate({ to: "/home", replace: true });
  }, [ready, user, navigate]);

  // Animate the card height between the sign-in and register panels.
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const measure = () => setPanelHeight(Math.ceil(el.getBoundingClientRect().height) + 6);
    const frame = requestAnimationFrame(measure);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [tab]);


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

    // Mic + location are mandatory: ask for both inside this user gesture and
    // refuse to create the account unless the browser reports both as granted.
    const granted = await sensors.start();
    sensors.release();
    if (granted.mic !== "on" || granted.location !== "on") {
      setLoading(false);
      const missing = [
        granted.mic !== "on" ? "microphone" : null,
        granted.location !== "on" ? "location" : null,
      ]
        .filter(Boolean)
        .join(" and ");
      toast.error(
        `Registration needs ${missing} access. Allow ${missing} in your browser, then tap Create account again.`,
      );
      return;
    }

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
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="signin">Sign in</TabsTrigger>
              <TabsTrigger value="signup">Register</TabsTrigger>
            </TabsList>

            <div
              className="auth-height overflow-hidden will-change-[height]"
              style={panelHeight === undefined ? undefined : { height: panelHeight }}
            >
              <div ref={panelRef} className="relative pb-1">

            <TabsContent value="signin" className="panel-fade">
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

            <TabsContent value="signup" className="panel-fade">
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
                  <FormSelect
                    id="su-dept"
                    label="Department"
                    name="department"
                    options={DEPARTMENTS}
                  />
                  <FormSelect
                    id="su-sem"
                    label="Semester"
                    name="year_of_study"
                    options={SEMESTERS.map((s) => ({ value: String(s), label: `Semester ${s}` }))}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="su-phone">Phone</Label>
                    <Input id="su-phone" name="phone" type="tel" inputMode="tel" />
                  </div>
                  <FormSelect
                    id="su-blood"
                    label="Blood group"
                    name="blood_group"
                    options={BLOOD_GROUPS}
                  />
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
              </div>
            </div>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
