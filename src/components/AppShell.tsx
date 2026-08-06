import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Radio } from "lucide-react";
import type { ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuthUser, useIsStaff, useProfile } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const studentLinks = [
  { to: "/home", label: "Check in" },
  { to: "/attendance", label: "My attendance" },
  { to: "/profile", label: "Profile" },
] as const;

const staffLinks = [
  { to: "/moderator", label: "Sessions" },
  { to: "/moderator/students", label: "Volunteers" },
  { to: "/moderator/reports", label: "Reports" },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { user } = useAuthUser();
  const { isStaff } = useIsStaff(user?.id);
  const { data: profile } = useProfile(user?.id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const links = [...studentLinks, ...(isStaff ? staffLinks : [])];

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-primary text-primary-foreground">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <Link to="/home" className="flex items-center gap-2 font-display text-lg font-bold">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-foreground">
              <Radio className="h-4 w-4" />
            </span>
            NSS Attendance
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-sm opacity-80 sm:inline">
              {profile?.full_name || user?.email}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={signOut}
              className="text-primary-foreground hover:bg-primary-foreground/10"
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
              (link.to !== "/moderator" && pathname.startsWith(link.to)) ||
              (link.to === "/moderator" && pathname.startsWith("/moderator/session"));
            return (
              <Link
                key={link.to}
                to={link.to}
                className={cn(
                  "whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-accent text-accent-foreground"
                    : "text-primary-foreground/75 hover:bg-primary-foreground/10",
                )}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </div>
  );
}
