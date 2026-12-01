# Design Guide

This document is the source of truth for the visual system of the Habits app. When you add UI, your job is to make it indistinguishable from what's already there. When the implementation diverges from this doc, update the doc.

## 1. Concept

**Quiet Discipline.** A private ledger of small acts, printed on warm paper, in deep moss-green ink. Editorial calm — not playful, not corporate, not minimalist-for-its-own-sake. The aesthetic rewards restraint: a single color signal does more work than three.

Three words to keep in mind: **warm, intentional, quiet.**

## 2. Color

All colors are defined as OKLCH CSS variables in `frontend/src/index.css` and exposed to Tailwind via `@theme inline`. **Never reach for `bg-white`, `text-neutral-*`, `bg-red-*`, etc.** — use the token.

### Palette

OKLCH is the source of truth (it's what `index.css` declares). Hex values are approximate — for reference and design tools only; **do not paste them into code**.

#### Neutrals — the paper and the ink

| Swatch | Token | OKLCH | ~Hex | Role |
|---|---|---|---|---|
| ░ | `--paper` | `oklch(0.961 0.012 80)` | `#F4F0E8` | App background. The warm bone canvas. `body` only. |
| ▒ | `--paper-deep` | `oklch(0.935 0.018 78)` | `#ECE6D9` | Recessed background, hover wells, subtle insets. |
| □ | `--card` | `oklch(0.995 0.003 80)` | `#FDFCFA` | Surface for cards, inputs, dropdowns. Warm off-white. |
| ▓ | `--hairline` | `oklch(0.88 0.012 75)` | `#DDD6C8` | All borders and dividers. 1px only. |
| ▪ | `--ink` | `oklch(0.22 0.012 60)` | `#2A2722` | Headings, body text. Near-black with a warm cast. |
| ▫ | `--ink-soft` | `oklch(0.42 0.010 65)` | `#5C5750` | Secondary text — labels, captions, helpers. |
| · | `--ink-faint` | `oklch(0.62 0.008 70)` | `#918C82` | Tertiary text — mono micro-labels, disabled, ellipses. |

#### Accents — the moss, the clay, the ember

| Swatch | Token | OKLCH | ~Hex | Role |
|---|---|---|---|---|
| ● | `--moss` | `oklch(0.46 0.085 152)` | `#4A6F54` | Primary accent. Focus rings, hover ink, dot markers. |
| ● | `--moss-deep` | `oklch(0.36 0.080 152)` | `#335240` | Affirmative value text (active habits, primary buttons). |
| ◌ | `--moss-tint` | `oklch(0.94 0.030 152)` | `#E2EDDD` | Affirmative wash. Hover backgrounds on accent items. |
| ● | `--clay` | `oklch(0.74 0.090 55)` | `#D49F75` | Warm marker. Active-user pill. Tertiary — use sparingly. |
| ● | `--ember` | `oklch(0.48 0.130 28)` | `#9C4533` | Negative accent + destructive. Cost values, delete actions. |
| ◌ | `--ember-tint` | `oklch(0.94 0.030 28)` | `#F1E0D9` | Negative wash. Soft warning/error backgrounds. |

#### Hue map

The whole palette sits on a deliberate hue arc through OKLCH:

```
  28° ember       55° clay      80° paper       152° moss
  (warm red) ── (terracotta) ── (warm bone) ── (deep green)
```

Three warm tones (28/55/80°) and one cool counterweight (152°). That's why moss feels grounded next to the paper instead of foreign — and why ember reads as a darker sibling of clay rather than a foreign alert red. **Stay on this arc.** If you ever need a new accent, place it on the same line (e.g. ~115° for a deeper olive) before reaching for a different hue family.

#### Tailwind class reference

Every token is exposed as a Tailwind utility through `@theme inline` in `index.css`. Most-used:

```
bg-paper          bg-paper-deep      bg-card
text-ink          text-ink-soft      text-ink-faint
border-hairline   divide-hairline
text-moss         text-moss-deep     bg-moss-tint
text-clay         bg-clay/15
text-ember        bg-ember           bg-ember-tint
```

Opacity modifiers (`bg-ember/90`, `text-moss-deep/80`, `border-ember/25`) are the right tool for subtle variants — don't add new tokens for tinted versions of existing ones.

### Rules

1. **One color per signal.** A bad-habit card tints the *number*, not the card. The hairline + label stay neutral. If you find yourself adding a border tint AND a background AND colored text, delete two of them.
2. **Color carries meaning, not decoration.** If the user can't articulate why something is moss or ember, it shouldn't be moss or ember.
3. **Zero-states are neutral.** `cost = 0` is ink, not ember. `activeHabits = 0` is ink, not moss. Color only fires when there's something to say.
4. **User-chosen habit colors** (per habit definition) are kept as raw hex but **rendered as 2px dots, never as filled chip backgrounds.** They are markers in the user's vocabulary, not part of the system palette.
5. **Never introduce a new color without a new token.** If you need a new accent, add a `--token` to `index.css` and `@theme inline` — don't inline a hex.
6. **Charts mirror tokens by value, never by foreign hex.** Nivo applies some `theme`/`colors` values as SVG *attributes* (e.g. `<line stroke>`), where `var(--token)` does **not** resolve. So inside chart config, use the token's OKLCH literal with a comment naming the token (e.g. `const INK_SOFT = 'oklch(0.42 0.010 65)'; // --ink-soft`). Where a color lands in an inline `style` (a CSS property — heatmap cells, dot markers), prefer `var(--token)` directly. Either way, the value must come from the palette — never `#525252`, `#e5e5e5`, `#ef4444`, or a stray `#999` fallback. The negative-habit color in the heatmap is `--ember`, matching rule §2.
7. **Color-dot fallbacks are `var(--ink-faint)`.** When a habit color is somehow missing, dots/bars fall back to ink-faint — not a neutral gray.

## 3. Typography

Three families, loaded from Google Fonts in `frontend/index.html`:

| Family | Role | Token |
|---|---|---|
| **Fraunces** (variable serif) | Display — page heroes, section titles, large data | `font-display` |
| **Geist** (variable sans) | Body — everything readable | `font-sans` (default) |
| **JetBrains Mono** | Micro-labels, dates, numeric metadata | `font-mono` |

### Rules

1. **Page hero pattern.** Every top-level page opens with: eyebrow (`<p class="eyebrow">`) → Fraunces 4xl/5xl heading with tight tracking → optional one-line ink-soft tagline. See `pages/Home.tsx`, `pages/Metrics.tsx`.
2. **Eyebrows.** Use the `eyebrow` utility (defined in `index.css`): mono, 11px, 0.18em tracking, uppercase, ink-faint. Pair with a flexing `<div class="h-px flex-1 bg-hairline" />` for section dividers.
3. **Headings are Fraunces.** All `h1/h2/h3` inherit `font-display` from the base layer. Don't override to sans.
4. **Card values use sans.** Inside score cards, entry rows, and lists, values are `text-xl font-semibold` Geist — not Fraunces. Reserve serif for narrative hierarchy, not data density.
5. **Tabular nums for numbers.** Anything that changes — counts, currency — gets `tabular-nums`.
6. **Italic moss for the user.** The user's name in the Home hero is italic Fraunces in `text-moss-deep`. Don't reuse this treatment for anything else.

## 4. Surfaces & Composition

### Cards

Use the `surface` utility (`index.css`) for elevated cards. It bundles: `bg-card`, 1px `--hairline` border, generous radius, soft layered shadow with an inset highlight.

For lighter rows (list items, score cards), keep it flat: `rounded-md border border-hairline bg-card p-3`.

### Radius scale

- `radius-sm` (≈8px) — chips, tiny buttons
- `radius-md` (≈10px) — inputs, default
- `radius-lg` (14px) — surfaces, dialogs (default `--radius`)
- `radius-xl` (≈20px) — large feature cards

### Width

There is no global content width. Each page sets its own:

- Today, Journal, Rewards, Settings index (editorial column): `max-w-2xl`
- Settings pages (form-heavy): `max-w-3xl`
- Metrics (data-dense): `max-w-5xl`

The header (`components/Header.tsx`) deliberately spans the full viewport — it adopts the visual width of whichever page is showing rather than fighting it. It reads as its own surface: the warm off-white card (never a cold `#fff`) with a 1px `--hairline` bottom border — `bg-card/95` on touch devices, `bg-card/90` + `backdrop-blur-md` only under `pointer-fine:` (WebKit's backdrop-filter flickers over scrolling content on iOS, and every iOS browser is WebKit). At the top of the page that's all — the bar stays flat, true to the system. A soft elevation shadow (in the `surface` shadow language) fades in via `transition-shadow` **only once the page scrolls** (`window.scrollY > 8`), so the lift appears exactly when there's content sliding beneath the bar and never as idle decoration. This is the one sanctioned per-element shadow; don't make it static, and don't add shadows to other surfaces (§5).

The header carries no destinations: the brand (or, on a Settings page, the way back to the Settings index), the pending-changes indicator, the user switcher and the Settings gear (moss-tint wash while any Settings page is open).

### Bottom tab bar

`components/TabBar.tsx`: fixed to the bottom, full width, the **same surface as the header** — `bg-card/95`, blurred at `bg-card/90` only under `pointer-fine:`, a 1px `--hairline` *top* border, `pb-[env(safe-area-inset-bottom)]` for installed PWAs, `transform-gpu backface-hidden` so iOS WebKit keeps it on its own layer instead of blinking it during momentum scroll — and always flat (it never takes the header's scroll shadow). A 64px row, content capped at `max-w-lg`: four tabs (Today, Journal, Rewards, Metrics) around the one primary action. Each tab is a 20px Lucide icon over an 11px Geist label; the current one turns `text-moss-deep` and shows a 4px `bg-moss` dot under the label — the logo's dot, never a pill or a filled background. The centre **Log entry** button is a 48px `bg-moss-deep` circle with the `+` in primary-foreground: flat, no shadow, `bg-paper-deep` + ink-faint when disabled. The Rewards tab takes a clay dot on its icon while money is waiting to be moved — clay keeps meaning "money waiting on the User" and nothing else. Anything else fixed to the bottom (the install prompt) sits above the bar, never over it.

### Reward cards (Rewards, and compact on Today)

The one place a list uses `surface` cards: each active Reward is a feature card, because it is what the habits are *for*. Anatomy, top to bottom: habit color dot + habit name (`text-xs` ink-soft) and the edit pencil → Reward name in Fraunces `text-xl` (narrative, so serif) → Pot in Geist `text-2xl font-semibold` with "of <price>" in ink-soft and a mono percentage → a 2px-high bar (`bg-paper-deep` track, `bg-moss-deep` fill, `bg-moss/25` preview of the current week) → a hairline-separated **this-week track** of seven `rounded-sm` cells (moss = counts, card + hairline = still open, today dashed moss, paper-deep = missed, dashed at half opacity = before the Reward started, dashed ink-faint over `bg-paper-deep/50` = paused) with one ink-soft sentence and the **Log today** outline button in moss → money still to move, in a recessed `bg-paper-deep/70` strip whose only color is a clay dot. One signal per thing: moss means earned or earnable, clay means money waiting on the User, and nothing turns ember — a missed day is neutral, never a warning. While the habit is paused, a neutral *Paused* chip (`bg-paper-deep text-ink-soft`, the same pill as in the Settings habit row) sits after the habit name on both cards, and the track's sentence says the habit is paused instead of what the week needs — no ember, no blame.

On **Today** the same Rewards are one `surface` with hairline dividers, a compact row each: dot + habit or Routine name → Reward name in Fraunces `text-lg` (a link to Rewards) with the Pot "of <price>" on the right → the same this-week track and **Log today**. No bar, no pencil, no money strip: what is waiting to be moved is summed once, above, in a single recessed `bg-paper-deep/70` strip with a clay dot that links to Rewards.

### Settings index

A grouped list, not a page of forms: an eyebrow per group ("<User>'s", "shared by everyone") over one `rounded-lg border border-hairline bg-card` list with hairline dividers. Each row is a link at least 60px high: a 34px `rounded-md` icon tile (`bg-moss-tint text-moss-deep` for the active User's rows, `bg-paper-deep text-ink-soft` for shared ones), the title in Geist `font-medium`, one ink-soft `text-xs` detail line (truncated) and an ink-faint chevron.

### Section divider pattern

The recurring rhythm across the app:

```tsx
<div className="flex items-baseline gap-3">
  <span className="eyebrow">last 6 months</span>
  <div className="h-px flex-1 bg-hairline" />
  <h2 className="font-display text-2xl tracking-tight">Heatmaps</h2>
</div>
```

Variants flip the eyebrow and title between sides, or replace the title with a mono date range. Use this; don't invent new section chrome.

**Data-viz sections use this same divider** — `SummaryCards`, `ByTypeChartSection`, and `HeatmapSection` all open with eyebrow + hairline + Fraunces `text-2xl`, so the Metrics page reads as one rhythm. The exception is the Home week chart (`WeekChartSection`): it carries **no heading of its own** because the page's "this week" eyebrow divider (which also holds the habit filter) already titles it. Don't stack a second heading on a chart the page has already introduced.

Settings sub-sections and collapsibles use the lighter tier-2 heading — Fraunces `text-lg font-semibold` (still Fraunces, inherited from the base layer) with an ink-soft helper line. Reserve the full divider for top-level data/metric groupings.

## 5. Background atmosphere

The body background is layered (see `index.css`):

1. Solid warm paper
2. Top-right radial moss glow (~55% alpha)
3. Bottom-left radial clay glow (~40% alpha)
4. Fixed SVG grain noise overlay at ~5% alpha

The three image layers live on `body::before`, a `position: fixed` layer sized to the large viewport (`100lvh`) and promoted with `translateZ(0)` — **not** on `body` with `background-attachment: fixed`. iOS WebKit ignores fixed attachment and re-rasterises the gradients and noise on scroll and on every toolbar show/hide, which flickers. `body` keeps only the solid paper colour (also inlined in `index.html` so a cold load never flashes white).

This is **the** atmosphere. Don't add gradients to individual cards — the page already does that work. Cards should stay flat and crisp.

## 6. Motion

Restrained. The base layer ships one keyframe: `rise` (8px upward translate + fade-in over 0.6s with a soft ease).

- `rise` is applied once, to `<main>` in `App.tsx`, so it plays on **app entrance** only. Pages don't carry it: a fade-from-transparent on every tab switch read as a blink on mobile, where tab changes should feel instant. One-off screens (`GateScreen`, `NotFound`) keep their own.
- Entrance keyframes use `animation-fill-mode: backwards`, never `both`/`forwards`: a retained end-state transform keeps the element promoted to a compositing layer for good, and a page-sized layer is tiled lazily by iOS WebKit — blank flashes while scrolling.
- `fill-in` (a one-time `scaleX` grow from the left edge) is the only other keyframe: it animates a progress fill — the Reward bar on Rewards — as the page arrives. It is an entrance, not a state change; later value changes transition `width`. Both `rise` and `fill-in` are switched off under `prefers-reduced-motion`.
- Avoid scattered hover bounces, scroll-jacking, or anything that draws attention without purpose.
- Transitions on interactive elements should target `color`, `background-color`, `border-color`, `opacity` — never `transform` for state changes.

## 7. Forms & controls

- **Inputs & select triggers**: `bg-card` (white), `border-hairline`. Never `bg-transparent` on the warm paper — it reads as disabled.
- **Focus ring**: 3px ring at `ring/50` (moss-tinted). Already wired through the shadcn primitives.
- **Pill-shaped filter selects**: use `rounded-full` for tertiary filters (e.g. habit filter on the Journal). Reserve `rounded-md` for primary form fields.
- **Destructive buttons**: `bg-ember hover:bg-ember/90`. Destructive ghost icons: `text-ember hover:text-ember/80`.
- **Date selection**: always use `<DatePicker>` from `components/ui/date-picker.tsx`. Never reach for `<input type="date">` — the custom picker keeps the visual system consistent across mobile/desktop and renders a Mon-first calendar grid with moss-tinted selection.

## 8. Iconography

Lucide-react. Sized 18px in the header, 16px (`h-4 w-4`) in row actions. Stroke weight default. Wrap header/nav icons in 40×40 circular hit-targets with `hover:bg-moss-tint hover:text-moss-deep`.

## 9. Do / Don't

**Do**
- Use tokens. Always.
- Open a page with the eyebrow → Fraunces hero pattern.
- Let one tinted number do the work of a colored card.
- Add a new token (with a clear name and role) when you need a new color.
- Match the existing section divider rhythm.

**Don't**
- Use raw Tailwind palettes (`neutral-*`, `red-*`, `slate-*`, `amber-*`).
- Apply gradient washes inside cards — the page background already provides depth.
- Use Fraunces for body, data, or buttons.
- Stack three signals (border + bg + text) when one suffices.
- Introduce shadows beyond what the `surface` utility provides.
- Reach for emoji or icon decoration when a typographic dash, hairline, or eyebrow would do.

## 10. Where things live

- **Tokens & base styles** — `frontend/src/index.css`
- **Fonts** — loaded in `frontend/index.html`
- **App shell** — `frontend/src/App.tsx`
- **Header / nav** — `frontend/src/components/Header.tsx`
- **Bottom tab bar** — `frontend/src/components/TabBar.tsx`
- **Page heroes** — `frontend/src/components/PageHero.tsx` (Journal, Rewards, Settings and its pages); Home and Metrics write theirs inline
- **Form primitives (shadcn)** — `frontend/src/components/ui/*`

When in doubt, read those files first. The system is small enough to fit in your head; keep it that way.
