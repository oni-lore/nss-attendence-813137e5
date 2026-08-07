import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { AudioLines, MapPin, ShieldCheck } from "lucide-react";
import { useAuthUser } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "NSS Attendance — Mark a whole unit in seconds" },
      {
        name: "description",
        content:
          "Attendance for NSS units using an inaudible tone from the faculty member's phone. No QR codes, no roll call, no queues.",
      },
      { property: "og:title", content: "NSS Attendance — Mark a whole unit in seconds" },
      {
        property: "og:description",
        content:
          "The faculty member's phone plays a tone only phones can hear. Every volunteer's phone decodes it and marks them present.",
      },
    ],
  }),
  component: Landing,
});

function Landing() {
  const { user, ready } = useAuthUser();
  const navigate = useNavigate();

  useEffect(() => {
    if (ready && user) navigate({ to: "/home", replace: true });
  }, [ready, user, navigate]);

  return (
    <div className="min-h-screen bg-primary text-primary-foreground">
      <div className="mx-auto max-w-3xl px-5 py-16">
        <span className="inline-flex items-center gap-2 rounded-full bg-accent px-3 py-1 text-xs font-semibold uppercase tracking-widest text-accent-foreground">
          <AudioLines className="h-3.5 w-3.5" /> National Service Scheme
        </span>
        <h1 className="mt-6 text-4xl font-bold leading-tight sm:text-5xl">
          Attendance that takes ten seconds for the whole unit.
        </h1>
        <p className="mt-5 text-base leading-relaxed text-primary-foreground/80">
          The faculty member starts a session and their phone plays a tone too high for anyone to
          hear. Every volunteer's phone listens at the same time, decodes the rotating session
          code and marks them present automatically. No QR codes, no roll call, no queue.
        </p>

        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild size="lg" className="bg-accent text-accent-foreground hover:bg-accent/90">
            <Link to="/auth">Sign in or register</Link>
          </Button>
        </div>

        <div className="mt-14 grid gap-4 sm:grid-cols-3">
          {[
            {
              icon: AudioLines,
              title: "Inaudible tone",
              body: "18–19 kHz carrier spells out the live session code. Silent to people, loud to phones.",
            },
            {
              icon: MapPin,
              title: "Location backup",
              body: "If the tone can't be heard, a rotating code plus a GPS radius check does the job.",
            },
            {
              icon: ShieldCheck,
              title: "Proxy-resistant",
              body: "Codes rotate every 30 seconds and one phone can't mark two volunteers.",
            },
          ].map((item) => (
            <div key={item.title} className="rounded-xl bg-primary-foreground/5 p-5">
              <item.icon className="h-5 w-5 text-accent" />
              <h2 className="mt-3 font-display text-base font-semibold">{item.title}</h2>
              <p className="mt-1.5 text-sm text-primary-foreground/70">{item.body}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
