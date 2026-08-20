import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  currentCode,
  haversineMeters,
  isCodeValid,
  newSessionSecret,
} from "./attendance.server";

const startSchema = z.object({
  title: z.string().trim().min(2).max(120),
  eventType: z.string().trim().min(1).max(40).default("regular"),
  hoursCredit: z.number().min(0).max(24).default(2),
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
  radiusM: z.number().int().min(20).max(5000).default(150),
  requireLocation: z.boolean().default(true),
  /** Radius of the faculty "chunk" — the permitted attendance area. */
  chunkRadiusM: z.number().int().min(10).max(500).default(30),
  /** How far the faculty must move before the chunk re-centres. */
  movementThresholdM: z.number().int().min(5).max(200).default(15),
  /** Minimum tone strength above the room noise, in dB, to count as "at the desk". */
  minSnrDb: z.number().min(0).max(40).default(9),
});


export const startSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => startSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: staff } = await context.supabase.rpc("is_staff", {
      _user_id: context.userId,
    });
    if (!staff) throw new Error("Only faculty can start a session.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: event, error: eventError } = await supabaseAdmin
      .from("events")
      .insert({
        title: data.title,
        event_type: data.eventType,
        hours_credit: data.hoursCredit,
        created_by: context.userId,
      })
      .select("id")
      .single();
    if (eventError) throw new Error(eventError.message);

    const hasCoords = data.latitude != null && data.longitude != null;

    // Pick a 2-digit beacon that no other open session is using.
    const { data: openRows } = await supabaseAdmin
      .from("sessions")
      .select("beacon")
      .is("closed_at", null);
    const taken = new Set((openRows ?? []).map((r) => r.beacon));
    const free = Array.from({ length: 100 }, (_, i) =>
      String(i).padStart(2, "0"),
    ).filter((b) => !taken.has(b));
    if (free.length === 0) throw new Error("Too many sessions are open at once.");
    const beacon = free[Math.floor(Math.random() * free.length)]!;

    const { data: session, error } = await supabaseAdmin
      .from("sessions")
      .insert({
        event_id: event.id,
        moderator_id: context.userId,
        beacon,
        latitude: data.latitude,
        longitude: data.longitude,
        radius_m: data.radiusM,
        require_location: data.requireLocation && hasCoords,
        chunk_radius_m: data.chunkRadiusM,
        movement_threshold_m: data.movementThresholdM,
        min_snr_db: data.minSnrDb,
        location_updated_at: hasCoords ? new Date().toISOString() : null,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);



    const { error: secretError } = await supabaseAdmin
      .from("session_secrets")
      .insert({ session_id: session.id, secret: newSessionSecret() });
    if (secretError) throw new Error(secretError.message);

    return { sessionId: session.id as string };
  });

export const getSessionCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ sessionId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: staff } = await context.supabase.rpc("is_staff", {
      _user_id: context.userId,
    });
    if (!staff) throw new Error("Only faculty can read the session code.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: session, error } = await supabaseAdmin
      .from("sessions")
      .select("id, closed_at, session_secrets(secret)")
      .eq("id", data.sessionId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!session) throw new Error("Session not found.");
    if (session.closed_at) return { code: null, validUntilMs: null, closed: true };

    const secretRow = Array.isArray(session.session_secrets)
      ? session.session_secrets[0]
      : session.session_secrets;
    if (!secretRow?.secret) throw new Error("Session key missing.");

    const { code, validUntilMs } = currentCode(secretRow.secret);
    return { code, validUntilMs, closed: false };
  });

/**
 * Faculty location heartbeat. The chunk (permitted attendance area) is centred
 * on the faculty phone and only re-centres once the faculty has actually moved
 * further than the session's movement threshold, so ordinary GPS jitter never
 * drags the zone around.
 */
export const updateSessionLocation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        sessionId: z.string().uuid(),
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        accuracyM: z.number().min(0).max(10_000).nullable().default(null),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: staff } = await context.supabase.rpc("is_staff", {
      _user_id: context.userId,
    });
    if (!staff) throw new Error("Only faculty can move the attendance zone.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: session, error } = await supabaseAdmin
      .from("sessions")
      .select("id, latitude, longitude, movement_threshold_m, closed_at")
      .eq("id", data.sessionId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!session || session.closed_at) return { moved: false, distanceM: null };

    const hasCentre = session.latitude != null && session.longitude != null;
    const distance = hasCentre
      ? haversineMeters(session.latitude!, session.longitude!, data.latitude, data.longitude)
      : null;

    if (hasCentre && distance !== null && distance < session.movement_threshold_m) {
      return { moved: false, distanceM: distance };
    }

    const { error: updateError } = await supabaseAdmin
      .from("sessions")
      .update({
        latitude: data.latitude,
        longitude: data.longitude,
        location_updated_at: new Date().toISOString(),
      })
      .eq("id", data.sessionId);
    if (updateError) throw new Error(updateError.message);
    return { moved: true, distanceM: distance };
  });

/** Faculty can retune the zone size and the desk-closeness threshold mid-session. */
export const updateSessionSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        sessionId: z.string().uuid(),
        chunkRadiusM: z.number().int().min(10).max(500).optional(),
        minSnrDb: z.number().min(0).max(40).optional(),
        movementThresholdM: z.number().int().min(5).max(200).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: staff } = await context.supabase.rpc("is_staff", {
      _user_id: context.userId,
    });
    if (!staff) throw new Error("Only faculty can change session settings.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const patch: {
      chunk_radius_m?: number;
      min_snr_db?: number;
      movement_threshold_m?: number;
    } = {};
    if (data.chunkRadiusM != null) patch.chunk_radius_m = data.chunkRadiusM;
    if (data.minSnrDb != null) patch.min_snr_db = data.minSnrDb;
    if (data.movementThresholdM != null) patch.movement_threshold_m = data.movementThresholdM;
    if (Object.keys(patch).length === 0) return { ok: true };


    const { error } = await supabaseAdmin.from("sessions").update(patch).eq("id", data.sessionId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Safe, non-sensitive view of the open session for students (no GPS, no beacon). */
export const getActiveSession = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("sessions")
      .select(
        "id, started_at, radius_m, require_location, chunk_radius_m, min_snr_db, events(title, event_type, hours_credit)",
      )
      .is("closed_at", null)
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const event = Array.isArray(data.events) ? data.events[0] : data.events;
    return {
      id: data.id as string,
      startedAt: data.started_at as string,
      radiusM: data.radius_m as number,
      requireLocation: data.require_location as boolean,
      chunkRadiusM: data.chunk_radius_m as number,
      minSnrDb: data.min_snr_db as number,
      title: event?.title ?? "NSS activity",
      eventType: event?.event_type ?? "regular",
      hoursCredit: event?.hours_credit ?? 0,
    };
  });



const checkInSchema = z.object({
  /** 6-digit rotating code, for the typed fallback path. */
  code: z.string().regex(/^\d{6}$/).nullable().default(null),
  /** 2-digit session beacon, decoded from the tone. */
  beacon: z.string().regex(/^\d{2}$/).nullable().default(null),
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
  method: z.enum(["ultrasonic", "proximity"]),
  deviceHash: z.string().min(6).max(128),
});

export const checkIn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => checkInSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: openSessions, error } = await supabaseAdmin
      .from("sessions")
      .select(
        "id, beacon, latitude, longitude, radius_m, require_location, event_id, session_secrets(secret)",
      )
      .is("closed_at", null);
    if (error) throw new Error(error.message);

    type OpenSession = NonNullable<typeof openSessions>[number];
    let match: OpenSession | undefined;

    if (data.method === "ultrasonic") {
      if (!data.beacon) {
        return { ok: false as const, reason: "No beacon was decoded. Try again." };
      }
      const hits = (openSessions ?? []).filter((s) => s.beacon === data.beacon);
      if (hits.length > 1) {
        return {
          ok: false as const,
          reason: "Two sessions are broadcasting the same beacon. Use the typed code instead.",
        };
      }
      match = hits[0];
      if (!match) {
        return {
          ok: false as const,
          reason: "No live session matches that tone. Move closer and keep listening.",
        };
      }
    } else {
      if (!data.code) {
        return { ok: false as const, reason: "Enter the 6-digit code." };
      }
      const code = data.code;
      match = (openSessions ?? []).find((session) => {
        const secretRow = Array.isArray(session.session_secrets)
          ? session.session_secrets[0]
          : session.session_secrets;
        return secretRow?.secret ? isCodeValid(secretRow.secret, code) : false;
      });
      if (!match) {
        return {
          ok: false as const,
          reason: "That code is not valid right now. Codes change every 30 seconds.",
        };
      }
    }


    let distance: number | null = null;
    if (
      data.method === "proximity" &&
      match.require_location &&
      match.latitude != null &&
      match.longitude != null
    ) {
      if (data.latitude == null || data.longitude == null) {
        return {
          ok: false as const,
          reason: "Location is required for this session. Allow location access and try again.",
        };
      }
      distance = haversineMeters(
        match.latitude,
        match.longitude,
        data.latitude,
        data.longitude,
      );
      if (distance > match.radius_m) {
        return {
          ok: false as const,
          reason: `You are about ${Math.round(distance)} m away. You must be within ${match.radius_m} m of the session.`,
        };
      }
    }

    const { data: sameDevice } = await supabaseAdmin
      .from("attendance")
      .select("id, student_id")
      .eq("session_id", match.id)
      .eq("device_hash", data.deviceHash)
      .neq("student_id", context.userId)
      .maybeSingle();
    if (sameDevice) {
      return {
        ok: false as const,
        reason: "This phone has already marked attendance for another volunteer in this session.",
      };
    }

    const { error: insertError } = await supabaseAdmin.from("attendance").upsert(
      {
        session_id: match.id,
        student_id: context.userId,
        method: data.method,
        distance_m: distance,
        device_hash: data.deviceHash,
      },
      { onConflict: "session_id,student_id", ignoreDuplicates: true },
    );
    if (insertError) throw new Error(insertError.message);

    return { ok: true as const, sessionId: match.id as string, distance };
  });
