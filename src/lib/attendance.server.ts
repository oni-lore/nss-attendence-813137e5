import { createHmac, randomBytes } from "node:crypto";

/** Length of one rotating-code window, in seconds. */
export const CODE_WINDOW_SECONDS = 30;

export function newSessionSecret(): string {
  return randomBytes(32).toString("hex");
}

export function windowIndexFor(atMs: number): number {
  return Math.floor(atMs / 1000 / CODE_WINDOW_SECONDS);
}

/**
 * Derive the 6-digit code for a session at a given 30s window.
 * The secret never leaves the server, so the code cannot be forged client-side.
 */
export function codeForWindow(secret: string, windowIndex: number): string {
  const mac = createHmac("sha256", secret).update(String(windowIndex)).digest();
  const first = mac[0] ?? 0;
  const offset = first & 0x0f;
  const b1 = mac[offset] ?? 0;
  const b2 = mac[offset + 1] ?? 0;
  const b3 = mac[offset + 2] ?? 0;
  const b4 = mac[offset + 3] ?? 0;
  const value = (((b1 & 0x7f) << 24) | (b2 << 16) | (b3 << 8) | b4) % 1_000_000;
  return String(value).padStart(6, "0");
}

export function currentCode(secret: string, atMs = Date.now()) {
  const index = windowIndexFor(atMs);
  const validUntilMs = (index + 1) * CODE_WINDOW_SECONDS * 1000;
  return { code: codeForWindow(secret, index), validUntilMs };
}

/** Accept the current window and the previous one, so a slow tap still works. */
export function isCodeValid(secret: string, code: string, atMs = Date.now()): boolean {
  const index = windowIndexFor(atMs);
  return codeForWindow(secret, index) === code || codeForWindow(secret, index - 1) === code;
}

/** Great-circle distance between two coordinates, in metres. */
export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
