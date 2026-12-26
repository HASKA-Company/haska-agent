# HASKA SIGNAL — Motion Identity & Accessibility Specification

## 1. Visual Concept: HASKA SIGNAL

**HASKA SIGNAL** is the original geometric brand and startup motion identity for **HASKA Agent**. Rather than loading heavy video assets or third-party animation frameworks, HASKA SIGNAL is authored purely with lightweight vector SVG geometry and GPU-composited CSS (`transform`, `opacity`, `stroke-dashoffset`), adding only ~4 kB gzipped CSS to the entire Studio bundle.

### Startup Choreography Sequence

1. **Architectural Canvas**: Refined dark obsidian (`#070B10`) or alabaster light (`#F4F7FB`) backdrop with radial depth.
2. **Coordinate Grid**: Precision 48px geometric grid emerges smoothly through a radial vignette mask.
3. **Constellation Nodes**: Outer ambient nodes and vertex markers materialize along exact architectural coordinates.
4. **Conduit Synthesis**: Precision filaments connect the nodes inward, tracing the chamfered octagonal frame and the architectural **H** signal emblem.
5. **Signal Lock**: A restrained outer ring pulse locks the final symbol into crisp focus.
6. **Wordmark Reveal**: **HASKA AGENT** enters with disciplined typographic tracking settle.
7. **Tagline Reveal**:
   - **`Your Models. Your Tools. Your Control.`**
   - Paired with **`نماذجك. أدواتك. تحكمك الكامل.`** when Arabic interface mode is active.
8. **Workspace Reveal**: Once real engine initialization reaches `Ready`, a smooth scale/opacity exit reveals the live workspace.

---

## 2. Real Initialization Stages (Zero Fake Percentages)

HASKA SIGNAL never displays fake loading progress bars. The status pill at the bottom of the startup view tracks actual startup phases:

1. `Connecting to local engine...` (`GET /api/health`)
2. `Loading providers & credential vault...` (`GET /api/config` & `/api/providers`)
3. `Restoring workspace sessions...` (`GET /api/sessions`)
4. `Workspace ready`

---

## 3. First-Run, Returning Launch & Replay

- **First Launch**: Plays the complete HASKA SIGNAL choreography (~2.5s) and transitions directly into the concise welcome & 3-step API provider setup view.
- **Subsequent Launches**: Uses a brisk, refined ~0.9s signal lock transition so returning users reach their workspace immediately without repetitive waits.
- **Always Skippable**: Click **Skip (`Esc`)** or press `Esc`, `Enter`, or `Space` at any instant to jump straight into the workspace.
- **Replay Anytime**: Open **Settings & About → Startup Motion (HASKA SIGNAL) → Replay Intro**.

---

## 4. Accessibility & Reduced Motion

- **OS Preference Respected Automatically**: `window.matchMedia('(prefers-reduced-motion: reduce)')` and `@media (prefers-reduced-motion: reduce)` disable path drawing, scale shifts, and ambient pulses automatically, presenting a calm static fade instead.
- **User Override**: Users can explicitly choose **`Auto (OS)`**, **`Full`**, **`Reduced`**, or **`Off`** in **Settings & About** (persisted in `$HASKA_HOME/config.json`).
- **Bilingual RTL/LTR & Theme Parity**: Works identically in English (LTR) and Arabic (RTL) across both Light and Dark themes.
- **Keyboard & Focus Accessibility**: Full focus-visible outlines, ARIA live regions (`role="status"`), and Escape-key dismissal.
