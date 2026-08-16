# Answer: yes, the replay trick works today — and here is how to stop it

## What I checked

- `src/lib/attendance.functions.ts` — the check-in server function
- `src/lib/attendance.server.ts` — code/beacon generation

## Current reality

- The 2-digit beacon is chosen **once when the session starts** and stored on the session row. It never changes while the session is open.
- On the ultrasonic path the server only asks: "does an open session have this beacon?" There is **no location check at all** for ultrasonic check-ins (location is only enforced on the typed-code path).
- The only anti-sharing guard is a device check: the same phone cannot mark two different volunteers in one session.

So: a present student can record the tone, send the clip to two absent friends, they play it on their own phones anywhere in the city, and they get marked present. Confirmed weakness, not a theory.

(The 6-digit typed code does rotate every 30 s, so it is much harder to share — but it can still be forwarded within its 30 s window.)

## Plan to close it

### 1. Make the beacon rotate
Derive the 2-digit beacon from the session secret plus a time window (same HMAC approach already used for the 6-digit code), instead of storing a fixed number. The moderator's phone re-broadcasts the new beacon each window; the student's phone decodes whatever is currently in the air.

- Window length: 20 seconds, with the previous window also accepted (so a slow decode still passes). Effective replay life of a recording: under ~40 seconds.
- The student's app sends the decoded beacon **plus** the timestamp it heard it; the server rejects anything outside the live window.

### 2. Bind the check-in to the room
For ultrasonic check-ins, apply the same distance rule the typed path already uses (session coordinates + radius). A friend across town then fails even inside the 40-second window.

### 3. Rate-limit guessing
A rotating 2-digit beacon is only 100 possibilities, so a cheating client could try random numbers. Cap failed ultrasonic attempts per user per session (e.g. 5 per minute) and log them for faculty.

### 4. Optional extra hardening (say the word if you want it)
- Faculty-visible "suspicious check-in" list: same device family, identical decode timing, or check-ins clustered in the same millisecond.
- Continuous listening requirement: student must decode **two different** consecutive beacons before being marked, which a single recorded clip cannot satisfy unless it is long enough — raises the bar but slows honest check-ins by ~20 s.

## Technical notes

- `beaconForWindow(secret, windowIndex)` in `attendance.server.ts`, mirroring `codeForWindow`, returning `00`–`99`.
- `sessions.beacon` becomes advisory only (kept for collision-avoidance between concurrent sessions: still reserve a distinct beacon *family* per open session by mixing the stored beacon into the HMAC so two live sessions never collide in the same window).
- `checkIn` ultrasonic branch: match against current and previous window beacons for each open session, then run the existing haversine radius check.
- Moderator broadcast loop in the faculty session screen re-reads the beacon each window instead of using one static value.

## Expected result after the fix

Recording and forwarding the tone gains an absent student nothing unless they are physically inside the session radius within the same ~40-second window — at which point they are effectively present anyway.
