import { sensors } from "@/lib/sensors";

export interface Coords {
  latitude: number;
  longitude: number;
  /** Reported horizontal accuracy in metres (null when unknown). */
  accuracy: number | null;
}

/**
 * Anything looser than this is a Wi-Fi / IP guess, not a real GPS fix, and must
 * never be trusted as the centre of an attendance zone.
 */
export const ZONE_ACCURACY_LIMIT_M = 75;

export function describeAccuracy(accuracy: number | null): {
  label: string;
  tone: "good" | "weak" | "bad";
} {
  if (accuracy == null) return { label: "Accuracy unknown", tone: "weak" };
  if (accuracy <= 25) return { label: `Strong fix · ±${Math.round(accuracy)} m`, tone: "good" };
  if (accuracy <= ZONE_ACCURACY_LIMIT_M)
    return { label: `Usable fix · ±${Math.round(accuracy)} m`, tone: "weak" };
  return { label: `Unusable · ±${Math.round(accuracy)} m (Wi-Fi guess)`, tone: "bad" };
}

/**
 * @param fresh when true, skip the cached watch position and force a new fix.
 *   Used when the reading becomes a zone centre, so a stale city-level guess is
 *   never reused.
 */
export function getPosition(timeoutMs = 10_000, fresh = false): Promise<Coords | null> {
  // The always-on location watch usually already has a recent fix.
  const live = sensors.current.coords;
  if (live && !fresh) {
    return Promise.resolve({
      latitude: live.latitude,
      longitude: live.longitude,
      accuracy: live.accuracy ?? null,
    });
  }
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy ?? null,
        }),
      () => {
        if (live) {
          resolve({
            latitude: live.latitude,
            longitude: live.longitude,
            accuracy: live.accuracy ?? null,
          });
          return;
        }
        resolve(null);
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: fresh ? 0 : 15_000 },
    );
  });
}
