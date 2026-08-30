import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import {
  Award,
  HeartHandshake,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useAuthUser } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import nssLogoAsset from "@/assets/nss-logo.webp.asset.json";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "NSS Attendance — Narmada College of Science and Commerce" },
      {
        name: "description",
        content:
          "NSS attendance for Narmada College of Science and Commerce. Built for volunteers, run by the unit.",
      },
      {
        property: "og:title",
        content: "NSS Attendance — Narmada College of Science and Commerce",
      },
      {
        property: "og:description",
        content:
          "NSS attendance for Narmada College of Science and Commerce. Built for volunteers, run by the unit.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Landing,
});

const values = [
  {
    icon: HeartHandshake,
    title: "Service first",
    body: "Every session is a chance to serve the community and grow together.",
  },
  {
    icon: Award,
    title: "Leadership & discipline",
    body: "Build responsibility, punctuality and team spirit through regular activities.",
  },
  {
    icon: Users,
    title: "Community",
    body: "A single unit, moving in step — volunteers, faculty and the college as one.",
  },
  {
    icon: ShieldCheck,
    title: "Trust & transparency",
    body: "Attendance records that are fair, accurate and easy for everyone to rely on.",
  },
];

function Landing() {
  const { user, ready } = useAuthUser();
  const navigate = useNavigate();

  useEffect(() => {
    if (ready && user) navigate({ to: "/home", replace: true });
  }, [ready, user, navigate]);

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden text-foreground">
      {/* Playful ambient background */}
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div
          className="absolute -left-20 -top-20 h-[28rem] w-[28rem] rounded-full bg-primary/18 blur-[100px] float-orb"
          style={{ animationDelay: "0s" }}
        />
        <div
          className="absolute -right-24 top-1/3 h-[24rem] w-[24rem] rounded-full bg-accent/14 blur-[90px] float-orb-slow"
          style={{ animationDelay: "-6s" }}
        />
        <div
          className="absolute bottom-0 left-1/3 h-[22rem] w-[22rem] rounded-full bg-success/10 blur-[80px] float-orb"
          style={{ animationDelay: "-12s" }}
        />
      </div>

      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5">
        <span className="flex items-center gap-2 font-display text-lg font-bold">
          <img
            src={nssLogoAsset.url}
            alt="National Service Scheme logo"
            className="h-9 w-9 rounded-full gentle-pulse"
          />
          NSS Attendance
        </span>
        <Button asChild variant="ghost" size="sm">
          <Link to="/auth">Sign in</Link>
        </Button>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-5">
        <section className="page-enter mx-auto max-w-3xl py-14 text-center sm:py-20">
          <img
            src={nssLogoAsset.url}
            alt="National Service Scheme — राष्ट्रीय सेवा योजना"
            className="mx-auto h-28 w-28 rounded-full shadow-2xl ring-2 ring-white/25 gentle-pulse sm:h-32 sm:w-32"
          />
          <span className="mt-6 inline-flex items-center gap-2 rounded-full bg-accent px-3 py-1 text-xs font-semibold uppercase tracking-widest text-accent-foreground">
            National Service Scheme
          </span>
          <h1 className="mt-6 font-display text-4xl font-bold leading-tight sm:text-6xl">
            One moment. Everyone counted.
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-foreground/75">
            Built for the NSS unit at Narmada College of Science and Commerce.
            Simple, fair attendance so the focus stays on service.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button
              asChild
              size="lg"
              className="bg-accent text-accent-foreground hover:bg-accent/90"
            >
              <Link to="/auth">Sign in or register</Link>
            </Button>
          </div>
        </section>

        <section className="page-enter py-6" style={{ animationDelay: "120ms" }}>
          <div className="glass glass-hoverable rise-in mx-auto max-w-2xl rounded-3xl p-6 text-center sm:p-10">
            <img
              src={nssLogoAsset.url}
              alt="NSS emblem"
              className="mx-auto h-16 w-16 rounded-full ring-1 ring-white/20"
            />
            <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Narmada College Of Science and Commerce
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold sm:text-3xl">
              NSS Unit
            </h2>
            <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-foreground/70">
              &ldquo;Not Me, But You&rdquo; — the motto that guides every
              volunteer to serve with humility, commitment and pride.
            </p>
          </div>
        </section>

        <section className="py-10">
          <p className="text-center text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            What this unit stands for
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {values.map((value, index) => (
              <div
                key={value.title}
                className="glass glass-hoverable rise-in rounded-2xl p-5"
                style={{ animationDelay: `${180 + index * 60}ms` }}
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent/15 text-accent">
                  <value.icon className="h-4.5 w-4.5" />
                </span>
                <h2 className="mt-3 font-display text-base font-semibold">
                  {value.title}
                </h2>
                <p className="mt-1.5 text-sm text-foreground/70">
                  {value.body}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-border/60 py-6 text-center text-xs text-muted-foreground">
        Narmada College Of Science and Commerce · NSS Unit
      </footer>
    </div>
  );
}
