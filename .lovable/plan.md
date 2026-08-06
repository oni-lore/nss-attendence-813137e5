# NSS Attendance — Proximity Check-In

## The honest constraint

Phone-to-phone NFC is not available to websites. Web NFC exists only in Chrome on Android and only talks to NFC tags, never to another phone; iOS Safari has no Web NFC at all. Android Beam (phone-to-phone) was removed by Google in 2020, and card emulation (HCE) is not exposed to browsers. So a literal "tap two phones together" cannot be built in a web app on any browser today — only a native Android+iOS app could come close, and even that is one-directional.

What we build instead gives the same feel with zero extra hardware: the student's phone is verified to be physically next to the moderator by **location + a code that changes every 30 seconds**. The student opens the site, taps one big button, and is marked present. No QR, no roll call, no searching.

Optional second proximity signal (phase 2): the moderator's phone plays an inaudible high-frequency tone carrying the session token; the student's phone hears it through the mic. That is a genuine "hold your phone near mine" moment with no hardware — but it is finicky in noisy fields, so it is layered on top of the code, never instead of it.

## How it works

```text
Moderator                             Student
---------                             -------
Start session for an event    ->      Opens site, already signed in
Phone shows: 4 8 2 9 1 7             Sees "Session active: Tree Plantation"
(new code every 30s)                 Taps "Mark me present"
                                     Phone sends: code + GPS location
Live roster fills in:         <-      Server checks code valid + within
  John Mathew   17:42                 150 m of moderator's location
  Priya S       17:42                 -> marked present
Close session
```

Anti-proxy protections:
- Codes are server-generated, rotate every 30s, and are accepted only for the current window.
- Student location must be within a radius the moderator sets (default 150 m) of the location captured when the session started.
- One check-in per student per session; a device fingerprint is stored so one phone cannot mark several students in a row.
- Moderator sees every check-in live and can remove or manually add anyone.

## Screens

**Public**
- Landing / sign-in — NSS ID + password sign-in, plus sign-up for students.

**Student**
- Home — active session card with the big "Mark me present" button, or "No active session".
- My attendance — list of sessions attended, total hours, attendance percentage.
- Profile — name, NSS ID, roll number, department, year, phone, blood group.

**Moderator**
- Dashboard — start a session (event name, type, hours credit, radius), see past sessions.
- Live session — big rotating code, countdown ring, live roster of who has checked in, absent list, manual add/remove, close session.
- Students — full roster with attendance percentages, add/edit students, export CSV.
- Reports — per-event and per-student attendance, hours totals.

## Data

Backed by Lovable Cloud (database + auth), with row-level security so students only ever see their own records.

- `profiles` — user id, full name, nss_id (unique), roll_number, department, year, phone, blood_group
- `user_roles` — separate table, role enum (`admin`, `moderator`, `student`); roles are never stored on the profile
- `events` — title, description, date, type, hours_credit, created_by
- `sessions` — event, moderator, started_at, closed_at, latitude, longitude, radius_m, current code seed
- `attendance` — session, student, marked_at, method (`proximity` | `manual`), distance_m, device_hash

## Technical notes

- TanStack Start server functions issue and validate the rotating code (HMAC of session secret + 30s time window), so the code can never be forged client-side.
- Distance is computed server-side with the haversine formula from the coordinates the browser's Geolocation API reports; requests outside the radius are rejected with a clear reason.
- Student roster polls the active session every few seconds; the moderator's live roster does the same so check-ins appear within ~2s.
- Roles are checked through a `has_role` security-definer function, never from client state.
- Phase 2 ultrasonic option would use Web Audio `OscillatorNode` on the moderator side and `AnalyserNode` + `getUserMedia` on the student side; it stays behind a toggle.

## Build order

1. Cloud setup: schema, roles, RLS, sign-up/sign-in with NSS ID.
2. Moderator: create event, start session, rotating code screen.
3. Student: active-session detection and proximity check-in.
4. Live roster, manual override, close session.
5. Student attendance history + moderator reports and CSV export.
