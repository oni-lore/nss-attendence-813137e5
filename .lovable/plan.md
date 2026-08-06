# NSS Attendance — Ultrasonic Proximity Check-In

## The core idea

The moderator's phone plays a sound that is too high-pitched for humans to hear (~18–19 kHz) but that every phone microphone in the room can pick up. The pitch is switched in a pattern that spells out a secret session token — like a modem encoding data as sound.

Every student's phone listens **at the same time**, decodes the token, and sends it to the server with their logged-in identity. Their screen flips to "Present" on its own. Whole unit marked in seconds, no queue, no QR, no roll call, no tags.

```text
Moderator phone                          Student phones (all at once)
---------------                          ----------------------------
Start session                            Open site, tap "Listen"
Speaker loops inaudible chirp     ~))))  Mic decodes token
carrying token 482917                    Sends "I'm John + 482917" to server
(token rotates every 30s)
                                         Server: token is live -> present
Roster fills live:                <----  Screen: "Present ✓"
  John Mathew  17:42
  Priya S      17:42
Close session
```

Ultrasound does not pass through walls and fades within ~10 m, so hearing the token is itself proof of being in the room.

## Why the moderator broadcasts (not the students)

If students emitted the sound, 40 phones chirping at once would overlap into noise on the moderator's single microphone — forcing them to walk up one at a time. One broadcaster, many listeners, finishes in one shot.

## Fallback: rotating code + location

Ultrasonic can fail: a loud outdoor camp, wind, a cheap speaker that can't reach 18 kHz, or a student who declines mic permission. So a second path always exists.

The moderator's screen shows a 6-digit code that changes every 30 seconds (like Google Authenticator). The student taps "Mark me present"; their phone sends the code plus its GPS coordinates. The server accepts it only if the code is the current one and the phone is within a radius the moderator set (default 150 m) of where the session started.

The student always sees one button. It uses ultrasonic when the sound is heard, and falls back to the code path automatically.

## Anti-proxy protections

- Token/code rotates every 30s, generated and validated server-side — cannot be forged in the browser.
- Location check on the fallback path; optional as a second layer on the ultrasonic path too.
- One check-in per student per session; a device fingerprint blocks one phone marking several students in a row.
- Moderator sees the live roster and can remove or manually add anyone.

## Screens

**Public**
- Landing / sign-in — NSS ID + password, plus student sign-up.

**Student**
- Home — active session card, one big "Mark me present" button, live status (listening / heard / present).
- My attendance — sessions attended, hours, attendance percentage.
- Profile — name, NSS ID, roll number, department, year, phone, blood group.

**Moderator**
- Dashboard — start a session (event name, type, hours credit, radius), past sessions.
- Live session — broadcasting indicator, rotating code with countdown ring, live roster, absent list, manual add/remove, close session.
- Students — roster with attendance percentages, add/edit, CSV export.
- Reports — per-event and per-student attendance and hours.

## Data

Lovable Cloud (database + auth) with row-level security so students see only their own records.

- `profiles` — user id, full name, nss_id (unique), roll_number, department, year, phone, blood_group
- `user_roles` — separate table, role enum (`admin`, `moderator`, `student`)
- `events` — title, description, date, type, hours_credit, created_by
- `sessions` — event, moderator, started_at, closed_at, latitude, longitude, radius_m, token secret
- `attendance` — session, student, marked_at, method (`ultrasonic` | `proximity` | `manual`), distance_m, device_hash

## Technical notes

- **Emitting**: Web Audio `OscillatorNode` on the moderator's phone, switching between two carrier frequencies (18.0 / 18.2 kHz) with a short preamble so listeners can lock on, then the token bits, repeating in a loop.
- **Listening**: `getUserMedia` + `AnalyserNode` FFT on the student's phone; sample the two bins, threshold against the noise floor, recover bits, verify a checksum before sending.
- **Token**: HMAC of the session secret and a 30-second time window, generated and validated in TanStack Start server functions — never derivable client-side.
- **Location**: browser Geolocation API; distance computed server-side with the haversine formula. Out-of-range requests rejected with a clear reason.
- **Live roster**: the moderator's session polls every couple of seconds so check-ins appear within ~2s.
- **Roles**: checked through a `has_role` security-definer function, never from client state.

## Build order

1. Cloud setup: schema, roles, RLS, sign-up/sign-in with NSS ID.
2. Moderator: create event, start session, live session screen with rotating code.
3. Fallback path working end to end: student check-in with code + location.
4. Ultrasonic layer: emitter on moderator, decoder on student, auto-marking.
5. Live roster, manual override, close session.
6. Student attendance history, moderator reports, CSV export.
