# Landing page: college + NSS identity, no exposed mechanics

## Goal
Replace the current "How it works" / feature-card landing page with a first-screen experience that introduces **Narmada College Of Science and Commerce** and the NSS unit, while keeping the attendance mechanism completely hidden. The page should feel playful and magical, not technical.

## What will change

### 1. Hero section
- Keep the existing ember-glass background and glass card styling.
- Rewrite the headline and sub-headline to be fully abstract:
  - Headline: something like "NSS Attendance, made effortless" or "One moment. Everyone counted."
  - Sub-headline: focus on the outcome for the unit, never on tones, codes, or location.
- Remove the "How it works" CTA button.
- Keep the primary "Sign in or register" button.

### 2. College / NSS identity section
- Add a prominent identity card:
  - **Narmada College Of Science and Commerce**
  - **National Service Scheme (NSS) Unit**
  - Optional tagline: "Not Me, But You"
- Use official, respectful language; no technical explanation.

### 3. Replace steps + feature cards
- Remove the entire "How it works" 3-step grid.
- Remove the "Built for the field" feature grid (no mention of inaudible tone, location backup, proxy-resistance).
- Add a new values/benefits grid in its place, framed around NSS ideals and the volunteer experience:
  - Service
  - Leadership & discipline
  - Community
  - Trust / transparency
- Each card stays glass-morphic but the copy is human, not mechanical.

### 4. Playful + magical motion
- Add a subtle ambient background layer: soft floating orbs / gradient blobs that drift slowly behind the glass cards.
- Add a gentle pulse animation on the primary CTA and the NSS badge.
- Keep motion lightweight so it does not hurt performance on mobile.

### 5. SEO / meta
- Update `title` and `description` in the route `head()` to remove "tone" / "inaudible" / "decodes" language.
- Keep the description focused on NSS attendance and the college.

### 6. Files touched
- `src/routes/index.tsx` — full rewrite of landing content and structure.
- `src/styles.css` — add ambient orb / pulse utilities if not already present.
- `src/components/AppShell.tsx` — only if nav copy needs to change (not expected).

## Out of scope
- No changes to authentication, attendance logic, sensors, or faculty/student flows.
- No new routes or backend work.
- No change to the ember-glass color system.

## Success criteria
- The public landing page no longer explains how the tone/code/location system works.
- A visitor immediately sees the college name and NSS identity.
- The page still feels modern, magical, and on-brand with the existing glass theme.
