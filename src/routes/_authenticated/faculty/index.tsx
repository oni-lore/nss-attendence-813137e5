import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { AudioLines, Loader2, ShieldAlert, Square, Users } from "lucide-react";
import { useSessionPresence } from "@/hooks/useSessionPresence";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { UltrasonicEmitter } from "@/lib/ultrasonic";
import { describeAccuracy, getPosition } from "@/lib/geo";
import {
  getSessionCode,
  startSession,
  updateSessionLocation,
  updateSessionSettings,
} from "@/lib/attendance.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";


function ManualAdd({ sessionId, markedIds }: { sessionId: string; markedIds: Set<string> }) {
  const queryClient = useQueryClient();
  const [term, setTerm] = useState("");
  const [saving, setSaving] = useState<string | null>(null);

  const volunteers = useQuery({
    queryKey: ["volunteer-directory"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, nss_id, department")
        .order("full_name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const query = term.trim().toLowerCase();
  const matches = (volunteers.data ?? [])
    .filter((v) => !markedIds.has(v.id))
    .filter((v) =>
      query.length === 0
        ? false
        : `${v.full_name ?? ""} ${v.nss_id ?? ""}`.toLowerCase().includes(query),
    )
    .slice(0, 6);

  async function addRecord(studentId: string) {
    setSaving(studentId);
    const { error } = await supabase.from("attendance").insert({
      session_id: sessionId,
      student_id: studentId,
      method: "manual",
    });
    setSaving(null);
    if (error) toast.error(error.message);
    else {
      toast.success("Marked present.");
      setTerm("");
      void queryClient.invalidateQueries({ queryKey: ["session-roster", sessionId] });
    }
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="font-display text-base">Add a record manually</CardTitle>
        <CardDescription>
          For volunteers whose phone could not hear the tone.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <Input
          placeholder="Search by name or NSS ID"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
        {matches.map((v) => (
          <div key={v.id} className="flex items-center justify-between gap-3 py-1.5">
            <div className="min-w-0">
              <p className="truncate font-medium">{v.full_name || "Unnamed"}</p>
              <p className="text-xs text-muted-foreground">
                {v.nss_id || "—"} · {v.department || "—"}
              </p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              disabled={saving === v.id}
              onClick={() => void addRecord(v.id)}
            >
              Mark present
            </Button>
          </div>
        ))}
        {query.length > 0 && matches.length === 0 && (
          <p className="py-2 text-sm text-muted-foreground">No matching volunteer.</p>
        )}
      </CardContent>
    </Card>
  );
}

export const Route = createFileRoute("/_authenticated/faculty/")({
  component: FacultySessionsPage,
});

function FacultySessionsPage() {
  const queryClient = useQueryClient();
  const runStart = useServerFn(startSession);
  const fetchCode = useServerFn(getSessionCode);
  const pushLocation = useServerFn(updateSessionLocation);
  const pushSettings = useServerFn(updateSessionSettings);
  const [busy, setBusy] = useState(false);
  const emitterRef = useRef<UltrasonicEmitter | null>(null);
  const [boost, setBoost] = useState(false);
  const autoStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [broadcasting, setBroadcasting] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [zoneMoved, setZoneMoved] = useState<string | null>(null);
  const [fixAccuracy, setFixAccuracy] = useState<number | null>(null);
  const [recentring, setRecentring] = useState(false);

  const session = useQuery({
    queryKey: ["moderator-active-session"],
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sessions")
        .select(
          "id, started_at, beacon, beacon_marks, beacon_rotate_every, chunk_radius_m, min_snr_db, movement_threshold_m, location_updated_at, latitude, longitude, location_accuracy_m, require_location, events(title)",
        )
        .is("closed_at", null)
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const sessionId = session.data?.id;
  const beacon = session.data?.beacon ?? null;
  const beaconRef = useRef<string | null>(null);
  beaconRef.current = beacon;

  const chunkRadius = session.data?.chunk_radius_m ?? 30;
  const minSnr = session.data?.min_snr_db ?? 9;
  const requireLocation = session.data?.require_location ?? true;
  const zoneAnchored = session.data?.latitude != null && session.data?.longitude != null;
  const accuracyInfo = describeAccuracy(fixAccuracy);

  // Layer 1 heartbeat: the attendance zone follows the faculty phone, and only
  // re-centres once the faculty has really moved (the server decides). A fix
  // that is too rough to be GPS is rejected server-side instead of dragging the
  // zone to a Wi-Fi guess kilometres away.
  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    const beat = async () => {
      try {
        const coords = await getPosition();
        if (!coords || cancelled) return;
        setFixAccuracy(coords.accuracy);
        const result = await pushLocation({
          data: {
            sessionId,
            latitude: coords.latitude,
            longitude: coords.longitude,
            accuracyM: coords.accuracy,
          },
        });
        if (!cancelled && result.moved) {
          setZoneMoved(new Date().toLocaleTimeString());
        }
      } catch {
        /* transient GPS or network hiccup */
      }
    };
    void beat();
    const t = setInterval(beat, 15_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [sessionId, pushLocation]);

  const flags = useQuery({
    queryKey: ["session-flags", sessionId],
    enabled: Boolean(sessionId),
    refetchInterval: 8000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("attendance_flags")
        .select("id, reason, details, created_at, student_id, profiles:student_id(full_name, nss_id)")
        .eq("session_id", sessionId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });




  const roster = useQuery({
    queryKey: ["session-roster", sessionId],
    enabled: Boolean(sessionId),
    refetchInterval: 4000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("attendance")
        .select("id, student_id, method, marked_at, profiles(full_name, nss_id)")
        .eq("session_id", sessionId!)
        .order("marked_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  // Live presence: who's on the site right now, anywhere in the app.
  const online = useSessionPresence(sessionId);

  const members = useQuery({
    queryKey: ["member-count"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("profiles")
        .select("id", { count: "exact", head: true });
      if (error) throw error;
      return count ?? 0;
    },
  });

  // Refresh the rotating code every few seconds while a session is live.
  useEffect(() => {
    if (!sessionId) {
      setCode(null);
      return;
    }
    let cancelled = false;
    const tick = async () => {
      try {
        const result = await fetchCode({ data: { sessionId } });
        if (!cancelled) {
          setCode(result.code);
        }
      } catch {
        /* transient */
      }
    };
    void tick();
    const t = setInterval(tick, 5000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [sessionId, fetchCode]);

  useEffect(() => () => emitterRef.current?.stop(), []);

  /** Force the zone centre onto the current fix — the escape hatch when a
   *  session was opened on a device that only had a Wi-Fi guess. */
  async function recentreZone() {
    if (!sessionId) return;
    setRecentring(true);
    try {
      const coords = await getPosition(15_000, true);
      if (!coords) {
        toast.error("No location fix available.");
        return;
      }
      setFixAccuracy(coords.accuracy);
      const result = await pushLocation({
        data: {
          sessionId,
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracyM: coords.accuracy,
          force: true,
        },
      });
      if (result.rejected === "accuracy") {
        toast.error(
          "This device only has a rough Wi-Fi position, not GPS. Use a phone outdoors, or turn location checking off.",
        );
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["moderator-active-session"] });
      setZoneMoved(new Date().toLocaleTimeString());
      toast.success("Attendance zone re-centred here.");
    } catch {
      toast.error("Could not re-centre the zone.");
    } finally {
      setRecentring(false);
    }
  }

  async function handleStart(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    try {
      const coords = await getPosition(15_000, true);
      setFixAccuracy(coords?.accuracy ?? null);
      const started = await runStart({
        data: {
          title: String(form.get("title")),
          eventType: String(form.get("event_type") || "regular"),
          hoursCredit: Number(form.get("hours") || 2),
          latitude: coords?.latitude ?? null,
          longitude: coords?.longitude ?? null,
          accuracyM: coords?.accuracy ?? null,
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["moderator-active-session"] });
      if (!started.locationAnchored) {
        toast.warning(
          "Session started without a location zone — this device could not get a real GPS fix. Volunteers are verified by tone, closeness and device instead.",
        );
      } else {
        toast.success("Session started.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start session.");
    } finally {
      setBusy(false);
    }
  }

  function stopBroadcast() {
    if (autoStopRef.current) clearTimeout(autoStopRef.current);
    autoStopRef.current = null;
    emitterRef.current?.stop();
    emitterRef.current = null;
    setBroadcasting(false);
  }

  async function toggleBroadcast() {
    if (broadcasting) {
      stopBroadcast();
      return;
    }
    if (!beacon) return;
    try {
      const emitter = new UltrasonicEmitter(() => beaconRef.current);
      emitter.setBoost(boost);
      await emitter.start();
      emitterRef.current = emitter;
      setBroadcasting(true);
      // Rest the speaker: stop on its own after 5 minutes of broadcasting.
      autoStopRef.current = setTimeout(() => {
        stopBroadcast();
        toast.info("Broadcast paused after 5 minutes. Tap to resume.");
      }, 5 * 60 * 1000);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not play the tone.");
    }
  }


  async function endSession() {
    if (!sessionId) return;
    stopBroadcast();

    const { error } = await supabase
      .from("sessions")
      .update({ closed_at: new Date().toISOString() })
      .eq("id", sessionId);
    if (error) toast.error(error.message);
    else {
      toast.success("Session closed.");
      void queryClient.invalidateQueries({ queryKey: ["moderator-active-session"] });
    }
  }

  if (session.isLoading) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    );
  }

  if (!session.data) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardHeader>
          <CardTitle className="font-display">Start an attendance session</CardTitle>
          <CardDescription>
            Volunteers nearby will hear the tone and be marked automatically.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleStart} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="title">Activity title</Label>
              <Input id="title" name="title" required placeholder="Village cleanliness drive" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="event_type">Type</Label>
                <Input id="event_type" name="event_type" defaultValue="regular" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hours">Hours credit</Label>
                <Input id="hours" name="hours" type="number" min={0} step="0.5" defaultValue={2} />
              </div>
            </div>
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Starting…" : "Start session"}
            </Button>
          </form>
        </CardContent>
      </Card>
    );
  }

  const event = session.data.events as { title: string } | undefined;
  const markedIds = new Set((roster.data ?? []).map((r) => r.student_id as string));

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="pb-3">
          <CardDescription className="uppercase tracking-widest">Live session</CardDescription>
          <CardTitle className="font-display text-2xl">{event?.title}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="glass rounded-2xl p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
                </span>
                <p className="text-xs uppercase tracking-widest text-muted-foreground">
                  Online now
                </p>
              </div>
              <p className="tnum text-sm font-semibold">
                {online.length} online · {roster.data?.length ?? 0} present · {members.data ?? "…"} total
              </p>
            </div>
            {online.length > 0 ? (
              <>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {online.map((s) => (
                    <span
                      key={s.userId}
                      className={
                        s.present
                          ? "rounded-full border border-emerald-400/40 bg-emerald-400/10 px-2.5 py-1 text-xs font-medium text-emerald-300"
                          : "rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-xs font-medium text-amber-300"
                      }
                    >
                      {s.name}
                    </span>
                  ))}
                </div>
                <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Users className="h-3.5 w-3.5" />
                  {online.filter((s) => !s.present).length} still trying ·{" "}
                  {Math.max((members.data ?? 0) - online.length, 0)} not on the site
                </p>
              </>
            ) : (
              <p className="mt-3 text-xs text-muted-foreground">
                No volunteers on the site yet — this fills in live as they open the app.
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="glass rounded-2xl p-6 text-center">
              <p className="text-xs uppercase tracking-widest text-muted-foreground">
                Tone beacon
              </p>
              <p className="tnum font-display text-5xl font-bold tracking-[0.3em]">{beacon ?? "··"}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                Rotates after {session.data.beacon_rotate_every ?? 5} volunteers ·{" "}
                {session.data.beacon_marks ?? 0} so far
              </p>

            </div>
            <div className="glass rounded-2xl p-6 text-center">
              <p className="text-xs uppercase tracking-widest text-muted-foreground">
                Rotating code
              </p>
              <p className="tnum font-display text-5xl font-bold tracking-[0.3em]">{code ?? "······"}</p>
              <p className="mt-2 text-xs text-muted-foreground">Typed fallback · every 30 seconds</p>
            </div>
          </div>

          <Button
            size="lg"
            className="w-full"
            variant={broadcasting ? "secondary" : "default"}
            disabled={!beacon}
            onClick={toggleBroadcast}
          >

            {broadcasting ? (
              <>
                <Square className="h-4 w-4" /> Stop broadcasting
              </>
            ) : (
              <>
                <AudioLines className="h-4 w-4" /> Broadcast tone
              </>
            )}
          </Button>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-border/50 px-4 py-3">
            <div>
              <p className="text-sm font-medium">Boost for a noisy room</p>
              <p className="text-xs text-muted-foreground">
                Louder tone for crowds or open ground. Keep media volume high.
              </p>
            </div>
            <Button
              size="sm"
              variant={boost ? "default" : "outline"}
              onClick={() => {
                const next = !boost;
                setBoost(next);
                emitterRef.current?.setBoost(next);
              }}
            >
              {boost ? "On" : "Off"}
            </Button>
          </div>

          <div className="space-y-5 rounded-xl border border-border/50 px-4 py-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Verification strictness</p>
              <p className="text-xs text-muted-foreground">
                {zoneMoved ? `Zone re-centred ${zoneMoved}` : "Zone follows your phone"}
              </p>
            </div>

            <div className="space-y-2 rounded-lg border border-border/50 px-3 py-3">
              <div className="flex items-center justify-between text-sm">
                <Label>Location checking</Label>
                <Switch
                  checked={requireLocation}
                  onCheckedChange={(checked) => {
                    if (!sessionId) return;
                    queryClient.setQueryData(["moderator-active-session"], (old: unknown) =>
                      old ? { ...(old as object), require_location: checked } : old,
                    );
                    void pushSettings({ data: { sessionId, requireLocation: checked } })
                      .then(() =>
                        toast.success(
                          checked ? "Location checking on." : "Location checking off.",
                        ),
                      )
                      .catch(() => toast.error("Could not change location checking."));
                  }}
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <p
                  className={
                    accuracyInfo.tone === "good"
                      ? "text-xs text-emerald-500"
                      : accuracyInfo.tone === "weak"
                        ? "text-xs text-amber-500"
                        : "text-xs text-destructive"
                  }
                >
                  {accuracyInfo.label}
                  {!zoneAnchored && " · no zone set"}
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={recentring}
                  onClick={() => void recentreZone()}
                >
                  {recentring ? "Re-centring…" : "Re-centre zone here"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                A laptop or a phone without GPS reports a city-level guess, which would put
                the zone kilometres away. Those fixes are ignored — re-centre from the phone
                you carry, or switch location checking off and rely on the tone.
              </p>
            </div>


            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <Label>Attendance zone</Label>
                <span className="text-muted-foreground">{chunkRadius} m around you</span>
              </div>
              <Slider
                value={[chunkRadius]}
                min={10}
                max={200}
                step={5}
                onValueChange={([v]) => {
                  queryClient.setQueryData(["moderator-active-session"], (old: unknown) =>
                    old ? { ...(old as object), chunk_radius_m: v } : old,
                  );
                }}
                onValueCommit={([v]) => {
                  if (!sessionId || v == null) return;
                  void pushSettings({ data: { sessionId, chunkRadiusM: v } }).catch(() =>
                    toast.error("Could not save the zone size."),
                  );
                }}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <Label>Desk closeness</Label>
                <span className="text-muted-foreground">{minSnr} dB signal</span>
              </div>
              <Slider
                value={[minSnr]}
                min={0}
                max={30}
                step={1}
                onValueChange={([v]) => {
                  queryClient.setQueryData(["moderator-active-session"], (old: unknown) =>
                    old ? { ...(old as object), min_snr_db: v } : old,
                  );
                }}
                onValueCommit={([v]) => {
                  if (!sessionId || v == null) return;
                  void pushSettings({ data: { sessionId, minSnrDb: v } }).catch(() =>
                    toast.error("Could not save the closeness setting."),
                  );
                }}
              />
              <p className="text-xs text-muted-foreground">
                Higher means the volunteer must stand nearer to your phone. 9 dB is about
                desk range.
              </p>
            </div>
          </div>


          <Button variant="destructive" className="w-full" onClick={endSession}>
            End session
          </Button>
        </CardContent>
      </Card>

      {(flags.data ?? []).length > 0 && (
        <Card className="border-destructive/40">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 font-display text-base">
              <ShieldAlert className="h-4 w-4 text-destructive" />
              Blocked attempts ({flags.data?.length})
            </CardTitle>
            <CardDescription>
              Someone tried to mark attendance from a phone that is not theirs.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {(flags.data ?? []).map((f) => {
              const profile = f.profiles as unknown as
                | { full_name: string; nss_id: string }
                | null;
              return (
                <div key={f.id} className="py-2.5">
                  <p className="font-medium">{profile?.full_name ?? "Unknown volunteer"}</p>
                  <p className="text-xs text-muted-foreground">
                    {profile?.nss_id ?? "—"} · {f.details ?? f.reason}
                  </p>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      <ManualAdd sessionId={sessionId!} markedIds={markedIds} />



      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="font-display text-base">
            Present ({roster.data?.length ?? 0})
          </CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-border">
          {(roster.data ?? []).map((row) => {
            const profile = row.profiles as unknown as
              | { full_name: string; nss_id: string }
              | null;
            return (
              <div key={row.id} className="flex items-center justify-between py-2.5">
                <div>
                  <p className="font-medium">{profile?.full_name}</p>
                  <p className="text-xs text-muted-foreground">{profile?.nss_id}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs uppercase tracking-wide text-muted-foreground">
                    {row.method}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      const { error } = await supabase
                        .from("attendance")
                        .delete()
                        .eq("id", row.id);
                      if (error) toast.error(error.message);
                      else {
                        toast.success("Record removed.");
                        void queryClient.invalidateQueries({
                          queryKey: ["session-roster", sessionId],
                        });
                      }
                    }}
                  >
                    Remove
                  </Button>
                </div>
              </div>
            );
          })}
          {roster.data?.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Nobody yet — start the broadcast.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
