import { useEffect, useState } from "react";
import { sensors, type SensorsSnapshot } from "@/lib/sensors";

/**
 * Turns the microphone and location on while the app is open and releases both
 * when the last screen using them unmounts (i.e. the site is closed).
 */
export function useSensors(active = true): SensorsSnapshot {
  const [snapshot, setSnapshot] = useState<SensorsSnapshot>(sensors.current);

  useEffect(() => {
    const unsubscribe = sensors.subscribe(setSnapshot);
    if (!active) return unsubscribe;
    let released = false;
    void sensors.start();
    return () => {
      unsubscribe();
      if (!released) {
        released = true;
        sensors.release();
      }
    };
  }, [active]);

  return snapshot;
}
