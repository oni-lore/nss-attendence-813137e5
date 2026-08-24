/**
 * Keeps the microphone and location "warm" for as long as the site is open.
 *
 * Browsers only hand out mic/GPS after an explicit permission grant, so we ask
 * once at registration (a real user gesture). After that the grant is
 * remembered by the browser for the origin, and this manager silently
 * re-acquires both the moment the app is opened again — and releases them the
 * instant the tab is closed, hidden for a while, or the user signs out.
 */

export type SensorState = "idle" | "starting" | "on" | "denied" | "unsupported";

export interface SensorsSnapshot {
  mic: SensorState;
  location: SensorState;
  coords: { latitude: number; longitude: number; accuracy: number } | null;
}

type Listener = (snapshot: SensorsSnapshot) => void;

const HIDDEN_RELEASE_MS = 60_000;

class SensorManager {
  private stream: MediaStream | null = null;
  private watchId: number | null = null;
  private listeners = new Set<Listener>();
  private hiddenTimer: ReturnType<typeof setTimeout> | null = null;
  private wired = false;
  private refs = 0;
  private locationStartPromise: Promise<void> | null = null;
  private snapshot: SensorsSnapshot = { mic: "idle", location: "idle", coords: null };

  get current() {
    return this.snapshot;
  }

  /** The live mic stream, shared so we never open the hardware twice. */
  get micStream() {
    return this.stream;
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => this.listeners.delete(listener);
  }

  private emit(patch: Partial<SensorsSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener(this.snapshot);
  }

  /** Called by the permission prompt at registration and by every app mount. */
  async start(): Promise<SensorsSnapshot> {
    this.refs += 1;
    this.wire();
    this.cancelHiddenRelease();
    await Promise.all([this.startMic(), this.startLocation()]);
    return this.snapshot;
  }

  /** Mirrors start(); the sensors stop when the last consumer goes away. */
  release() {
    this.refs = Math.max(0, this.refs - 1);
    if (this.refs === 0) this.stopAll();
  }

  /** Manual per-sensor toggles used by the header buttons. */
  async enableMic(): Promise<boolean> {
    this.wire();
    this.cancelHiddenRelease();
    await this.startMic();
    return this.snapshot.mic === "on";
  }

  disableMic() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.emit({ mic: "idle" });
  }

  async enableLocation(): Promise<boolean> {
    this.wire();
    this.cancelHiddenRelease();
    if (this.watchId !== null && this.snapshot.location === "on") return true;
    this.emit({ location: "starting" });
    await this.startLocation();
    return this.snapshot.location !== "denied" && this.snapshot.location !== "unsupported";
  }

  disableLocation() {
    if (this.watchId !== null && typeof navigator !== "undefined") {
      navigator.geolocation.clearWatch(this.watchId);
    }
    this.watchId = null;
    this.emit({ location: "idle", coords: null });
  }


  private async startMic() {
    if (this.stream) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      this.emit({ mic: "unsupported" });
      return;
    }
    this.emit({ mic: "starting" });
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
      });
      this.emit({ mic: "on" });
    } catch {
      this.stream = null;
      this.emit({ mic: "denied" });
    }
  }

  private async queryLocationPermission(): Promise<PermissionState | null> {
    if (typeof navigator === "undefined" || !navigator.permissions?.query) return null;
    try {
      const status = await navigator.permissions.query({ name: "geolocation" });
      return status.state;
    } catch {
      return null;
    }
  }

  /** Explicitly ask the browser for the geolocation permission. Resolves true when the user grants it, false when it is denied or unsupported. */
  private async requestLocationPermission(): Promise<boolean> {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      this.emit({ location: "unsupported" });
      return false;
    }
    const state = await this.queryLocationPermission();
    if (state === "granted") return true;
    if (state === "denied") {
      this.emit({ location: "denied" });
      return false;
    }
    // "prompt" or unknown: trigger the browser's native permission popup.
    this.emit({ location: "starting" });
    const granted = await new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (value: boolean) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          this.emit({
            location: "on",
            coords: {
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy: pos.coords.accuracy,
            },
          });
          done(true);
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            this.emit({ location: "denied" });
          }
          done(err.code !== err.PERMISSION_DENIED);
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 },
      );
    });
    return granted;
  }

  private async startLocation() {
    if (this.locationStartPromise) return this.locationStartPromise;
    this.locationStartPromise = this.startLocationInner();
    try {
      await this.locationStartPromise;
    } finally {
      this.locationStartPromise = null;
    }
  }

  private async startLocationInner() {
    const granted = await this.requestLocationPermission();
    if (!granted) return;
    if (this.watchId !== null) return;
    await this.startLocationWatch();
  }

  private async startLocationWatch() {
    if (this.watchId !== null) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      this.emit({ location: "unsupported" });
      return;
    }
    this.emit({ location: "starting" });
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      this.watchId = navigator.geolocation.watchPosition(
        (pos) => {
          this.emit({
            location: "on",
            coords: {
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy: pos.coords.accuracy,
            },
          });
          done();
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            if (this.watchId !== null) navigator.geolocation.clearWatch(this.watchId);
            this.watchId = null;
            this.emit({ location: "denied" });
          }
          done();
        },
        { enableHighAccuracy: true, maximumAge: 15_000, timeout: 20_000 },
      );
      // Never block the UI on a slow first GPS fix.
      setTimeout(done, 3000);
    });
  }

  private stopAll() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.watchId !== null && typeof navigator !== "undefined") {
      navigator.geolocation.clearWatch(this.watchId);
    }
    this.watchId = null;
    this.emit({ mic: "idle", location: "idle" });
  }

  private cancelHiddenRelease() {
    if (this.hiddenTimer) clearTimeout(this.hiddenTimer);
    this.hiddenTimer = null;
  }

  private wire() {
    if (this.wired || typeof document === "undefined") return;
    this.wired = true;
    // Closing / navigating away releases the hardware immediately.
    window.addEventListener("pagehide", () => this.stopAll());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        this.cancelHiddenRelease();
        this.hiddenTimer = setTimeout(() => this.stopAll(), HIDDEN_RELEASE_MS);
      } else {
        this.cancelHiddenRelease();
        if (this.refs > 0) void this.start().finally(() => this.release());
      }
    });
  }
}

export const sensors = new SensorManager();

/** True when the browser has already remembered both grants for this origin. */
export async function permissionsAlreadyGranted(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.permissions?.query) return false;
  try {
    const [mic, geo] = await Promise.all([
      navigator.permissions.query({ name: "microphone" as PermissionName }),
      navigator.permissions.query({ name: "geolocation" }),
    ]);
    return mic.state === "granted" && geo.state === "granted";
  } catch {
    return false;
  }
}
