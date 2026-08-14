import { Mic, MicOff, MapPin, MapPinOff } from "lucide-react";
import { useSensors } from "@/hooks/useSensors";
import { cn } from "@/lib/utils";

/**
 * Mounts the always-on sensors for the signed-in app and shows their state.
 */
export function SensorStatus() {
  const { mic, location } = useSensors(true);

  const item = (on: boolean, label: string, Icon: typeof Mic, Off: typeof MicOff) => (
    <span
      title={`${label}: ${on ? "on" : "off"}`}
      className={cn(
        "flex h-7 w-7 items-center justify-center rounded-full border transition-colors",
        on
          ? "border-success/40 bg-success/15 text-success"
          : "border-border bg-foreground/5 text-muted-foreground",
      )}
    >
      {on ? <Icon className="h-3.5 w-3.5" /> : <Off className="h-3.5 w-3.5" />}
      <span className="sr-only">{`${label} ${on ? "on" : "off"}`}</span>
    </span>
  );

  return (
    <div className="flex items-center gap-1.5" aria-live="polite">
      {item(mic === "on", "Microphone", Mic, MicOff)}
      {item(location === "on", "Location", MapPin, MapPinOff)}
    </div>
  );
}
