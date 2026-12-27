# GURU IPL AUCTION ARENA — Design System

Everything visual in the app should come from **two files**:

| File | What it holds |
| --- | --- |
| `src/styles/design-system.css` | Tokens only — colour, type, spacing, radius, elevation, motion, layering, global baseline behaviour. |
| `src/styles/ui-system.css` | Component classes (`.ds-*`) built from those tokens, plus an **ADOPTION** section that maps existing UI onto the system. |

Import order is fixed: `design-system.css` loads before the feature CSS
(`lobby-v3.css`, `landscape-phone.css`, …) so it can never fight the app it
describes, and `ui-system.css` loads **last** so the system wins the cascade
where it has explicit rules. `main.tsx` owns both imports.

React primitives live in `src/components/ui/` and emit the same `.ds-*`
classes, so JSX and plain CSS can never drift apart.

---

## 1. Colour

Palette is taken from what the app already ships — no new hues were invented.

### Brand

| Token | Value | Use |
| --- | --- | --- |
| `--gold-100` | `#fff8e0` | highlight on gold surfaces, selected text |
| `--gold-200` | `#ffe08a` | labels, badge text |
| `--gold-300` | `#f5c542` | **primary accent** — CTAs, active states |
| `--gold-400` | `#e0b136` | gradient mid-stop |
| `--gold-500` | `#c9a227` | deep gold, gradient end |
| `--gold-600` | `#a9761a` | shadowed gold |

### Surfaces

`--navy-950` `#05081a` (app) · `--navy-900` `#070d24` · `--navy-850` `#0a1332` ·
`--navy-800` `#0d1533` · `--navy-700` `#111c42` · `--navy-600` `#16224e` ·
`--navy-500` `#1d2a5e`; plus `--steel-500…200` for borders and hairlines.

Semantic aliases: `--bg-app`, `--bg-canvas`, `--surface-1/2/3`,
`--surface-sunken`, `--surface-glass`.

### Text

| Token | Use |
| --- | --- |
| `--fg-strong` `#fff` | display headings |
| `--fg-primary` `#eef2ff` | body copy |
| `--fg-secondary` `#c3cde8` | secondary copy |
| `--fg-muted` `#97a4c4` | metadata |
| `--fg-faint` `#7f8cb0` | de-emphasised metadata |
| `--fg-on-gold` `#191306` | text on gold buttons |
| `--fg-disabled` | disabled text |

### States

`--state-success #2fbf71`, `--state-warning #f2c14e`, `--state-danger #e2574c`,
`--state-info #67d7e5` — each with a `*-soft` background tint.
Interaction: `--state-hover`, `--state-active`, `--state-selected-bg`,
`--state-selected-border`, `--disabled-opacity: 0.45`.

Accents used sparingly for the cosmic layer: `--accent-cyan`, `--accent-blue`,
`--accent-purple`.

---

## 2. Typography

One family (`--font-primary` Inter, display `--font-display` Barlow Condensed —
both already loaded through `@fontsource`), one scale:

| Role | Token | Size |
| --- | --- | --- |
| Hero | `--text-hero` | 28 → 40px |
| Page title | `--text-page` | 22 → 28px |
| Section | `--text-section` | 17 → 20px |
| Card title | `--text-card` | 15 → 18px |
| Body | `--text-body` | 14px |
| Label | `--text-label` | 13px |
| Metadata | `--text-meta` | 12px |
| Micro caption | `--text-micro` | 11px |

`--text-floor` (11px) is the documented legibility floor: nothing should render
below it without an explicit exception.

Weights `400/500/600/700/900`, line heights `--line-tight/snug/normal/readable`,
tracking `--tracking-label` (0.08em, uppercase labels) and `--tracking-caps`
(0.12em, CTAs).

Classes: `.ds-hero`, `.ds-page-title`, `.ds-section-title`, `.ds-card-title`,
`.ds-body`, `.ds-label`, `.ds-meta`, `.ds-eyebrow` — or `<Heading variant>`.

> Equivalent elements get the *same* size, weight and tracking. Micro labels
> are `--text-micro` / 900 / 0.08em everywhere: PURSE, PLAYERS, SQUAD SIZE,
> RATINGS, TIMER, POOL, OVERS, TOURNAMENT, SIMULATION.

---

## 3. Spacing

4px scale: `--space-1` 4 · `--space-2` 8 · `--space-3` 12 · `--space-4` 16 ·
`--space-5` 24 · `--space-6` 32 · `--space-7` 40 · `--space-8` 48.

Rhythm presets: `--gap-inline`, `--gap-stack`, `--gap-section`, `--pad-card`,
`--pad-panel`, `--pad-control-x`, `--pad-screen`. New CSS must not introduce
arbitrary margins outside this scale.

---

## 4. Buttons

`.ds-btn` + one variant + optional size.

| Variant | Look | When |
| --- | --- | --- |
| `primary` | gold gradient, dark text, gold glow | the single main action |
| `secondary` | filled navy surface | second action in a pair |
| `outline` | transparent, gold hairline | equal-weight alternative |
| `ghost` | no fill, muted text | tertiary / dismiss |
| `danger` | red tint + red border | destructive |

Modifiers: `--icon` (square), `--sm/md/lg`, `--block`.

Heights come from tokens — `--control-h-sm` 28 · `md` 36 · `lg` 44 · `xl` 54 —
so two buttons of the same variant/size are pixel-identical. Hover brightens,
active translates 1px, disabled drops to `--disabled-opacity` and loses glow.

```tsx
<Button variant="primary" size="lg" iconRight={<Icon name="arrow" />}>START AUCTION</Button>
<Button variant="outline">RESHUFFLE</Button>
<Button variant="ghost" iconOnly aria-label="Settings"><Icon name="settings" /></Button>
```

---

## 5. Cards & panels

`.ds-card` (radius 12, card padding, hairline border, card shadow) with
`--raised`, `--glass`, `--sunken`, `--selectable`, `--selected`.
`.ds-panel` (radius 14, gradient surface) for page-level blocks with an
optional header/footer.

```tsx
<Card tone="glass" selectable selected={mode === 'open'}>…</Card>
<Panel header={<Heading variant="section">My squad</Heading>}>…</Panel>
```

Selected state is identical everywhere: selected border + gold tinted gradient
+ gold glow.

---

## 6. Inputs & controls

`.ds-field` (label → control → hint), `.ds-input` / `.ds-select`,
`.ds-seg` (segmented option group), `.ds-slider`, `.ds-stepper`, `.ds-toggle`.
Focus is always `--border-focus` + gold glow; disabled always
`--state-disabled-bg` + `--fg-disabled`.

```tsx
<Field label="Squad size" hint="Locked for this mode">
  <Segmented ariaLabel="Squad size" value={n} onChange={setN} options={…} />
</Field>
```

---

## 7. Icons

One family (`src/components/Icon.tsx`, 20 stroke icons). Sizes via
`--icon-sm` 18 · `--icon-md` 20 · `--icon-lg` 24 (`.ds-icon`), colour always
`currentColor`, gap to text `--space-2`. Never mix filled and outlined icons
for the same role.

---

## 8. Badges

`.ds-badge` with `--gold`, `--success`, `--warning`, `--danger`, `--info`,
`--solid`. Used for YOU, LIVE, SOLD, ₹120 Cr, 3/8.

---

## 9. Motion & layering

`--motion-fast` 180ms · `--motion-standard` 280ms · `--motion-slow` 420ms,
easings `--ease-standard`, `--ease-emphasis`; all collapse to 1ms under
`prefers-reduced-motion`. Layers: `--z-raised/sticky/overlay/modal/toast`.

---

## 10. Adoption status

Done in this pass (each one verified with headless-Chromium screenshots at
1693×843 and 800×444):

* Tokens defined once; legacy aliases (`--navy`, `--gold`, `--card`, `--line`,
  `--muted`, `--text`, `--radius`) mapped into the semantic layer so the 14k
  lines of existing CSS keep working.
* Global baseline: font stack, inherited form-control font, one focus ring,
  one disabled treatment, one selection colour, reduced-motion support.
* Radii snapped: mode cards 18, setting/purse/point cards 12, segmented groups
  8, buttons 10.
* Control heights: every launch/CTA button 44, every segment 36, purse ± 28.
* Micro labels unified to 11px / 900 / 0.08em / `--gold-200`.
* Hover / selected / disabled states unified for segment buttons, launch
  buttons and the reveal footer.
* `OVERS` in OPEN BID was the only option group rendered as a 2×2 grid of
  36px cells inside a 78px box; it now fills its card in one row like TIMER,
  POOL, SQUAD and TOURNAMENT (`ui-system.css` §8.6).
* Reveal footer buttons are now the `Button` primitive.

Known gaps (deliberately not touched in this pass):

1. **Auction room overflows the viewport on desktop** — `documentElement`
   scrollHeight is 1425px at 843px tall, so bid controls sit below the fold.
   This is a page-level layout fix, not a token fix.
2. **Small viewports** (800×444) render 8–10px text because the app still
   scales with `vw` units instead of the `GameStage` rem root. Fixing it is
   the rem migration, which changes every screen.
3. Many feature stylesheets still hardcode hex values; they should be migrated
   screen-by-screen to the semantic tokens (no visual change expected).
4. `.open-bid-segmented` markup is still hand-written per mode; the
   `Segmented` primitive is ready but adoption has to move the legacy layout
   rules onto `.ds-seg` first (attempting it inside `.open-bid-setting`
   collapsed the group to content width).
