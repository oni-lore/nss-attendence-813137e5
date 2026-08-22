# Fix the "you are 69912 m away" range problem

## What is actually happening

The open session `test33` has its zone centred at `22.3059, 73.1474` — a coarse,
4-decimal position that matches earlier sessions started from the same computer.
That is a Wi-Fi/IP-derived location (Vadodara), not a GPS fix. Every session the
phone started sits around `21.7258, 73.0437` instead. So the zone centre is
roughly 70 km from where the attendance is really happening, and the student's
correct GPS position is judged "outside the zone".

Two things let this happen:

- Nothing checks how accurate the faculty position is before it becomes the zone
  centre. A browser on a laptop happily returns a city-level guess, and the app
  trusts it exactly like a 5 m GPS fix.
- The location heartbeat keeps sending the same bad position, so the zone never
  corrects itself.
- The student side is judged on a raw distance with no allowance for the
  accuracy either device reported.

## The fix

1. **Reject bad zone centres.** When faculty starts a session or the heartbeat
   runs, also read the reported accuracy. A fix worse than a configurable limit
   (default 75 m) is never used as the zone centre. The session is created
   without a centre instead of with a wrong one.
2. **Show faculty what the phone thinks.** The faculty panel gets a live
   "location accuracy" line (good / weak / unusable) plus a **Re-centre zone
   here** button, so a bad centre can be corrected on the spot instead of
   killing the session.
3. **Allow the accuracy of both phones.** Store the faculty fix accuracy on the
   session and accept a check-in when
   `distance <= chunkRadius + facultyAccuracy + studentAccuracy` (capped so it
   can never balloon past a sane limit). This removes the false rejections
   caused by ordinary indoor GPS drift while keeping a real 70 km gap rejected.
4. **Let faculty turn location gating off mid-session.** A "require location"
   switch alongside the existing sliders, so a session already running with a
   bad centre can fall back to ultrasonic + SNR + device binding immediately.
5. **Clear message on failure.** Instead of a bare distance, tell the student
   whether the problem is their signal or the zone, and tell faculty when the
   session's own centre looks unreliable.

## Technical notes

- `src/lib/geo.ts`: return `accuracy` alongside coordinates; drop
  `maximumAge` to 0 for the zone centre so a stale cached city-level fix is
  never reused.
- Migration: add `location_accuracy_m` to `sessions`, and allow
  `require_location` to be updated after start.
- `src/lib/attendance.functions.ts`: `startSession` and `updateSessionLocation`
  ignore fixes above the accuracy limit; `updateSessionSettings` accepts
  `requireLocation`; `checkIn` uses the accuracy-aware tolerance and returns
  clearer reasons.
- `src/routes/_authenticated/faculty/index.tsx`: accuracy readout, re-centre
  button, require-location switch.
- `src/routes/_authenticated/home.tsx`: send the student's reported accuracy
  with the check-in.
- The currently open `test33` session will be re-centred or have its location
  requirement cleared so testing can continue right away.
