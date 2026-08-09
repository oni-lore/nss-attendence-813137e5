import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import { AudioLines, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getDeviceHash, useAuthUser } from "@/hooks/useAuth";
import { UltrasonicListener } from "@/lib/ultrasonic";
import { getPosition } from "@/lib/geo";
import { checkIn } from "@/lib/attendance.functions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";

export const Route = createFileRoute("/_authenticated/home")({
  component: StudentHome,
});

type Status = "idle" | "listening" | "submitting" | "present";

function StudentHome() {
  const { user } = useAuthUser();
  const queryClient = useQueryClient();
  const submitCheckIn = useServerFn(checkIn);
  const [status, setStatus] = useState<Status>("idle");
  const [hearing, setHearing] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [manualCode, setManualCode] = useState("");
  const listenerRef = useRef<UltrasonicListener | null>(null);
  const busyRef = useRef(false);

  const activeSession = useQuery({
    queryKey: ["active-session"],
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sessions")
        .select("id, started_at, radius_m, require_location, events(title, event_type, hours_credit)")
        .is("closed_at", null)
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const sessionId = activeSession.data?.id;

  const myRecord = useQuery({
    queryKey: ["my-attendance", sessionId, user?.id],
    enabled: Boolean(sessionId && user?.id),
    refetchInterval: 5000,
    queryFn: async () => {
      if (!sessionId || !user?.id) return null;
      const { data, error } = await supabase
        .from("attendance")
        .select("id, method, marked_at")
        .eq("session_id", sessionId)
        .eq("student_id", user.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const stopListening = useCallback(() => {
    listenerRef.current?.stop();
    listenerRef.current = null;
    setHearing(false);
  }, []);

  useEffect(() => stopListening, [stopListening]);

  const submit = useCallback(
    async (code: string, method: "ultrasonic" | "proximity") => {
      if (busyRef.current) return;
      busyRef.current = true;
      setStatus("submitting");
      try {
        // The decoded ultrasonic frame itself proves close physical proximity.
        // GPS remains mandatory for the manually entered fallback code only.
        const coords = method === "proximity" ? await getPosition() : null;
        const result = await submitCheckIn({
          data: {
            code,
            latitude: coords?.latitude ?? null,
            longitude: coords?.longitude ?? null,
            method,
            deviceHash: getDeviceHash(),
          },
        });
        if (result.ok) {
          stopListening();
          setStatus("present");
          toast.success("You are marked present.");
          void queryClient.invalidateQueries({ queryKey: ["my-attendance"] });
        } else {
          setStatus(listenerRef.current ? "listening" : "idle");
          toast.error(result.reason);
        }
      } catch (error) {
        setStatus(listenerRef.current ? "listening" : "idle");
        toast.error(error instanceof Error ? error.message : "Check-in failed.");
      } finally {
        busyRef.current = false;
      }
    },
    [submitCheckIn, queryClient, stopListening],
  );

  async function startListening() {
    setElapsed(0);
    setStatus("listening");
    const listener = new UltrasonicListener({
      onCode: (code) => void submit(code, "ultrasonic"),
      onLevel: setHearing,
    });
    try {
      await listener.start();
      listenerRef.current = listener;
    } catch (error) {
      setStatus("idle");
      toast.error(
        error instanceof Error
          ? `Microphone unavailable: ${error.message}`
          : "Microphone unavailable.",
      );
    }
  }

  useEffect(() => {
    if (status !== "listening") return;
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [status]);

  const alreadyPresent = Boolean(myRecord.data) || status === "present";
  const event = activeSession.data?.events as
    | { title: string; event_type: string; hours_credit: number }
    | undefined;

  if (activeSession.isLoading) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Looking for an active session…
      </div>
    );
  }

  if (!activeSession.data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="font-display">No session running</CardTitle>
          <CardDescription>
            When your faculty in-charge starts attendance, this page will light up automatically.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="pb-3">
          <CardDescription className="uppercase tracking-widest">Active session</CardDescription>
          <CardTitle className="font-display text-2xl">{event?.title ?? "NSS activity"}</CardTitle>
          <CardDescription>
            {event?.event_type} · {event?.hours_credit} hours credit
          </CardDescription>
        </CardHeader>
      </Card>

      {alreadyPresent ? (
        <Card className="border-success/40 bg-success/10">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <CheckCircle2 className="h-14 w-14 text-success" />
            <p className="font-display text-2xl font-semibold">You are marked present</p>
            <p className="text-sm text-muted-foreground">
              Recorded {myRecord.data?.method === "ultrasonic" ? "by tone" : "by proximity code"}.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center gap-5 py-10 text-center">
            <div className="relative flex h-32 w-32 items-center justify-center">
              {status === "listening" && (
                <span className="ping-ring absolute inset-0 rounded-full bg-accent/40" />
              )}
              <span
                className={
                  "relative flex h-28 w-28 items-center justify-center rounded-full " +
                  (hearing ? "bg-success text-success-foreground" : "bg-accent text-accent-foreground")
                }
              >
                {status === "submitting" ? (
                  <Loader2 className="h-10 w-10 animate-spin" />
                ) : (
                  <AudioLines className="h-10 w-10" />
                )}
              </span>
            </div>

            {status === "idle" && (
              <>
                <p className="max-w-sm text-sm text-muted-foreground">
                  Hold your phone up near the faculty phone and tap below. Your phone will listen for
                  the inaudible session tone and mark you present on its own.
                </p>
                <Button size="lg" onClick={startListening} className="w-full max-w-xs">
                  Mark me present
                </Button>
              </>
            )}

            {status === "listening" && (
              <>
                <p className="font-display text-lg font-semibold">
                  {hearing ? "Tone detected — decoding…" : "Listening for the session tone…"}
                </p>
                <p className="text-sm text-muted-foreground">
                  Move closer to the faculty member's phone. {elapsed}s
                </p>
                <Button variant="outline" onClick={() => { stopListening(); setStatus("idle"); }}>
                  Stop
                </Button>
              </>
            )}

            {status === "submitting" && <p className="text-sm text-muted-foreground">Marking you present…</p>}
          </CardContent>
        </Card>
      )}

      {!alreadyPresent && (elapsed > 10 || status === "idle") && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="font-display text-base">Can't hear the tone?</CardTitle>
            <CardDescription>
              Type the 6-digit code showing on the faculty member's phone. Your location is checked
              instead.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-4">
            <InputOTP maxLength={6} value={manualCode} onChange={setManualCode}>
              <InputOTPGroup>
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <InputOTPSlot key={i} index={i} />
                ))}
              </InputOTPGroup>
            </InputOTP>
            <Button
              variant="secondary"
              disabled={manualCode.length !== 6 || status === "submitting"}
              onClick={() => void submit(manualCode, "proximity")}
            >
              Submit code
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
