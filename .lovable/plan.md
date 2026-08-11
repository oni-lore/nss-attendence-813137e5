# Shorter audio beacon + safer speaker output

Two problems to solve: the tone frame is too long and fragile to decode, and you're worried about the phone speaker being driven hard for minutes on end.

## 1. Two-digit session beacon (audio path)

Today the phone has to sing the whole 6-digit rotating code, so one frame is 8 tones (~2 seconds) and a single missed tone kills the whole frame. Instead:

- When a session starts, the server assigns it a **2-digit beacon number** (00-99), fixed for that session and different each time a session is created.
- The audio frame becomes `[SYNC] d1 d2 [checksum]` — 4 tones instead of 8. Roughly 1 second per frame, so a listening phone gets a full decode attempt twice as often, and there is far less to go wrong.
- The student's phone decodes the 2 digits and sends them up; the server matches them against currently-open sessions and marks attendance.

Security note: 2 digits alone is guessable, so the beacon is not treated as a secret. It only says "which open session is this". Protection stays where it already is: you must be signed in, the session must be open, one attendance row per student per session, and the device-hash rule that blocks one phone marking several people. As an extra guard, the server will reject an audio check-in if the beacon matches more than one open session at the same moment (and the beacon picker will avoid handing out a number already in use by another live session).

The typed 6-digit rotating code stays exactly as it is for the manual fallback, with the location check — that path is unchanged.

## 2. Protecting the speaker

Continuous full-volume tone output is the real concern, not the frequency itself. Changes:

- Drop the emitter gain from 0.78 to a moderate level, with a soft ramp in and out of each tone (no hard edges, which is what actually stresses a driver).
- Add a duty cycle: emit a frame, then stay silent for a short rest before the next frame, instead of chirping back to back forever.
- Auto-stop broadcasting after a few minutes of idle broadcasting, with a "resume broadcast" button, so a session left open doesn't hum all afternoon.

At these levels and durations this is comparable to ordinary music playback; the shorter frame plus rest gaps means much less total output than today.

## 3. Reliability, while we're in there

- Because there are only three data tones plus SYNC to distinguish, tones can be spaced further apart in frequency, which makes them much easier to pick out on cheap mics.
- The listener will accept a decode when the same 2-digit value is decoded on two consecutive frames, which removes false positives without needing a big checksum.

## Technical details

- Migration: add `beacon` (text, 2 chars) to `sessions`, unique among open sessions; assigned in `startSession`.
- `src/lib/ultrasonic.ts`: `FRAME_SYMBOLS` 8 → 4, widen `FREQ_STEP`, lower emitter gain, add inter-frame rest, keep the dropout-tolerant run grouping.
- `src/lib/attendance.functions.ts`: `checkIn` accepts either `{ method: "ultrasonic", beacon }` or `{ method: "proximity", code }`; ultrasonic branch resolves the open session by beacon and rejects ambiguous matches.
- `faculty/index.tsx`: show the session beacon alongside the rotating code; emitter reads the beacon, not the code.
- `home.tsx` + `MicDiagnostics.tsx`: updated for the shorter frame and beacon display.
