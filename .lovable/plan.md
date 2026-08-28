# Live Session Command Center

## Goal
Give the faculty member a single, magical screen that makes running attendance feel effortless and in control — real-time arrivals, clear stats, and one-tap overrides, all wrapped in the existing Ember Glass aesthetic.

## What we will build
A redesigned `/faculty` session page that becomes a live command center while a session is active.

```text
+--------------------------------------------------+
|  NSS Activity · Camp Day 1              [Stop]   |
|  2 hours credit · Tone + location on             |
+--------------------------------------------------+
|  34 present  |  BCA: 12  |  BCom GIA: 9          |
|  6 pending   |  BCom SF: 7  |  Others: 6         |
+--------------------------------------------------+
|                                                  |
|   [Animated radar]    "Tap Mark me present       |
|                       on volunteer phones"       |
|                                                  |
+--------------------------------------------------+
|  Live arrivals (newest on top)                   |
|  [Riya Shah]  [Arjun Mehta]  [Sneha Patil] ...   |
|  [Dev Sharma]  [Priya Rao]                      |
|                                                  |
+--------------------------------------------------+
|  [+ Add someone manually]  [View full roster]   |
+--------------------------------------------------+
```

## Key pieces

1. **Live arrival wall**
   - Present volunteers appear as animated cards in a masonry-style grid.
   - Newest arrival slides in at the top; older ones drift down.
   - Each tile shows name, NSS ID, department, and a tiny method icon (tone / code / manual).
   - Empty state shows a gentle "Waiting for the first volunteer…" message.

2. **Session stats bar**
   - Total present, total enrolled, attendance percentage.
   - Breakdown by department as small chips.
   - Updates every few seconds via Supabase realtime or polling.

3. **One-tap overrides**
   - "Add someone manually" opens the existing manual-add flow inline, not buried in a separate card.
   - Faculty can remove a mistaken mark with a confirmation.
   - A "Re-centre zone" quick action stays visible but unobtrusive.

4. **Session lifecycle**
   - Prominent, satisfying "Stop session" button with a confirmation.
   - When stopped, the page flips into a summary card: total present, duration, method split, and an "Export Excel" button.

5. **Magical feel preserved**
   - No technical jargon exposed on this screen.
   - The radar stays, but the surrounding UI is calmer and more human.
   - Arrivals use the existing `rise-in` animation with a stagger.
   - Numbers use tabular figures so counters do not jitter.

## Out of scope for this plan
- New backend tables or auth changes.
- Public landing page changes.
- Student-side check-in changes beyond what the faculty page already triggers.

## Technical notes
- Reuse the existing `session-roster` and `moderator-active-session` queries.
- Add a lightweight `useEffect` interval (4 seconds) for the arrival wall.
- Use the existing `attendance` table; no schema changes needed.
- Keep the existing ultrasonic emitter logic untouched.
- The stop-session action can reuse the existing `updateSessionSettings` path or add a dedicated `closeSession` server function.

## Success criteria
- A faculty member can start a session and see volunteers appear in real time without scrolling or searching.
- The page clearly shows how many people are present and from which departments.
- Stopping a session produces an immediate, exportable summary.
- The screen feels calm, magical, and free of technical terms like "beacon", "SNR", or "ultrasonic".
