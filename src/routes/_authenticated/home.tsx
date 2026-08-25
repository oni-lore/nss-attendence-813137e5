import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import { AudioLines, CheckCircle2, Loader2, MapPin, Radar } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getDeviceHash, useAuthUser, useIsStaff } from "@/hooks/useAuth";
import { UltrasonicListener, type SignalReading } from "@/lib/ultrasonic";
import { sensors } from "@/lib/sensors";
import { getPosition } from "@/lib/geo";
import { checkIn, getActiveSession } from "@/lib/attendance.functions";
import { MicDiagnostics } from "@/components/MicDiagnostics";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";

export const Route = createFileRoute("/_authenticated/home")({
  component: StudentHome,
});

type Status = "idle" | "listening" | "submitting" | "present";

function StudentHome() {
  const { user } = useAuthUser();
  const { isStaff } = useIsStaff(user?.id);
  const queryClient = useQueryClient();
  const submitCheckIn = useServerFn(checkIn);
  const [status, setStatus] = useState<Status>("idle");
  const [hearing, setHearing] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [manualCode, setManualCode] = useState("");
  const [signalStrength, setSignalStrength] = useState(0);
  const [frameProgress, setFrameProgress] = useState(0);
  const [reading, setReading] = useState<SignalReading | null>(null);
  const [lock, setLock] = useState<{
    candidate: string;
    confirmations: number;
    required: number;
  } | null>(null);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const listenerRef = useRef<UltrasonicListener | null>(null);
  const busyRef = useRef(false);

  const fetchActiveSession = useServerFn(getActiveSession);
  const activeSession = useQuery({
    queryKey: ["active-session"],
    refetchInterval: 5000,
    queryFn: async () => (await fetchActiveSession()) ?? null,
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
        .select("id, method, marked_at, distance_m")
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
    setSignalStrength(0);
    setFrameProgress(0);
    setReading(null);
    setLock(null);
  }, []);

  useEffect(() => stopListening, [stopListening]);

  const submit = useCallback(
    async (value: string, method: "ultrasonic" | "proximity", snrDb: number | null = null) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setStatus("submitting");
      try {
        // Location is now always required: the server checks the volunteer
        // against the faculty phone's live chunk, not just the venue.
        const coords = await getPosition().catch(() => null);
        const result = await submitCheckIn({
          data: {
            code: method === "proximity" ? value : null,
            beacon: method === "ultrasonic" ? value : null,
            latitude: coords?.latitude ?? null,
            longitude: coords?.longitude ?? null,
            accuracyM: coords?.accuracy ?? null,
            snrDb: method === "ultrasonic" ? snrDb : null,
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
          // The beacon rotates after every few volunteers — drop the stale
          // lock so the next tone is picked up straight away.
          listenerRef.current?.resetDecoder();
          setLock(null);
          setFrameProgress(0);
          setStatus(listenerRef.current ? "listening" : "idle");
          toast.error(result.reason);
        }
      } catch (error) {
        listenerRef.current?.resetDecoder();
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
    // Trigger the location permission popup inside the user gesture, before decoding starts.
    void sensors.enableLocation();
    const listener = new UltrasonicListener({
      onBeacon: (beacon, snrDb) => void submit(beacon, "ultrasonic", snrDb),

      onLevel: setHearing,
      onSignal: (signal) => {
        setSignalStrength((current) => current * 0.72 + signal.strength * 0.28);
        setFrameProgress(signal.frameProgress);
        setReading(signal);
        if (signal.confirmations > 0 && signal.candidate) {
          // Keep the lock line steady: never flicker away or count backwards.
          setLock((prev) => ({
            candidate: signal.candidate!,
            confirmations:
              prev && prev.candidate === signal.candidate
                ? Math.max(prev.confirmations, signal.confirmations)
                : signal.confirmations,
            required: signal.requiredConfirmations,
          }));
        }
      },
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
  const event = activeSession.data
    ? {
        title: activeSession.data.title,
        event_type: activeSession.data.eventType,
        hours_credit: activeSession.data.hoursCredit,
      }
    : undefined;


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
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <MapPin className="h-3.5 w-3.5" />
              {myRecord.data?.distance_m != null
                ? `Location verified · about ${Math.round(myRecord.data.distance_m)} m from the faculty phone`
                : activeSession.data?.requireLocation
                  ? "Location check pending"
                  : "Location check not required for this session"}
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center gap-5 py-10 text-center">
            <div className="signal-radar" aria-label={`Signal strength ${Math.round(signalStrength * 100)} percent`}>
              <span className="signal-radar__sweep" />
              <span className="signal-radar__ring signal-radar__ring--outer" />
              <span className="signal-radar__ring signal-radar__ring--inner" />
              {hearing && (
                <span
                  className="signal-radar__source"
                  style={{ opacity: 0.45 + signalStrength * 0.55 }}
                />
              )}
              <span className="signal-radar__core">
                {status === "submitting" ? (
                  <Loader2 className="h-8 w-8 animate-spin" />
                ) : status === "listening" ? (
                  <Radar className="h-8 w-8" />
                ) : (
                  <AudioLines className="h-8 w-8" />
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
                  {hearing ? "Signal found — decoding…" : "Scanning for the faculty phone…"}
                </p>
                <div className="w-full max-w-xs space-y-2" aria-live="polite">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Signal {Math.round(signalStrength * 100)}%</span>
                    <span>Decode {Math.round(frameProgress * 100)}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-success transition-[width] duration-150"
                      style={{ width: `${Math.round(signalStrength * 100)}%` }}
                    />
                  </div>
                  {lock && (
                    <p className="text-xs text-success">
                      Beacon {lock.candidate} locked · {lock.confirmations}/{lock.required}{" "}
                      confirmations
                    </p>
                  )}
                </div>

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
              onClick={() => {
                // Ask for location inside the user gesture so the code path is
                // verified against the faculty phone just like the tone path.
                void sensors.enableLocation();
                void submit(manualCode, "proximity");
              }}
            >
              Submit code
            </Button>
          </CardContent>
        </Card>
      )}

      {!alreadyPresent && isStaff && (
        <div className="space-y-3">
          <Button
            variant="ghost"
            size="sm"
            className="w-full"
            onClick={() => setShowDiagnostics((v) => !v)}
          >
            {showDiagnostics ? "Hide" : "Show"} microphone diagnostics
          </Button>
          {showDiagnostics && (
            <MicDiagnostics reading={reading} listening={status === "listening"} />
          )}
        </div>
      )}
    </div>
  );
}
