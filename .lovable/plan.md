# NSS Attendance — Analytics, Motion & Polish

Four workstreams: a faculty analytics page (functionality), plus page transitions, a richer landing page, and deeper glass polish (visual).

## 1. Faculty analytics — new "Analytics" page

New route `src/routes/_authenticated/faculty/analytics.tsx`, visible to faculty and admin, linked in the app shell nav.

**Overview stat cards (top row)**
- Total sessions held, total volunteer-hours credited, average turnout per session, registered volunteers count.

**Charts (recharts, already installed, using existing `--chart-*` tokens)**
- Attendance trend: bar/area chart of attendees per session over time.
- Department breakdown: attendance count and hours per department (BCA, BCom-GIA, BCom-SF, BBA, BSc CS, BSc Chemistry).
- Method split: how check-ins happened (tone vs code vs manual) as a small donut.

**Defaulter list**
- Volunteers below an adjustable attendance-% threshold (slider, default 50%), showing name, NSS ID, department, sessions attended / total, and %.

**Consolidated export**
- One "Export semester report" button producing an `.xlsx` with one row per volunteer: name, NSS ID, roll number, department, semester, sessions attended, attendance %, total hours — the per-student counterpart to the existing per-session export.

All reads use the existing staff RLS policies (attendance, sessions, events, profiles are already staff-readable), so no database changes are needed.

## 2. Page transitions & motion

- Route-change transition in `AppShell`: content keyed by pathname, soft fade + slight rise (reusing the existing `panel-fade` keyframes), fast enough (~250–300 ms) to feel snappy, not sluggish.
- Staggered card entrance on list pages (reports, members, my attendance) — each card fades/rises a few ms after the previous.
- Subtle hover lift on glass cards and press-down feedback on primary buttons.
- All motion respects `prefers-reduced-motion`.

## 3. Landing page upgrade

The current `/` landing is a single column of text. Rework it (keeping the signed-in redirect to `/home`):

- Hero: large display headline over the ember background, glass panel behind the copy, primary "Sign in or register" CTA plus a secondary "How it works" anchor.
- "How it works" — 3-step strip (Faculty starts session → tone plays → volunteers marked present) with icons.
- Keep the existing three feature cards (tone / location backup / proxy-resistant), restyled with the deeper glass treatment.
- Small footer with unit name.
- Update `head()` meta to match the new content.

## 4. Deeper glass polish

In `src/styles.css` and shared components only — no layout rewrites:

- Refine `glass` / `glass-soft`: layered specular highlight (top sheen), gradient border via `border-image`-style mask, slightly stronger blur on floating panels.
- Consistent section-header style (uppercase tracking-widest label + display-font title) across pages.
- Number styling: tabular figures for stats/codes so digits don't jitter as values change.
- Focus-visible rings using `--ring` for keyboard accessibility.

## Technical notes

- New files: `src/routes/_authenticated/faculty/analytics.tsx`, a small `src/lib/analytics-queries.ts` (shared query helpers), optional `src/components/PageTransition.tsx`.
- Edited files: `src/components/AppShell.tsx` (nav link + transition wrapper), `src/routes/index.tsx` (landing), `src/styles.css` (glass + motion tokens), minor class tweaks on existing pages for staggered entrances.
- No database migrations, no new packages (recharts 2.x and xlsx are already dependencies).
- Charts render client-side inside the authenticated (ssr:false) subtree, so no SSR concerns.
