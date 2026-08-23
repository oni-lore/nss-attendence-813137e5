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
  /** Reported horizontal accuracy of the faculty fix, in metres. */
  accuracyM: z.number().min(0).max(100_000).nullable().default(null),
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

    // A fix looser than this is a Wi-Fi / IP guess, not GPS. Centring the zone
    // on one puts the whole session tens of kilometres from the real room.
    const ZONE_ACCURACY_LIMIT_M = 75;
    const accurate = data.accuracyM == null || data.accuracyM <= ZONE_ACCURACY_LIMIT_M;
    const hasCoords = data.latitude != null && data.longitude != null && accurate;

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
        latitude: hasCoords ? data.latitude : null,
        longitude: hasCoords ? data.longitude : null,
        location_accuracy_m: hasCoords ? data.accuracyM : null,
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

    return {
      sessionId: session.id as string,
      /** False when the phone's fix was too rough to anchor the zone. */
      locationAnchored: hasCoords,
      accuracyM: data.accuracyM,
    };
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
        accuracyM: z.number().min(0).max(100_000).nullable().default(null),
        /** Faculty pressed "re-centre zone here": ignore the movement threshold. */
        force: z.boolean().default(false),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: staff } = await context.supabase.rpc("is_staff", {
      _user_id: context.userId,
    });
    if (!staff) throw new Error("Only faculty can move the attendance zone.");

    const ZONE_ACCURACY_LIMIT_M = 75;
    if (data.accuracyM != null && data.accuracyM > ZONE_ACCURACY_LIMIT_M) {
      // A city-level guess must never become the centre of the zone.
      return { moved: false, distanceM: null, rejected: "accuracy" as const };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: session, error } = await supabaseAdmin
      .from("sessions")
      .select("id, latitude, longitude, movement_threshold_m, closed_at")
      .eq("id", data.sessionId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!session || session.closed_at) return { moved: false, distanceM: null, rejected: null };

    const hasCentre = session.latitude != null && session.longitude != null;
    const distance = hasCentre
      ? haversineMeters(session.latitude!, session.longitude!, data.latitude, data.longitude)
      : null;

    if (!data.force && hasCentre && distance !== null && distance < session.movement_threshold_m) {
      return { moved: false, distanceM: distance, rejected: null };
    }

    const { error: updateError } = await supabaseAdmin
      .from("sessions")
      .update({
        latitude: data.latitude,
        longitude: data.longitude,
        location_accuracy_m: data.accuracyM,
        location_updated_at: new Date().toISOString(),
      })
      .eq("id", data.sessionId);
    if (updateError) throw new Error(updateError.message);
    return { moved: true, distanceM: distance, rejected: null };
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
        requireLocation: z.boolean().optional(),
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
      require_location?: boolean;
    } = {};
    if (data.chunkRadiusM != null) patch.chunk_radius_m = data.chunkRadiusM;
    if (data.minSnrDb != null) patch.min_snr_db = data.minSnrDb;
    if (data.movementThresholdM != null) patch.movement_threshold_m = data.movementThresholdM;
    if (data.requireLocation != null) patch.require_location = data.requireLocation;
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
  /** Reported horizontal accuracy of the volunteer's fix, in metres. */
  accuracyM: z.number().min(0).max(100_000).nullable().default(null),
  /** Measured tone strength above the room noise, in dB (ultrasonic path). */
  snrDb: z.number().min(-60).max(120).nullable().default(null),
  method: z.enum(["ultrasonic", "proximity"]),
  deviceHash: z.string().min(6).max(128),
});

/**
 * Four independent verification layers, applied in order:
 *   1. Device binding  — is this the device that belongs to this account?
 *   2. Faculty chunk   — is the volunteer inside the zone around the faculty phone?
 *   3. SNR proximity   — is the volunteer close enough to the faculty device itself?
 *   4. Live beacon     — is the tone they decoded the one being broadcast right now?
 * Each layer can fail on its own; a failure never marks attendance.
 */
export const checkIn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => checkInSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: openSessions, error } = await supabaseAdmin
      .from("sessions")
      .select(
        "id, beacon, latitude, longitude, location_accuracy_m, radius_m, require_location, chunk_radius_m, min_snr_db, event_id, session_secrets(secret)",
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
          reason:
            "That tone is no longer the live one — the beacon changes after every few volunteers. Keep listening.",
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

    const session = match;

    // ---- Layer 1: device binding -------------------------------------------
    const { data: deviceOwner } = await supabaseAdmin
      .from("device_bindings")
      .select("user_id")
      .eq("device_hash", data.deviceHash)
      .maybeSingle();

    if (deviceOwner && deviceOwner.user_id !== context.userId) {
      await supabaseAdmin.from("attendance_flags").insert({
        session_id: session.id,
        student_id: context.userId,
        conflicting_student_id: deviceOwner.user_id,
        device_hash: data.deviceHash,
        reason: "device_shared",
        details: "This device is already registered to another volunteer's account.",
      });
      // Any record already marked from this device in this session is suspect too.
      await supabaseAdmin
        .from("attendance")
        .update({ flagged: true })
        .eq("session_id", session.id)
        .eq("device_hash", data.deviceHash);
      return {
        ok: false as const,
        reason:
          "This phone is registered to another volunteer. The attempt has been flagged for faculty review.",
      };
    }

    const { data: ownBinding } = await supabaseAdmin
      .from("device_bindings")
      .select("device_hash")
      .eq("user_id", context.userId)
      .maybeSingle();

    if (ownBinding && ownBinding.device_hash !== data.deviceHash) {
      await supabaseAdmin.from("attendance_flags").insert({
        session_id: session.id,
        student_id: context.userId,
        device_hash: data.deviceHash,
        reason: "device_mismatch",
        details: "Account used from a device other than its registered one.",
      });
      return {
        ok: false as const,
        reason:
          "This is not the device registered to your account. Ask an admin to reset your device.",
      };
    }

    // ---- Layer 2: faculty location chunk -----------------------------------
    // The zone is only as sharp as the two GPS fixes behind it, so the radius is
    // widened by the reported accuracy of both phones (capped, so a rough fix can
    // never stretch the zone across town).
    let distance: number | null = null;
    const chunkRadius = session.chunk_radius_m ?? session.radius_m;
    if (session.require_location && session.latitude != null && session.longitude != null) {
      if (data.latitude == null || data.longitude == null) {
        return {
          ok: false as const,
          reason: "Location is required. Allow location access and try again.",
        };
      }
      distance = haversineMeters(
        session.latitude,
        session.longitude,
        data.latitude,
        data.longitude,
      );
      const slack = Math.min(
        150,
        (session.location_accuracy_m ?? 0) + Math.min(data.accuracyM ?? 0, 100),
      );
      const allowed = chunkRadius + slack;
      if (distance > allowed) {
        const km = distance > 2000 ? ` (${(distance / 1000).toFixed(1)} km)` : "";
        return {
          ok: false as const,
          reason:
            distance > 2000
              ? `Your phone reports a position ${km.trim()} from the session zone. Ask faculty to press "Re-centre zone here" — the zone was probably set from a Wi-Fi guess rather than GPS.`
              : `You are about ${Math.round(distance)} m away — outside the ${Math.round(allowed)} m attendance zone.`,
        };
      }
    }


    // ---- Layer 3: SNR proximity to the faculty device ----------------------
    if (data.method === "ultrasonic") {
      const required = session.min_snr_db ?? 9;
      if (data.snrDb == null) {
        return { ok: false as const, reason: "Signal strength could not be measured. Try again." };
      }
      if (data.snrDb < required) {
        return {
          ok: false as const,
          reason: `Too far from the faculty phone (signal ${data.snrDb.toFixed(1)} dB, need ${required} dB). Step up to the desk.`,
        };
      }
    }

    // Legacy same-session guard, kept as a cheap second net.
    const { data: sameDevice } = await supabaseAdmin
      .from("attendance")
      .select("id, student_id")
      .eq("session_id", session.id)
      .eq("device_hash", data.deviceHash)
      .neq("student_id", context.userId)
      .maybeSingle();
    if (sameDevice) {
      return {
        ok: false as const,
        reason: "This phone has already marked attendance for another volunteer in this session.",
      };
    }

    // ---- Layer 4: consume the live beacon ----------------------------------
    // Atomic: re-checks the beacon under a row lock and rotates it once the
    // configured number of volunteers have been marked with it.
    if (data.method === "ultrasonic") {
      const { data: consumed, error: consumeError } = await supabaseAdmin.rpc("consume_beacon", {
        _session_id: session.id,
        _beacon: data.beacon!,
      });
      if (consumeError) throw new Error(consumeError.message);
      if (!consumed) {
        return {
          ok: false as const,
          reason: "The beacon just changed. Keep listening for the new tone.",
        };
      }
    }

    const { error: insertError } = await supabaseAdmin.from("attendance").upsert(
      {
        session_id: session.id,
        student_id: context.userId,
        method: data.method,
        distance_m: distance,
        snr_db: data.snrDb,
        device_hash: data.deviceHash,
      },
      { onConflict: "session_id,student_id", ignoreDuplicates: true },
    );
    if (insertError) throw new Error(insertError.message);

    // Bind the device to this account the first time it is used successfully.
    if (!ownBinding) {
      await supabaseAdmin
        .from("device_bindings")
        .upsert(
          { user_id: context.userId, device_hash: data.deviceHash, last_seen_at: new Date().toISOString() },
          { onConflict: "user_id" },
        );
    } else {
      await supabaseAdmin
        .from("device_bindings")
        .update({ last_seen_at: new Date().toISOString() })
        .eq("user_id", context.userId);
    }

    return { ok: true as const, sessionId: session.id as string, distance, snrDb: data.snrDb };
  });

/** Admin-only: forget a volunteer's registered device so a new phone can bind. */
export const resetDeviceBinding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Only an admin can reset a device.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("device_bindings").delete().eq("user_id", data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
