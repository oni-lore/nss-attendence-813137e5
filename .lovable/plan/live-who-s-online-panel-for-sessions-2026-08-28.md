# Live "Who's Online" Panel for Sessions

## Goal

When a session is live, faculty/admins see — near the top of the Live session card, not at the bottom — exactly how many students are online right now trying to check in, who they are, and how that compares to present/total.

## How it works

Uses the backend's realtime presence (no new tables): every student's phone joins a shared live channel for the active session while their home page is open; the faculty page subscribes to the same channel and receives the live list of who's connected. Leaving the page or closing the browser removes them automatically within seconds. regardless of they are on the homepage or not there are considered online so think accordingly 

## Changes

### Student side — `src/routes/_authenticated/home.tsx`

- When an active session exists, join presence channel `session-{id}` and track `{ userId, name, present: bool }`.
- Update the tracked `present` flag when their own attendance is marked (so faculty sees who's still pending vs done).
- Untrack/leave the channel on unmount or when the session ends.

### Faculty side — `src/routes/_authenticated/faculty/index.tsx`

- New `**useSessionPresence(sessionId)` hook** (`src/hooks/useSessionPresence.ts`): subscribes to `session-{id}`, returns the live list of online students from presence state. Faculty join as observers only (not tracked as students).
- New **"Online now"** glass section placed directly under the Live session header, above the beacon/code grid:
  - Big count: `7 online · 4 present · 23 total` (total = active members).
  - Pills/chips of online students' names; names turn amber/teal once marked present.
  - Hint line: "16 not here yet" so faculty instantly see who's legit trying vs absent.
  - Subtle pulse animation on the count; live updates with no refresh.

## Technical notes

- Presence is ephemeral realtime state — nothing stored in the database, no schema changes, no RLS changes.
- Channel name derives from the session id; when no session is live, nothing is shown.
- Works alongside the existing 5s roster polling; presence only adds the "online" layer.