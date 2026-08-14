# Make the audio check-in decode in under a second, almost every time

Today the beacon is spelled out as a *sequence* of six tones (SYNC, four base-4 digits, checksum) over roughly 2.2 seconds, and the whole frame is thrown away unless every slot is recovered in the right order. That is why it works 3 times in 23: one missed or smeared tone — a door, a cough, room echo overlapping the next slot, a phone that briefly ducks the mic — kills the entire frame, and the next attempt costs another two seconds.

The fix is to stop sending the beacon as a sequence at all.

## 1. The whole beacon in one chord

Instead of tones over time, play the beacon as **simultaneous tones held continuously**:

- one **pilot tone** always on — "a session is broadcasting here"
- one tone chosen from a **tens group** (10 possible tones)
- one tone chosen from a **units group** (10 possible tones)

Beacon 47 is simply: pilot + tens-tone #4 + units-tone #7, all sounding at the same time, continuously.

There is no frame, no sync, no ordering, no checksum to lose. A listening phone can start at any instant, and it does not matter what it missed before. Whatever half-second of audio it hears is a complete message.

## 2. Long integration instead of fast guessing

Because the tones are held, the listener can measure each frequency over a ~250 ms window rather than a 21 ms block. That is roughly a **ten-fold improvement in signal-to-noise** for free: talking, wind and clatter are spread across time and frequency, while the beacon tones stay in exactly the same place and add up. Windows overlap by 75%, so a fresh decision arrives every ~60 ms.

Decision rule per window: pilot must be present, then pick the strongest tone in the tens group and the strongest in the units group, each judged against its own rolling noise floor (this part already works well and stays).

## 3. Fire fast, but not on noise

A beacon is accepted when the **same value wins 3 of the last 5 windows** — about 0.5 s of agreement. Noise cannot hold the same two tones steady across 300 ms, so this is both far quicker and stricter than the current "two whole frames agree within 25 s".

Expected time from pointing the phone at the sound to "Present": **well under a second**, versus 4-5 s best-case today.

## 4. Still works on phones that filter the top of the band

Each of the three tones is mirrored into a second, higher band, as today. A phone that rolls off above 18 kHz decodes from the low copy; one with a weak low-band mic decodes from the high copy. The scorer takes the better of the two per tone.

## 5. Emitter changes

- Five oscillators (pilot, tens, units, plus the mirrored copies) held on with soft ramps.
- Duty cycle 700 ms on / 300 ms off — still far more than the 250 ms a listener needs, and gentler on the speaker than continuous output. The existing gain level, boost toggle and 5-minute auto-stop stay.

## 6. Student-side experience

- The radar reflects the new model: pilot lock ("signal found"), then tens/units lock, then Present.
- Progress no longer resets — with no frame there is nothing to restart.
- If nothing decodes in 15 s, the typed-code fallback is surfaced automatically.
- Diagnostics panel retuned to show pilot / tens / units groups with per-tone margin.

## Technical details

- `src/lib/ultrasonic.ts` rewritten around a chord protocol: `PILOT_FREQ`, `TENS_BASE`, `UNITS_BASE`, 200 Hz spacing per group, mirrored high band; 21 target frequencies total.
- Listener switches to a 4096-sample ring buffer with 1024-sample hop, Goertzel over the ring each hop (≈250 ms window, ≈60 ms decision rate). `ScriptProcessorNode` stays for compatibility.
- Detection: per-frequency `RollingFloor` (kept), pilot margin gate, per-group argmax with a separation margin, then a 5-window majority vote (3-of-5) replacing `decodeFrame` / run-grouping / vote-banking. `decodeFrame`, `symbolRuns`, sync and checksum logic are deleted.
- `SignalReading` keeps its shape where possible (`strength`, `confidence`, `candidate`, `confirmations`) so `MicDiagnostics.tsx` and `home.tsx` need only small updates; `frameProgress` becomes a lock-progress value.
- `src/lib/ultrasonic.test.ts` rewritten: synthesise the chord, mix in babble/hiss/rumble at several levels, low-pass at 17.6 kHz to simulate a filtered phone, assert decode within one second of audio, and assert pure noise never decodes.
- Emitter and faculty screen: same controls, chord scheduling instead of slot scheduling.
- No database or server-function changes — the beacon stays a 2-digit session value.
