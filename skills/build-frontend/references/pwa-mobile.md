# Phone apps: PWA, Facilio Builds and the `theme` setting

For a Vibe app people use **on their phones** — field technicians, site staff, anyone raising or checking things on the move — and for any app listed in the **Facilio Builds** mobile app (`facilio vibe app create --pwa` or `app update --pwa`, CLI 0.17.0+; see `build-basics` → `references/cli.md` → *Category and the Facilio Builds mobile app*).

`--pwa` only **lists** the app in Facilio Builds. The front-end still has to work as a phone app. That is this file: how Facilio Builds runs the app, the **`theme` setting in `localStorage`**, Back, the PWA basics, layout, and how to test it.

## Contents

1. How Facilio Builds runs an app
2. Theme — `localStorage` key `theme`
3. Back
4. PWA basics
5. Phone layout
6. Suggested theme — colours, fonts, type and wording
7. Scope — build the screens that were asked for
8. Testing
9. Common errors

## 1. How Facilio Builds runs an app

Facilio Builds is Facilio's native iOS (`WKWebView`) and Android (`WebView`) launcher. For each app it:

- **Lists it** when the app has been **published at least once** and the user can open it (Share in the Studio). A preview-only app doesn't show yet.
- **Signs the user in** by setting the same session cookie a browser sign-in would, then loads the app's **production** URL. The app runs as an ordinary signed-in session: `getCurrentUser()` returns the user, `executeFunction` runs as them. No token reaches the page's JS, and no extra code is needed.
- **Opens it full screen** — no bar above it, the page fills everything between the system bars. The only shell control is a small see-through **edge tab** on the right edge (26 × 60, around the middle of the screen; the user can drag it anywhere). Tapping it offers Back to Facilio Builds and Reload. It covers only a sliver of the edge, so **apps need no layout change for it** — but don't put a control that matters flush against the right edge mid-screen.
- **Passes its Appearance setting** (System / Light / Dark) before the page's scripts run — see §2.
- **Routes Back through the app** before it leaves it — see §3.

Because it loads the production URL, **test phone behaviour on preview in a phone browser** (or the shell, once published), and remember the user sees changes in Facilio Builds only after Publish.

## 2. Theme — `localStorage` key `theme`

Three sources can say light or dark. Apply them in this order; the first one that has a value wins:

| # | Source | Values | What the app does |
|---|--------|--------|-------------------|
| 1 | **`localStorage` key `theme`** | `"dark"`, `"light"`, `"system"` | `dark` / `light` → set `<html data-theme="dark|light">`. `system` → **remove** `data-theme`, so the device setting decides. |
| 2 | **Facilio Builds shell** — sets `<html data-theme="light|dark">` before page scripts run, plus `window.FacilioShell.themeMode` (`system` / `light` / `dark`) and `window.FacilioShell.theme` (resolved `light` / `dark`); in System mode it updates `data-theme` live as the OS changes | — | Nothing to do: when key 1 is **not set**, leave the attribute alone, and the shell's choice stands. |
| 3 | **Device setting** — `prefers-color-scheme` (the WebView follows the shell's Appearance too) | — | CSS media query, below. |

Rules:

- **Read the key before the first render** (in `main.ts`, before `createRoot(...).render`), so the page never paints in the wrong theme.
- **Missing, unknown or unreadable value → change nothing.** Never clear a `data-theme` you didn't set from key 1 — that would throw away the shell's choice. Accept case and spaces (`" Dark "` → `dark`).
- **`localStorage` can throw** (blocked storage, private mode, some WebViews). Wrap every read in `try/catch` and fall through to the shell / device.
- **Follow changes:** listen for the `storage` event on the key `theme` (another tab or the host changed it) and re-apply. The event doesn't fire in the tab that wrote the value — if the app has its own appearance switch, apply the new value directly after writing it.
- **Only the app's own appearance switch writes the key**, and it writes the same key and values (`theme` = `dark` / `light` / `system`). Don't write it on load or to "remember" the device setting.
- **Never force dark styling an app wasn't designed for** (no automatic colour inversion). Both themes are designed with tokens.

```ts
// src/lib/theme.ts
export type ThemePreference = 'dark' | 'light' | 'system';
export const THEME_KEY = 'theme';

/** The stored preference, or null when missing, unknown or storage is blocked. */
export function readStoredTheme(): ThemePreference | null {
  try {
    const v = window.localStorage.getItem(THEME_KEY)?.trim().toLowerCase();
    if (v === 'dark' || v === 'light' || v === 'system') return v;
  } catch {
    // blocked storage — fall through to the shell's data-theme / the device setting
  }
  return null;
}

export function applyTheme(pref: ThemePreference, root: HTMLElement = document.documentElement) {
  if (pref === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', pref);
}

/** Apply the stored theme now, and again when another tab changes it. Returns a cleanup. */
export function initTheme(): () => void {
  const stored = readStoredTheme();
  if (stored) applyTheme(stored);              // nothing stored → keep the shell's data-theme
  const onStorage = (e: StorageEvent) => {
    if (e.key !== null && e.key !== THEME_KEY) return;
    const next = readStoredTheme();
    if (next) applyTheme(next);
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
```

```ts
// src/main.tsx
import { initTheme } from './lib/theme';
initTheme();                                   // before the first render
createRoot(document.getElementById('root')!).render(<App />);
```

```css
/* Tokens on :root (light). Dark when data-theme says so, or when the device is dark and nothing forces light. */
:root { --canvas: #ffffff; --text: #283648; color-scheme: light; }
:root[data-theme="dark"] { --canvas: #192432; --text: #edf5ff; color-scheme: dark; }
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) { --canvas: #192432; --text: #edf5ff; color-scheme: dark; }
}
body { background: var(--canvas); color: var(--text); }
```

Keep the two dark blocks identical (same variables, same values). Every colour in components is a variable — never a hard-coded light value. DSM components theme with the same `data-theme` attribute (`references/dsm-integration.md`).

## 3. Back

In Facilio Builds, Back goes through the app before it leaves it:

1. **`window.FacilioShell.onBack`**, if the page set one. Return `true` when the app handled Back itself (closed a dialog, a drawer or a sheet). Anything else — no function, `false`, an error, a Promise — means "not handled".
2. **The app's history** — real URLs and router URLs (`pushState`, hash routes).
3. **Nothing left:** Android returns to the launcher; iOS does nothing (the edge tab is the way out).

Android system Back and the iOS edge swipe both trigger this. So:

- **Give every screen a URL** (a router, or hash routes on static hosting) so each one is a history entry. A screen that never changes the URL has no Back — give it a route, or handle it in `onBack`.
- **Only history created by a user action counts** (Chromium skips `pushState` entries made without one), so push on taps, not in effects.
- **After a submit, replace instead of push** — e.g. `location.replace('#/requests/<id>')` after creating a record — so Back from the new record goes to the list, not to the form the user just filled in.
- **An in-app Back button** should match: `history.back()` when the user got there from another screen of the app, else go to the list with `replace` (a screen opened directly by a link has nothing to go back to). Ignore a late `hashchange` for the URL the app opened on, or it counts as an in-app move.
- **Overlays use `onBack`:**

```js
window.FacilioShell = window.FacilioShell || {};
window.FacilioShell.onBack = () => {
  if (sheetOpen) { closeSheet(); return true; }   // handled — stay on this screen
  return false;                                   // let the shell go back
};
```

Set it once at start-up and read live state inside it; don't replace it on every render.

## 4. PWA basics

So the app installs to a home screen (and looks right as a standalone window):

```html
<!-- index.html -->
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="color-scheme" content="light dark" />
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />
<meta name="theme-color" content="#192432" media="(prefers-color-scheme: dark)" />
<link rel="manifest" href="./manifest.webmanifest" />
<link rel="icon" type="image/png" sizes="192x192" href="./icons/icon-192.png" />
<link rel="apple-touch-icon" href="./icons/apple-touch-icon.png" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-title" content="Service Request" />
```

`public/manifest.webmanifest`:

```json
{
  "name": "Service Request",
  "short_name": "Requests",
  "start_url": "./",
  "scope": "./",
  "display": "standalone",
  "orientation": "portrait",
  "background_color": "#ffffff",
  "theme_color": "#ffffff",
  "icons": [
    { "src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
    { "src": "icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
```

- **Relative paths** (`./`, `base: './'` in `vite.config.ts`) so the same build works on the preview and live hosts.
- **Icons:** 192 and 512 (`any`), a 512 **maskable** one with the artwork inside the central ~70% on a full-bleed background, and a 180 × 180 `apple-touch-icon` with no transparency. Make them from the same artwork as `facilio vibe app logo`. Keep the sources (SVG) in the project.
- **No service worker** unless the user asks for offline use. A cached shell keeps serving an old build after a deploy, and preview and live are different hosts. Offline submission needs a real design (queue, retry, conflicts) — `vibe.executeFunctionOffline` exists for backdated writes; don't improvise it.

## 5. Phone layout

- **Safe areas:** pad with `env(safe-area-inset-top|bottom|left|right)` — the page runs under the status bar and home indicator. Fixed footers sit above `env(safe-area-inset-bottom)`.
- **Full height:** `min-height: 100dvh` (with `100vh` as a fallback). Centre a full-screen loader or error in that height — not at the top of the screen.
- **Inputs at 16 px or more**, so iOS doesn't zoom in on focus. Use the right `inputmode` / `enterkeyhint` / `autocomplete`.
- **Touch targets at least 44 × 44**, even when the visible shape is smaller.
- **Primary action in reach:** a floating footer at the bottom ("New request", "Submit request") beats a button at the top. Leave bottom padding (about 112 px plus the safe area) so the last item clears it.
- `-webkit-tap-highlight-color: transparent`, `overscroll-behavior-y: none`, pressed states with `:active` (hover styles behind `@media (hover: hover)`), respect `prefers-reduced-motion` and `prefers-reduced-transparency`.
- **Bundle fonts and images** (`@fontsource/roboto`, local SVG) — other hosts may be blocked, and a phone on a weak network shouldn't wait on them.

## 6. Suggested theme — the Facilio Builds look

**A suggestion, not a rule.** When the user hasn't asked for a particular look, use this theme so a phone app feels like part of the Facilio Builds app it opens from. The user's own brand or design wins whenever they give one. Everything the theme needs is in this section. The colour names are Facilio Flux Design System (FDS) aliases — the same ones Facilio Builds itself uses — so they also match DSM components (`references/dsm-integration.md`).

### Colours — light and dark

| Token (FDS alias or role) | Use | Light | Dark |
|---|---|---|---|
| `backgroundCanvas` | Page background | `#ffffff` | `#192432` |
| `backgroundContainer` | Inputs, sheets, footer | `#ffffff` | `#192432` |
| `backgroundMidgroundSubtle` | Hover / pressed, notices | `#fafafa` | `#283648` |
| `backgroundMidgroundMedium` | Pressed buttons, wells | `#f5f5f5` | `#384a62` |
| `backgroundFrostHigh` | Frosted floating footer | `#fafafacc` | `#283648b2` |
| `backgroundPrimaryDefault` | Primary button | `#5e3ed3` | `#5e3ed3` |
| `backgroundPrimaryHovered` / `…Pressed` | Primary hover / pressed | `#7d63dc` / `#3c229d` | same |
| `backgroundSemanticRedMedium` | Danger button, error dot | `#b61919` | `#b61919` |
| `backgroundSemanticOrangeMedium` | Warning dot | `#ff6700` | `#d85903` |
| `backgroundNeutralInverseBaseLight` | Toast background | `#283648` | `#dbdbdb` |
| `widgetAccentVioletSubtle` | Selected / "Open" tint | `#f3f0ff` | `#251952` |
| `textMain` | Main text | `#283648` | `#edf5ff` |
| `textDescription` | Secondary text | `#384a62` | `#d8e3f1` |
| `textCaption` | Captions, placeholders | `#607796` | `#9cafca` |
| `textInverseDefault` | Text on primary | `#edf5ff` | `#edf5ff` |
| `textInverseMain` | Toast text | `#edf5ff` | `#283648` |
| `textPrimaryDefault` | Links, accent text | `#5e3ed3` | `#9e89ed` |
| `iconNeutralMain` / `…Medium` / `…Light` | Icons | `#283648` / `#384a62` / `#7b91b0` | `#edf5ff` / `#d8e3f1` / `#9cafca` |
| `borderNeutralBaseSubtler` | Line between list rows | `#eae9e9` | `#384a62` |
| `borderPrimaryFocused` | Focus ring, focused input | `#5e3ed3` | `#9e89ed` |
| `surface-card` (role) | Cards, list containers | `#ffffff` | `#283648` |
| `line-card` (role) | Card and container border | `#dbdbdb` | `#384a62` |
| `line-control` (role) | Input and secondary-button border | `#a8aaaa` | `#607796` |
| `seg-track` / `seg-on` (role) | Segmented control track / selected | `#f5f5f5` / `#ffffff` | `#192432` / `#384a62` |
| `surface-well` (role) | Search field, count chips | `#f5f5f5` | `#283648` |

Ready to paste — put the light values on `:root` and the same names with dark values in both dark blocks from §2:

```css
:root {
  --font: Roboto, "SF Pro Display", -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, sans-serif;
  --backgroundCanvas: #ffffff; --backgroundContainer: #ffffff;
  --backgroundMidgroundSubtle: #fafafa; --backgroundMidgroundMedium: #f5f5f5; --backgroundFrostHigh: #fafafacc;
  --backgroundPrimaryDefault: #5e3ed3; --backgroundPrimaryHovered: #7d63dc; --backgroundPrimaryPressed: #3c229d;
  --backgroundSemanticRedMedium: #b61919; --backgroundSemanticOrangeMedium: #ff6700;
  --backgroundNeutralInverseBaseLight: #283648; --widgetAccentVioletSubtle: #f3f0ff;
  --textMain: #283648; --textDescription: #384a62; --textCaption: #607796;
  --textInverseDefault: #edf5ff; --textInverseMain: #edf5ff; --textPrimaryDefault: #5e3ed3;
  --iconNeutralMain: #283648; --iconNeutralMedium: #384a62; --iconNeutralLight: #7b91b0;
  --borderNeutralBaseSubtler: #eae9e9; --borderPrimaryFocused: #5e3ed3;
  --surface-card: #ffffff; --line-card: #dbdbdb; --line-control: #a8aaaa;
  --seg-track: #f5f5f5; --seg-on: #ffffff; --surface-well: #f5f5f5;
  color-scheme: light;
}
:root[data-theme="dark"] {
  --backgroundCanvas: #192432; --backgroundContainer: #192432;
  --backgroundMidgroundSubtle: #283648; --backgroundMidgroundMedium: #384a62; --backgroundFrostHigh: #283648b2;
  --backgroundSemanticOrangeMedium: #d85903; --backgroundNeutralInverseBaseLight: #dbdbdb; --widgetAccentVioletSubtle: #251952;
  --textMain: #edf5ff; --textDescription: #d8e3f1; --textCaption: #9cafca; --textInverseMain: #283648; --textPrimaryDefault: #9e89ed;
  --iconNeutralMain: #edf5ff; --iconNeutralMedium: #d8e3f1; --iconNeutralLight: #9cafca;
  --borderNeutralBaseSubtler: #384a62; --borderPrimaryFocused: #9e89ed;
  --surface-card: #283648; --line-card: #384a62; --line-control: #607796;
  --seg-track: #192432; --seg-on: #384a62; --surface-well: #283648;
  color-scheme: dark;
}
/* Repeat the dark block inside @media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { … } } — see §2. */
body { background: var(--backgroundCanvas); color: var(--textMain); font-family: var(--font); font-size: 14px; line-height: 1.5; }
```

The primary and red **backgrounds** stay the same in both themes; primary **text**, accent icons and the focus ring switch to the lighter `#9e89ed` in dark. Never hard-code a light value in a component — always a variable.

App-specific colours this theme doesn't cover (status or urgency pills, charts) are the app's own. Use a tinted background with darker text in light and a dark tint with lighter text in dark, and check contrast in both.

### Fonts

| Family | Weights | Use |
|---|---|---|
| **Roboto** | 400 (regular), 500 (medium) only | The whole interface |
| Playfair Display (optional) | 400, 500, 600 italic, 700 italic | Only a welcome or hero line, if the app has one — Facilio Builds uses it in three places, never for body text |

Fallbacks: Roboto → SF Pro Display → system sans; Playfair Display → Georgia → Times New Roman → serif. **Bundle the fonts** instead of loading Google Fonts (other hosts may be blocked):

```bash
npm install @fontsource/roboto
```

```ts
// src/main.tsx
import '@fontsource/roboto/latin-400.css';
import '@fontsource/roboto/latin-500.css';
```

### Type scale

| Role | Size / line height | Weight | Colour |
|---|---|---|---|
| Screen title | 20 / 1.3 | 500 | `textMain` |
| Section heading | 14 / 1.5 | 500 | `textMain` |
| Body | 14 / 1.5 | 400 | `textMain` |
| List item name | 15 / 1.4 | 500 | `textMain` |
| List item description | 13 / 1.4 | 400 | `textCaption` |
| Caption | 12 / 1.4 | 400 | `textCaption` |
| Button | 15 (small: 14) | 500 | per button |
| Input | 16 | 400 | `textMain`, placeholder `textCaption` |
| Toast | 14 / 1.4 | 400 | `textInverseMain` |

### Shapes, spacing and motion

- **Spacing:** 16 px side padding, 16 between blocks, 12 top, about 112 bottom when there's a floating footer.
- **Radii:** cards and list containers 12; tiles 10; buttons and segmented track 8; segment buttons 6; pills and search 40 (full).
- **List rows:** at least 58 high, 40 × 40 tile, 1 px `borderNeutralBaseSubtler` line between rows.
- **Buttons:** at least 44 high, padding 0 16, primary = violet with `textInverseDefault`, secondary = transparent with a 1 px `line-control` border.
- **Floating footer:** pill (radius 40), 16 from the sides and 20 above the bottom safe area, frosted `backgroundFrostHigh` with `backdrop-filter: blur(20px) saturate(1.5)` (solid `backgroundContainer` as the fallback), 1 px `line-card` border, no shadow.
- **Focus:** 2 px `borderPrimaryFocused`, 2 px away, keyboard focus only (`:focus-visible`).
- **Motion:** 140 ms for colour, background and opacity changes; pressed rows and cards drop to 60 % opacity; toast fades in and leaves after 2.2 s. Everything is instant under `prefers-reduced-motion`.

### Wording

Sentence case, short and friendly — "Loading requests…", "No results for “boiler”", "Check the spelling or try another word.", "Request submitted", "3 hr ago", "yesterday". Use curly quotes and apostrophes (’ “ ”), the ellipsis character (…) and the middle dot (·) between facts.

## 7. Scope — build the screens that were asked for

Don't add the launcher's own screens — a welcome line, an overview or dashboard card, a profile page — to an app that wasn't asked for them. A "create and list service requests" app opens straight on the list, with the create form one tap away. Ask before adding a screen the user didn't describe.

## 8. Testing

Add to the app's tests (`build-basics` → `references/testing.md`):

| Test | Proves |
|------|--------|
| `theme` = `dark` / `light` / `system` (any case) → `data-theme` set / set / removed | §2 |
| Missing, unknown or blocked storage → no preference; a `data-theme` the shell set is kept | §2 — the shell's choice isn't thrown away |
| A stored value wins over a shell-set `data-theme` | §2 order |
| `storage` event for `theme` re-applies; other keys are ignored; the listener can be removed | §2 |
| Each screen opens by its URL; Back after an in-app move calls `history.back()`; Back on a deep-linked screen replaces the URL (no `history.back()`); after a submit the URL is replaced | §3 |
| The loader is the full-height centred block, not list placeholders | §5 |

Stub storage errors with `vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw … })`. jsdom has no `scrollTo` — stub it in the test setup, guarded by `typeof window !== 'undefined'` so `node`-environment function tests still load.

jsdom can't prove device behaviour. Report these as **not verified** unless you checked them on a phone or in Facilio Builds: safe areas, keyboard and zoom, Android Back / iOS edge swipe, the edge tab not covering controls, install to home screen. A desktop browser resized narrow is not a WebView check (`references/testing-review-output.md`).

## 9. Common errors

| Symptom | Cause | Fix |
|---------|-------|-----|
| App isn't in Facilio Builds | Not listed, never published, or the user can't open it | `facilio vibe app get` → `Mobile app:`; `app update --pwa`; Publish; check Share |
| Flash of the wrong theme on load | Theme applied in a component effect | Call `initTheme()` in `main.ts` before render |
| App ignores the Facilio Builds Appearance setting | The app removes `data-theme` when `theme` isn't stored, or styles only from the media query | Change nothing when the key is missing; style `[data-theme="dark"]` as well as the media query |
| `theme` = `light` still shows dark on a dark phone | Dark block is `@media (prefers-color-scheme: dark) { :root { … } }` | Use `:root:not([data-theme="light"])` inside the media query |
| App crashes on start in some WebViews | Unguarded `localStorage` read | `try/catch` around every storage access |
| Back leaves the app instead of going to the previous screen | Screens without URLs, or `pushState` not from a user action | Route every screen; push on taps; handle overlays in `FacilioShell.onBack` |
| Back from a new record returns to the filled-in form | Navigated with push after the submit | `location.replace(...)` after the submit |
| Page zooms when an input is tapped (iOS) | Input text below 16 px | 16 px inputs |
| Footer hidden behind the home indicator | No bottom safe-area inset | `bottom: calc(20px + env(safe-area-inset-bottom))` |
| Old build keeps showing after a deploy | A service worker cached the shell | Don't add one unless offline is a requirement; if one exists, version and update it |
