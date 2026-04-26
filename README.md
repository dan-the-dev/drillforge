# DrillForge

**DrillForge** is a frame-based drill editor for football-style training: you describe a drill in **YAML**, edit it on a **2D pitch** with keyframes and motion, then **preview** it as animation or a static coaching diagram and **export** shareable media.

It is built for **coaches** who think in progressions and **developers** who want a clear, typed data model—not a generic whiteboard.

---

## Overview

- **Structured drills**: Each drill is `meta`, `field`, `teams`, `players`, `keyframes`, and optional `interpolations`.
- **Keyframes** are snapshots in time (`t`): player positions, balls, and field elements (cones, goals, etc.) on a normalized **0–100** pitch grid.
- **Interpolations** turn the gap between two keyframes into many **in-between frames** (linear interpolation of positions).
- **Animation mode** plays those frames at a speed derived from `meta.fps` and the editor speed control; **Draw mode** shows the first keyframe plus **movement paths** between consecutive keyframes.
- **Export** renders the same SVG-based field (including the **DrillForge logo** in the top-right) to **WebM** (animation) or **PNG** (draw), via an off-screen render path so exports match what you see.

---

## Features

| Area | What you get today |
|------|---------------------|
| **YAML ↔ drill** | Parse / serialize round-trip; sidebar editor with CodeMirror + lint hints |
| **Keyframes** | Add keyframes, pick the active one, delete from index onward |
| **Timeline** | Zoomable keyframe strip; create interpolation between adjacent keyframes with configurable `steps` |
| **Interpolation** | Generates discrete frames between keyframes; playback uses the expanded frame list |
| **Animation mode** | Play / stop, speed multiplier, scrub by keyframe when not playing |
| **Draw mode** | Static first keyframe + overlaid paths (team-colored player runs, dashed ball paths, arrows) |
| **Field** | Half / full pitch, orientation; SVG pitch with markings; top-down goals, cones, flat markers |
| **Drag & drop** | Players, balls, and elements on the current keyframe (when not playing); pointer capture, grab cursors, offset-based drag so the object stays under the cursor |
| **Snapping** | Grid snap (2 field units) + alignment to other draggable X/Y while dragging; light guide lines when snapping |
| **Goals** | Optional `rotation` (degrees); quick **90°** rotate in the object list for `goal` / `small_goal` |
| **Export** | **WebM** (MediaRecorder + canvas timing aligned to playback speed); **PNG** in draw mode; logo baked into the same SVG as the field |

---

## How it works

1. **Author** positions in YAML (or drag on the field, which updates YAML through the serializer).
2. **`buildFramesFromKeyframes`** walks keyframes in order and, for each segment separated by an interpolation between adjacent indices, emits `steps` intermediate frames (lerp positions / rotations / element positions where both ends exist).
3. **`toDrillRenderModel`** wraps the drill with that frame array for **`DrillRenderer`**.
4. **`DrillRenderer`** draws one frame of the model in SVG (players, balls, elements, optional movement paths, brand logo).
5. **Export** mounts the same renderer off-screen, rasterizes the SVG to pixels, then encodes **PNG** or records **WebM** with per-frame timing.

No server-side render of the drill: everything runs in the **Next.js** client bundle.

---

## Data model (YAML)

Coordinates are **0–100** on both axes (normalized pitch). Colors are hex strings, e.g. `"#2563eb"`.

### Minimal shape

Root keys required by the parser: **`meta`**, **`field`**, **`teams`**, **`players`**, **`keyframes`** (or legacy `frames`). **`interpolations`** is optional (defaults to empty).

### Example (matches the in-app sample)

```yaml
meta:
  name: Passaggio base
  duration: 30
  fps: 2
field:
  type: half          # half | full
  orientation: horizontal  # horizontal | vertical
teams:
  - id: home
    name: Casa
    primaryColor: "#2563eb"
    secondaryColor: "#1e3a8a"
  - id: away
    name: Ospiti
    primaryColor: "#dc2626"
    secondaryColor: "#7f1d1d"
players:
  - id: p1
    name: GK
    number: 1
    team: home
    role: goalkeeper   # optional; default player
  - id: p2
    name: CB
    number: 4
    team: home
keyframes:
  - t: 0
    players:
      p1: { x: 8, y: 50 }
      p2: { x: 35, y: 45 }
    balls:
      - id: b1
        x: 50
        y: 50
    elements:
      - id: e1
        type: cone       # cone | big_cone | small_goal | goal
        x: 40
        y: 60
        rotation: 0     # optional, degrees (goals)
        color: "#facc15"   # optional #RRGGBB
  - t: 1
    players:
      p1: { x: 8, y: 50 }
      p2: { x: 42, y: 50 }
    balls:
      - id: b1
        x: 55
        y: 49
    elements:
      - id: e1
        type: cone
        x: 40
        y: 60
interpolations:
  # from / to: keyframe index OR exact keyframe `t`
  - from: 0
    to: 1
    steps: 12
```

Teams may use legacy **`color`** instead of **`primaryColor`**; **`secondaryColor`** defaults from primary if omitted.

---

## Getting started

Requirements: **Node.js** (LTS recommended).

Install dependencies (repo ships `package-lock.json`; **npm** is the default—**pnpm** or **yarn** work if you prefer):

```bash
npm install
# or: pnpm install
```

Scripts (from `package.json`):

| Command | Purpose |
|---------|---------|
| `npm run dev` | Dev server ([http://localhost:3000](http://localhost:3000)) |
| `npm run build` | Production build |
| `npm run start` | Run production server after `build` |
| `npm run lint` | ESLint |

```bash
npm run dev
```

Open the app in a browser. Use **Crea nuovo** / edit YAML and **Mostra** to load a drill into the editor.

---

## Usage (UI)

1. **Teams & players** — Add players per team from the header; roster and colors are edited in the left column.
2. **Keyframes** — Use **+ Keyframe** to clone from the current keyframe with a new `t`. Select a keyframe on the **timeline** strip.
3. **Move things** — In **Animation** mode with playback **stopped**, drag players, balls, and elements on the pitch (current keyframe). Snapping helps align to grid and peers.
4. **Interpolations** — Between two adjacent keyframes, use **+** on the timeline segment, set **steps**, confirm—this controls how many generated frames bridge that pair.
5. **Animation vs Draw** — Toggle **Animation** / **Draw** in the header. Draw mode shows the first keyframe and movement arrows between keyframes; animation mode plays generated frames.
6. **Playback** — **Play** / **Stop** and **Velocità** (speed) affect preview timing; export video timing follows the same effective frame duration.
7. **Goals** — For `goal` / `small_goal` rows in “Oggetti sul campo”, use **↻ 90°** to bump rotation on the current keyframe.
8. **Export** — **Export** produces **`.webm`** in animation mode and **`.png`** in draw mode (with the field logo). A short on-screen confirmation appears after download.

YAML changes sync through the parser/serializer; invalid YAML shows errors until fixed.

---

## Project structure (high level)

| Path | Role |
|------|------|
| `app/page.tsx` | Main shell: header controls, mode, export, timeline, YAML drawer wiring |
| `components/` | `DrillRenderer` (SVG pitch + interaction + logo), `DrillEditor`, `KeyframeTimeline`, YAML/CodeMirror UI |
| `lib/drillTypes.ts` | Type definitions for drill, keyframes, elements |
| `lib/drillParser.ts` / `lib/drillSerializer.ts` | YAML ↔ `Drill` |
| `lib/drillEditorModel.ts` | Pure edits: add/remove players, balls, elements, keyframes, moves, goal rotate |
| `lib/buildFramesFromKeyframes.ts` | Interpolation → `DrillRenderModel.frames` |
| `lib/buildDrawModeMovementPaths.ts` | Segments for draw-mode overlays |
| `lib/drillExport.tsx` | Off-screen render, PNG / WebM export |
| `lib/brandLogo.ts` | Cached inline logo for SVG + exports |
| `lib/svgViewBoxPoint.ts` | Pointer → SVG viewBox coordinates for drag |

---

## Roadmap (ideas)

- Richer **interpolation** (curves, easing, facing direction).
- **Templates** and presets for social formats.
- **Multi-sport** fields and markers beyond football-style.
- **Headless API** or package reuse of the frame builder + renderer outside this UI.

---

## License

Private project (`"private": true` in `package.json`). Adjust if you open-source.
