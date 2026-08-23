import { useState } from "react";
import { Mic, MicOff, MapPin, MapPinOff } from "lucide-react";
import { toast } from "sonner";
import { useSensors } from "@/hooks/useSensors";
import { sensors } from "@/lib/sensors";
import { cn } from "@/lib/utils";

/**
 * Manual microphone / location toggles. Both start OFF on every sign-in and
 * only turn green once the browser has actually granted the permission.
 */
export function SensorStatus() {
  const { mic, location } = useSensors(false);
  const [busy, setBusy] = useState<"mic" | "location" | null>(null);

  async function toggle(kind: "mic" | "location") {
    const on = kind === "mic" ? mic === "on" : location === "on";
    if (on) {
      if (kind === "mic") sensors.disableMic();
      else sensors.disableLocation();
      return;
    }
    setBusy(kind);
    try {
      const granted =
        kind === "mic" ? await sensors.enableMic() : await sensors.enableLocation();
      if (!granted) {
        toast.error(
          `${kind === "mic" ? "Microphone" : "Location"} permission is mandatory — please allow it to continue. Tap again to retry.`,
        );
      }
    } finally {
      setBusy(null);
    }
  }

  const item = (
    kind: "mic" | "location",
    on: boolean,
    label: string,
    Icon: typeof Mic,
    Off: typeof MicOff,
  ) => (
    <button
      type="button"
      onClick={() => void toggle(kind)}
      disabled={busy === kind}
      aria-pressed={on}
      title={`${label}: ${on ? "on" : "off"}`}
      className={cn(
        "flex h-7 w-7 items-center justify-center rounded-full border transition-colors disabled:opacity-60",
        on
          ? "border-success/40 bg-success/15 text-success"
          : "border-border bg-foreground/5 text-muted-foreground",
      )}
    >
      {on ? <Icon className="h-3.5 w-3.5" /> : <Off className="h-3.5 w-3.5" />}
      <span className="sr-only">{`${label} ${on ? "on" : "off"}`}</span>
    </button>
  );

  return (
    <div className="flex items-center gap-1.5" aria-live="polite">
      {item("mic", mic === "on", "Microphone", Mic, MicOff)}
      {item("location", location === "on", "Location", MapPin, MapPinOff)}
    </div>
  );
}
