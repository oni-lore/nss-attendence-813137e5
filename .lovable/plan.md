# Make the tone decode on every phone, even in a noisy room

The current audio link asks too much of cheap phone microphones: 11 different tones packed 160 Hz apart, decided by "which of the 11 bins is loudest right now". If a phone's mic rolls off at the top of the band, or a chair scrapes at the wrong moment, the wrong bin wins and the frame is lost. This rewrites the link so it is decodable on weak hardware and survives talking, wind and room echo.

## 1. Fewer tones, spaced much further apart

Instead of 11 tones 160 Hz apart, use 5 tones about 400 Hz apart:

- 4 data tones + 1 sync tone.
- The 2-digit beacon (00-99) is written in base 4 as 4 symbols.
- Frame: `SYNC s1 s2 s3 s4 check` — six slots, about 1 second.

Wide spacing means a tone no longer has to beat a neighbour 160 Hz away; it has to beat one 400 Hz away. That is the single biggest reliability win on low-quality mics.

## 2. Frequency diversity (two bands at once)

Every symbol is emitted as **two simultaneous tones** — one in a lower band (~15.8-17.4 kHz) and one in a mirrored upper band (~18.2-19.8 kHz). Phones that filter the high band still hear the low one and vice-versa. The decoder adds the score of both bands per symbol, so a device only needs one of the two to survive.

## 3. Per-tone adaptive threshold instead of winner-take-all

Today one global noise floor is compared against all bins. Instead, each tone gets its **own rolling noise floor** measured over the last ~2 seconds, and detection asks "is this tone loud relative to how loud it usually is here?". This automatically cancels out a phone's frequency response tilt and any steady background hum, and it stops speech or wind (energy well below 15 kHz) from ever registering.

## 4. Goertzel detection instead of the FFT bins

Replace the `AnalyserNode` FFT reads with a Goertzel filter running on the raw microphone samples for exactly the 10 frequencies we care about. It is cheaper, has no bin-alignment error, and lets each tone be measured over a window matched to the tone length — noticeably better signal-to-noise than reading a general-purpose FFT every 20 ms.

## 5. Sturdier framing

- Longer tones (220 ms) with a short guard so room echo from the previous tone dies out.
- Soft-decision decoding: each slot keeps a score per symbol rather than a hard pick, and the frame is accepted on the best-scoring consistent combination that passes the checksum.
- Frames keep being repeated; the existing "two agreeing frames within 20 s" confirmation and the sticky decode progress stay as they are.

## 6. Practical helpers around the audio

- **Louder when needed**: the faculty screen gets a "boost" toggle that raises output gain for a rough room, plus an on-screen reminder to turn media volume up. Default output stays gentle on the speaker.
- **Reception test**: a student-side "test signal" readout (the existing diagnostics panel, retuned to the new tones) showing per-band strength so a failing phone is diagnosable on the spot.
- **Automatic fallback**: if nothing decodes in 20 seconds, the 6-digit code + location fallback is surfaced automatically instead of waiting for the student to scroll.

## 7. Verification

- A local test harness that synthesises the emitter's waveform, mixes in recorded-style noise (speech-band babble, white hiss, low rumble) at several signal-to-noise ratios, and asserts the decoder still recovers the beacon.
- A browser check against the running app to confirm emitter and listener agree end to end.

## Technical details

- `src/lib/ultrasonic.ts`: `SYMBOL_COUNT` 11 → 5, base-4 beacon encoding, dual-band `symbolFrequencies(symbol): [low, high]`, `TONE_MS` 220, `FRAME_SYMBOLS` 6, checksum over the base-4 symbols.
- Emitter: two `OscillatorNode`s (one per band) sharing one gain envelope with the existing soft ramps, inter-frame rest and 5-minute auto-stop preserved; add an `EMIT_GAIN` / boost multiplier.
- Listener: `AudioWorkletNode` (fallback to `ScriptProcessorNode` where unavailable) feeding a Goertzel bank over the 10 target frequencies; rolling per-tone median floor; soft-decision frame decode; existing vote-banking, `SignalReading` shape and sticky progress kept so `MicDiagnostics.tsx` and `home.tsx` need only minor updates.
- `getUserMedia` constraints get a graceful retry with default constraints when `echoCancellation/noiseSuppression/autoGainControl: false` is rejected (some Android browsers fail the whole request).
- No database or server-function changes; the beacon stays a 2-digit value.
