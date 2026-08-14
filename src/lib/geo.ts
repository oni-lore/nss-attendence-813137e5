import { sensors } from "@/lib/sensors";

export interface Coords {
  latitude: number;
  longitude: number;
}

export function getPosition(timeoutMs = 10_000): Promise<Coords | null> {
  // The always-on location watch usually already has a recent fix.
  const live = sensors.current.coords;
  if (live) {
    return Promise.resolve({ latitude: live.latitude, longitude: live.longitude });
  }
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 15_000 },
    );
  });
}
