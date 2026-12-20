# PixelReplay — 16×16 Pixel Art Studio with Time-Lapse Replay

> **Script Wars 2026 · TASK_02 (`PIXEL_REPLAY.JS`) · 100% Pure Vanilla HTML, CSS & JavaScript**

A pure DOM-grid 16×16 pixel art editor featuring click-and-drag painting via **event delegation**, a proper **branching Undo/Redo history stack**, an animated **Time-Lapse Replay** with live speed switching (`1×`, `2×`, `4×`), **Paint Bucket flood fill**, **512×512 PNG export**, and automatic `localStorage` persistence.

- **Repository:** https://github.com/samalpha4/sw2_sameer
- **Live Demo:** https://samalpha4.github.io/sw2_sameer/

---

## Screenshots & Demo

| Studio Workspace (Demo Rocket) | Time-Lapse Replay Active (`1×`) |
| --- | --- |
| ![Studio Workspace](screenshots/studio.jpg) | ![Time-Lapse Replay](screenshots/replay.jpg) |

| Clear Board Mid-Replay | Continuous Drag Stroke (Grid Lines OFF) |
| --- | --- |
| ![Clear Board Mid-Replay](screenshots/clear-mid-replay.jpg) | ![Continuous Drag Stroke](screenshots/drag-stroke.jpg) |

---

## Features & User Stories Checklist

- [x] **16×16 Pure DOM CSS Grid:** `grid-template-columns: repeat(16, 1fr)` with 256 `data-index`/`data-row`/`data-col` cells and checkerboard empty-cell shading.
- [x] **Event Delegation (Zero Per-Cell Listeners):** One `pointerdown` listener on `#pixelGrid` plus `window`-level `pointermove`/`pointerup`/`pointercancel` listeners using `document.elementFromPoint()`—stops strokes cleanly even if released outside the grid or on touch devices.
- [x] **Tools & Color Controls:** Brush (`B`), Eraser (`E`), curated 16-color palette, custom `<input type="color">` picker, active hex readout, and toggleable Grid Lines.
- [x] **Branching Undo / Redo Stack:** Groups continuous drag strokes (and flood fills) cleanly with `Ctrl+Z` / `Ctrl+Y` (plus `Ctrl+Shift+Z`) shortcuts. Clears `redoStack` automatically whenever a new edit is made after undoing.
- [x] **Time-Lapse Replay Mode:** Animates the artwork chronologically from a blank board at `1×` (68ms/step), `2×` (34ms/step), or `4×` (16ms/step) while locking all canvas edits, tools, and history controls during playback.
- [x] **Clear Board & Auto-Persistence:** Saves `cells`, `undoStack`, `redoStack`, active color/tool, and grid preference to `localStorage` after every mutation.
- [x] **(Bonus) Paint Bucket / Flood Fill (`G`):** Iterative 4-directional BFS fill committed as a single undoable stroke.
- [x] **(Bonus) Export PNG (`512×512`):** Renders the current DOM grid onto an offscreen canvas on demand to download a crisp upscaled transparent PNG.
- [x] **Load Demo Sprite:** One-click 16×16 pixel rocket (10 strokes, 81 pixels, 95 replay steps) for instant replay testing.

---

## Tech Stack (Pure Vanilla)

| File | Responsibility |
| --- | --- |
| [`index.html`](index.html) | Semantic HTML5 toolbar, palette, 16×16 grid container, replay studio, and stack telemetry |
| [`styles.css`](styles.css) | CSS3 Grid, custom properties, `user-select: none`, checkerboard empty pixels, replay animations, responsive layout |
| [`history.js`](history.js) | Pure ES6+ state engine (`PixelHistory`, BFS `floodFill`, `buildReplayFrames`, `buildDemoStrokes`) |
| [`app.js`](app.js) | Event-delegated pointer controller, DOM sync, chained-`setTimeout` replay loop, PNG exporter, `localStorage` sync |

---

## Data Structure Overview

- **Board State (`cells`):** Flat 256-length array where each entry is either `null` (blank/erased) or a normalized lowercase hex string (e.g., `'#22d3ee'`).
- **Stroke Action (`undoStack` / `redoStack`):**
  ```js
  {
    id: 3,
    tool: 'brush', // 'brush' | 'eraser' | 'fill'
    changes: [
      { index: 10, prevColor: '#ef4444', nextColor: '#22d3ee' },
      { index: 11, prevColor: null,      nextColor: '#22d3ee' }
    ]
  }
  ```

---

## README Questions

### Question 01
> *When I drag across 5 cells in one go, what exact data are you pushing to `undoStack`? And if my mouse moves over the same cell twice during that drag, how do you make sure you don't overwrite its original color?*

When you drag across 5 distinct cells, `handleWindowPointerUp` calls `history.commitStroke()` ([`history.js`](history.js), lines 110–132), which pushes **one single grouped stroke object** onto `undoStack` (and clears `redoStack = []` via `recordAction()`):

```js
{
  id: 1,              // monotonically increasing stroke ID
  tool: 'brush',      // 'brush' | 'eraser' | 'fill'
  changes: [
    { index: 10, prevColor: '#ef4444', nextColor: '#22d3ee' },
    { index: 11, prevColor: null,      nextColor: '#22d3ee' },
    { index: 12, prevColor: null,      nextColor: '#22d3ee' },
    { index: 13, prevColor: null,      nextColor: '#22d3ee' },
    { index: 14, prevColor: null,      nextColor: '#22d3ee' }
  ]
}
```

**Preventing duplicate-cell `prevColor` overwrites:** During an active drag, `PixelHistory` maintains an `activeStrokeMap` (`Map<cellIndex, { index, prevColor, nextColor }>`). Inside `applyCellInStroke()` ([`history.js`](history.js), lines 82–103):

```js
// Duplicate-cell guard: never overwrite original prevColor within one stroke
if (this.activeStrokeMap.has(index)) {
  return false;
}

const prevColor = this.cells[index];
if (prevColor === nextColor) {
  return false;
}

this.activeStrokeMap.set(index, { index, prevColor, nextColor });
this.cells[index] = nextColor;
return true;
```

The **first** time your pointer enters a cell during a drag, its pre-stroke color (`prevColor`) is locked into `activeStrokeMap`. If your pointer passes back over that same cell during the same stroke, `activeStrokeMap.has(index)` returns `true` and exits immediately—so the cell is neither duplicated in `changes` nor stripped of its original `prevColor`.

---

### Question 02
> *For the replay feature, are you reading from `undoStack` or a separate log? Show me what happens in your code if I change the speed or hit Clear Board while a replay is running.*

Replay reads **directly from `undoStack`** via `history.buildReplayFrames()` ([`history.js`](history.js), lines 237–252), which flattens every active stroke in chronological order into cell-level `{ index, nextColor, tool, actionId }` frames. Using `undoStack` as the single source of truth guarantees that **undone strokes are never resurrected** during replay—what replays is always the exact active artwork on screen.

1. **Changing speed (`1×` / `2×` / `4×`) mid-replay:**
   Replay uses **chained `setTimeout`** (`scheduleNextReplayStep` in [`app.js`](app.js), lines 465–470) rather than a fixed `setInterval`. Clicking a speed button calls `setReplaySpeed(speed)` ([`app.js`](app.js), lines 604–615), which updates `state.replaySpeed`, updates the status badge, and immediately calls `scheduleNextReplayStep()` to cancel the old timer and reschedule the very next step at the new delay (`68ms`, `34ms`, or `16ms`)—seamlessly continuing from `state.replayCursor`:
   ```js
   if (state.isReplaying) {
     el.statusPillText.textContent = `Replaying (${speed}×)`;
     setStatus('replay', `Speed switched live to <strong>${speed}×</strong> — continuing from step ${state.replayCursor}.`);
     scheduleNextReplayStep(); // clearTimeout() + re-queue at new REPLAY_DELAYS_MS[speed]
   }
   ```

2. **Hitting `Clear Board` mid-replay:**
   `Clear Board` stays enabled during replay and runs `clearBoard()` ([`app.js`](app.js), lines 515–540), which immediately cancels the active timeout, resets all replay/drawing flags, wipes `cells`, `undoStack`, and `redoStack`, unlocks the toolbar, re-renders a blank DOM grid, and persists the empty state to `localStorage`:
   ```js
   if (wasReplaying) {
     clearTimeout(state.replayTimerId);
     state.replayTimerId = null;
     state.isReplaying = false;
     state.replayFrames = [];
     state.replayCursor = 0;
   }
   state.isDrawing = false;
   state.activePointerId = null;
   history.clearAll();
   renderFullGrid();
   setReplayControlsLocked(false);
   saveToStorage();
   updateHistoryUI();
   ```

---

## Running Locally & Deployment

No build step required:

```bash
python -m http.server 8766 --directory sw2_sameer
# Open http://127.0.0.1:8766
```

Deploy straight from `main` / `/ (root)` on **GitHub Pages**, **Vercel**, **Netlify**, or **Cloudflare Pages**.

---

*Built for Script Wars 2026.*
