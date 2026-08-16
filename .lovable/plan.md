# Anti-cheat upgrade: desk-range proof, device binding, rotating beacon

Three problems to solve: (1) students must be at the desk, not 40 m away, (2) one phone must not be used to mark several accounts, (3) a recorded tone must expire fast without hammering the server.

## 1. Desk-range proof — use loudness, not GPS

Phone GPS is accurate to roughly 10-30 m outdoors and worse indoors, so it can never tell "at the desk" from "across the room". It stays only as a coarse campus-level sanity check.

The real range gate becomes the tone itself. The student's phone already measures how strongly it hears the beacon. Loudness falls off sharply with distance, so we use it as the ruler:

- The phone reports the measured signal strength (SNR in dB) of the beacon along with the check-in.
- The server rejects anything below a "near the desk" threshold.
- Faculty gets a range selector on the session screen: **Desk (very close)** / **Room** / **Ground**, which simply sets that threshold. Default: Desk.
- The student screen shows a live "Move closer" / "In range" indicator driven by the same number, so nobody is confused about why it failed.
- Calibration: the faculty device sets the broadcast volume, so the threshold is defined relative to that. We start with values derived from the existing decoder test suite and expose the three presets so you can tune it in the field on day one.

This also naturally blocks the phone-in-a-pocket-at-the-back case, and a replayed recording played at normal phone-speaker volume from a distance.

## 2. Device binding — one phone, one volunteer

New table `device_bindings`: device hash, the account it is bound to, first seen, last seen.

Rules enforced on the server at check-in:
- First time a device checks in, it binds to that account.
- If a different account later checks in from the same device, that check-in is **rejected**, and both check-ins for that session are flagged for review rather than silently accepted.
- Every flagged case is written to a `flags` table: device hash, both accounts, session, time.
- Faculty/admin get a "Flagged check-ins" panel in the session report showing exactly what you asked: "from this device, this other account also signed in". Admin can clear a flag (legitimate cases: shared family phone, replaced device) which re-binds the device.

The device hash also gets strengthened beyond the current value — a stable random ID stored on the device, combined with hardware/browser characteristics, so clearing one alone does not produce a fresh identity.

## 3. Rotating beacon — cheap for the server

The 2-digit beacon becomes time-derived instead of stored: `beacon = HMAC(session secret, time window)`, the same maths already used for the 6-digit code. No extra database writes, no timers, no polling — both sides compute it independently from the clock.

- Window: 15 seconds; the previous window is also accepted, so a slow decode still passes. A recorded clip is worthless after ~30 s.
- Faculty phone just recomputes the beacon each window and keeps broadcasting; no server call per window.
- Concurrent sessions: the stored beacon value is folded into the HMAC so two live sessions never land on the same number in the same window.
- Server cost per check-in: two HMACs. Effectively free.

## 4. Guessing protection

A rotating 2-digit code has only 100 values, so cheating clients could guess. Failed ultrasonic attempts get capped per account per session (5 per minute); repeated failures are flagged in the same panel.

## Technical notes

- `attendance.server.ts`: add `beaconForWindow(secret, storedBeacon, windowIndex)` with a 15 s window and previous-window tolerance.
- `checkIn` server fn: accept `snrDb`, enforce the session's proximity tier, enforce the rotating beacon, run device binding + flagging, apply the rate limit.
- Migration: `sessions.proximity_tier` (desk/room/ground), `attendance.snr_db`, `attendance.flagged`, new `device_bindings` and `attendance_flags` tables, with RLS and grants (students read own rows, staff read all, admin clears flags).
- `src/lib/ultrasonic.ts`: expose measured SNR from the existing detector to the check-in path.
- `home.tsx`: live proximity meter; faculty session screen: range selector; reports: flagged panel.

## What stays impossible to fully prevent

If a student physically hands their unlocked phone to a friend at the desk, no software can tell. Device binding catches account switching on one phone, and the range gate forces everyone to walk to the desk — which is what makes eyeballing it practical for faculty.
