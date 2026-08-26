import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import {
  AudioLines,
  CheckCircle2,
  MapPin,
  Radio,
  ShieldCheck,
  Smartphone,
  Speaker,
} from "lucide-react";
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
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Landing,
});

const steps = [
  {
    icon: Speaker,
    title: "Faculty starts a session",
    body: "One tap opens a live session and the phone begins broadcasting an inaudible tone.",
  },
  {
    icon: Smartphone,
    title: "Volunteers hold their phones up",
    body: "Every phone nearby listens, decodes the rotating beacon and submits on its own.",
  },
  {
    icon: CheckCircle2,
    title: "Everyone is marked present",
    body: "Location, signal strength and device checks run silently to keep proxies out.",
  },
];

const features = [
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
];

function Landing() {
  const { user, ready } = useAuthUser();
  const navigate = useNavigate();

  useEffect(() => {
    if (ready && user) navigate({ to: "/home", replace: true });
  }, [ready, user, navigate]);

  return (
    <div className="flex min-h-screen flex-col text-foreground">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5">
        <span className="flex items-center gap-2 font-display text-lg font-bold">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-foreground">
            <Radio className="h-4 w-4" />
          </span>
          NSS Attendance
        </span>
        <Button asChild variant="ghost" size="sm">
          <Link to="/auth">Sign in</Link>
        </Button>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-5">
        <section className="page-enter mx-auto max-w-3xl py-14 text-center sm:py-20">
          <span className="inline-flex items-center gap-2 rounded-full bg-accent px-3 py-1 text-xs font-semibold uppercase tracking-widest text-accent-foreground">
            <AudioLines className="h-3.5 w-3.5" /> National Service Scheme
          </span>
          <h1 className="mt-6 font-display text-4xl font-bold leading-tight sm:text-6xl">
            Attendance that takes ten seconds for the whole unit.
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-foreground/75">
            The faculty member starts a session and their phone plays a tone too high for anyone
            to hear. Every volunteer's phone listens at the same time, decodes the rotating
            session code and marks them present automatically.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button
              asChild
              size="lg"
              className="bg-accent text-accent-foreground hover:bg-accent/90"
            >
              <Link to="/auth">Sign in or register</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <a href="#how-it-works">How it works</a>
            </Button>
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-8 py-8">
          <p className="text-center text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            How it works
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {steps.map((step, index) => (
              <div
                key={step.title}
                className="glass glass-hoverable rise-in rounded-2xl p-5"
                style={{ animationDelay: `${index * 60}ms` }}
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent/15 text-accent">
                  <step.icon className="h-4.5 w-4.5" />
                </span>
                <p className="tnum mt-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  Step {index + 1}
                </p>
                <h2 className="mt-1 font-display text-base font-semibold">{step.title}</h2>
                <p className="mt-1.5 text-sm text-foreground/70">{step.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="py-10">
          <p className="text-center text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Built for the field
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {features.map((feature, index) => (
              <div
                key={feature.title}
                className="glass glass-hoverable rise-in rounded-2xl p-5"
                style={{ animationDelay: `${index * 60}ms` }}
              >
                <feature.icon className="h-5 w-5 text-accent" />
                <h2 className="mt-3 font-display text-base font-semibold">{feature.title}</h2>
                <p className="mt-1.5 text-sm text-foreground/70">{feature.body}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-border/60 py-6 text-center text-xs text-muted-foreground">
        NSS Unit · Attendance, sorted.
      </footer>
    </div>
  );
}
