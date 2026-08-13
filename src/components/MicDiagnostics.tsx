import { SYNC_SYMBOL, type SignalReading } from "@/lib/ultrasonic";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

function fmt(db: number) {
  return Number.isFinite(db) ? `${db.toFixed(1)} dB` : "—";
}

function symbolLabel(symbol: number | null) {
  if (symbol === null) return "—";
  return symbol === SYNC_SYMBOL ? "SYNC" : String(symbol);
}

export function MicDiagnostics({
  reading,
  listening,
}: {
  reading: SignalReading | null;
  listening: boolean;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="font-display text-base">Microphone diagnostics</CardTitle>
        <CardDescription>
          {listening ? "Live decoder telemetry" : "Start listening to see live readings."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          {[
            ["Sample rate", reading ? `${(reading.sampleRate / 1000).toFixed(1)} kHz` : "—"],
            ["Block size", reading ? String(reading.blockSize) : "—"],
            ["Hop", reading ? `${reading.hopMs.toFixed(1)} ms` : "—"],
            ["Noise floor", reading ? fmt(reading.noiseFloorDb) : "—"],
            ["Peak", reading ? fmt(reading.peakDb) : "—"],
            ["Margin", reading ? fmt(reading.confidenceDb) : "—"],
            ["Confidence", reading ? `${Math.round(reading.confidence * 100)}%` : "—"],
            ["Symbol", symbolLabel(reading?.symbol ?? null)],
            [
              "Confirmations",
              reading
                ? `${reading.confirmations}/${reading.requiredConfirmations}${reading.candidate ? ` · ${reading.candidate}` : ""}`
                : "—",
            ],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
              <dd className="font-mono tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>

        <div className="space-y-1">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">
            Tone margins over own noise floor
          </p>
          {(reading?.bins ?? []).map((bin) => {
            const level = Math.max(0, Math.min(1, bin.marginDb / 18));
            const active = reading?.symbol === bin.symbol;
            return (
              <div key={`${bin.symbol}-${bin.band}`} className="flex items-center gap-2">
                <span className="w-14 shrink-0 font-mono text-xs text-muted-foreground">
                  {bin.symbol === SYNC_SYMBOL ? "SYNC" : bin.symbol}·{bin.band === "low" ? "L" : "H"}
                </span>
                <span className="w-16 shrink-0 font-mono text-xs text-muted-foreground">
                  {(bin.frequency / 1000).toFixed(2)}k
                </span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full transition-[width] duration-150 ${
                      active ? "bg-success" : "bg-primary/60"
                    }`}
                    style={{ width: `${Math.round(level * 100)}%` }}
                  />
                </div>
                <span className="w-16 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">
                  {fmt(bin.marginDb)}
                </span>
              </div>
            );
          })}
          {!reading && <p className="text-xs text-muted-foreground">No samples yet.</p>}
        </div>

        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">
            Decoded symbols · frame {Math.round((reading?.frameProgress ?? 0) * 100)}%
          </p>
          <p className="font-mono text-sm break-all">
            {(reading?.recentSymbols ?? []).map((s) => symbolLabel(s)).join(" ") || "—"}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
