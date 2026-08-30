import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuthUser, useIsStaff, useProfile, useRoles } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { SensorStatus } from "@/components/SensorStatus";
import { cn } from "@/lib/utils";
import nssLogoAsset from "@/assets/nss-logo.webp.asset.json";

const studentLinks = [
  { to: "/home", label: "Check in" },
  { to: "/attendance", label: "My attendance" },
  { to: "/profile", label: "Profile" },
] as const;

const staffLinks = [
  { to: "/faculty", label: "Sessions" },
  { to: "/faculty/reports", label: "Reports" },
  { to: "/faculty/analytics", label: "Analytics" },
] as const;

const adminLinks = [{ to: "/faculty/students", label: "Members" }] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { user } = useAuthUser();
  const { isStaff } = useIsStaff(user?.id);
  const { data: roles } = useRoles(user?.id);
  const { data: profile } = useProfile(user?.id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const links = [
    ...studentLinks,
    ...(isStaff ? staffLinks : []),
    ...(roles?.includes("admin") ? adminLinks : []),
  ];

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-border glass-soft text-foreground">

        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <Link to="/home" className="flex items-center gap-2 font-display text-lg font-bold">
            <img
              src={nssLogoAsset.url}
              alt="NSS logo"
              className="h-8 w-8 rounded-full"
            />
            NSS Attendance
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <SensorStatus />
            <span className="hidden text-sm opacity-80 sm:inline">
              {profile?.full_name || user?.email}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={signOut}
              className="text-foreground hover:bg-foreground/10"
            >
              <LogOut className="h-4 w-4" />
              <span className="sr-only sm:not-sr-only">Sign out</span>
            </Button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-2 pb-2">
          {links.map((link) => {
            const active =
              pathname === link.to ||
              (link.to !== "/faculty" && pathname.startsWith(link.to));
            return (
              <Link
                key={link.to}
                to={link.to}
                className={cn(
                  "whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-accent text-accent-foreground"
                    : "text-foreground/70 hover:bg-foreground/10",
                )}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">
        <div key={pathname} className="page-enter">
          {children}
        </div>
      </main>
    </div>
  );
}
