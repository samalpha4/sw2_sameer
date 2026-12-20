/**
 * PixelReplay — UI & Event-Delegated DOM Controller
 * Pure Vanilla ES6+ JavaScript. Zero external libraries.
 */
(function () {
  'use strict';

  const {
    GRID_SIZE,
    CELL_COUNT,
    STORAGE_KEY,
    REPLAY_DELAYS_MS,
    PALETTE,
    isValidIndex,
    PixelHistory,
    buildDemoStrokes,
  } = window.PixelCore;

  // DOM References
  const el = {
    html: document.documentElement,
    statusPill: document.getElementById('statusPill'),
    statusPillText: document.getElementById('statusPillText'),
    loadDemoBtn: document.getElementById('loadDemoBtn'),

    toolBrushBtn: document.getElementById('toolBrushBtn'),
    toolEraserBtn: document.getElementById('toolEraserBtn'),
    toolFillBtn: document.getElementById('toolFillBtn'),
    paletteGrid: document.getElementById('paletteGrid'),
    customColorInput: document.getElementById('customColorInput'),
    activeHexReadout: document.getElementById('activeHexReadout'),

    undoBtn: document.getElementById('undoBtn'),
    redoBtn: document.getElementById('redoBtn'),
    toggleGridBtn: document.getElementById('toggleGridBtn'),
    exportPngBtn: document.getElementById('exportPngBtn'),
    clearBoardBtn: document.getElementById('clearBoardBtn'),

    pixelGrid: document.getElementById('pixelGrid'),
    coordReadout: document.getElementById('coordReadout'),
    toolReadout: document.getElementById('toolReadout'),
    replayBanner: document.getElementById('replayBanner'),
    replayBannerText: document.getElementById('replayBannerText'),
    statusMessage: document.getElementById('statusMessage'),

    speedBtns: Array.from(document.querySelectorAll('.speed-btn')),
    replayBtn: document.getElementById('replayBtn'),
    stopReplayBtn: document.getElementById('stopReplayBtn'),
    replayStepText: document.getElementById('replayStepText'),
    replayProgressFill: document.getElementById('replayProgressFill'),

    statUndo: document.getElementById('statUndo'),
    statRedo: document.getElementById('statRedo'),
    statFrames: document.getElementById('statFrames'),
    statPainted: document.getElementById('statPainted'),
    strokeLog: document.getElementById('strokeLog'),
  };

  // Application state
  const saved = loadFromStorage();
  const history = new PixelHistory(saved ? saved.history : null);
  const state = {
    tool: saved && ['brush', 'eraser', 'fill'].includes(saved.tool) ? saved.tool : 'brush',
    color: saved && typeof saved.color === 'string' ? saved.color : '#22d3ee',
    showGridLines: saved && typeof saved.showGridLines === 'boolean' ? saved.showGridLines : true,
    replaySpeed: saved && [1, 2, 4].includes(saved.replaySpeed) ? saved.replaySpeed : 2,
    isDrawing: false,
    activePointerId: null,
    isReplaying: false,
    replayTimerId: null,
    replayFrames: [],
    replayCursor: 0,
  };

  // Cached references to the 256 DOM cell elements (NO per-cell event listeners!)
  const cellElements = [];
  const swatchButtons = new Map();

  function loadFromStorage() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_err) {
      return null;
    }
  }

  function saveToStorage() {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          history: history.serialize(),
          tool: state.tool,
          color: state.color,
          showGridLines: state.showGridLines,
          replaySpeed: state.replaySpeed,
        })
      );
    } catch (_err) {
      // Ignore storage quota / privacy mode errors cleanly
    }
  }

  function setStatus(tone, htmlContent) {
    el.statusMessage.setAttribute('data-tone', tone);
    el.statusMessage.innerHTML = htmlContent;
  }

  function renderCellElement(index, color, animatePop = false) {
    const cell = cellElements[index];
    if (!cell) return;
    if (color) {
      cell.style.backgroundColor = color;
      cell.classList.add('is-painted');
    } else {
      cell.style.backgroundColor = '';
      cell.classList.remove('is-painted');
    }
    if (animatePop) {
      cell.classList.remove('is-replay-pop');
      void cell.offsetWidth;
      cell.classList.add('is-replay-pop');
    }
  }

  function renderFullGrid() {
    for (let i = 0; i < CELL_COUNT; i++) {
      renderCellElement(i, history.cells[i], false);
    }
  }

  function buildGridDOM() {
    const frag = document.createDocumentFragment();
    for (let row = 0; row < GRID_SIZE; row++) {
      for (let col = 0; col < GRID_SIZE; col++) {
        const index = row * GRID_SIZE + col;
        const cell = document.createElement('div');
        cell.className = (row + col) % 2 === 1 ? 'pixel-cell is-alt' : 'pixel-cell';
        cell.dataset.index = String(index);
        cell.dataset.row = String(row);
        cell.dataset.col = String(col);
        cell.setAttribute('role', 'presentation');
        cellElements.push(cell);
        frag.appendChild(cell);
      }
    }
    el.pixelGrid.innerHTML = '';
    el.pixelGrid.appendChild(frag);
  }

  function buildPaletteDOM() {
    const frag = document.createDocumentFragment();
    PALETTE.forEach((hex) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn';
      btn.dataset.color = hex;
      btn.style.setProperty('--swatch-color', hex);
      btn.setAttribute('aria-label', `Select color ${hex}`);
      btn.title = hex;
      swatchButtons.set(hex, btn);
      frag.appendChild(btn);
    });
    el.paletteGrid.innerHTML = '';
    el.paletteGrid.appendChild(frag);
  }

  function updateToolUI() {
    const map = {
      brush: el.toolBrushBtn,
      eraser: el.toolEraserBtn,
      fill: el.toolFillBtn,
    };
    const labels = {
      brush: 'Brush',
      eraser: 'Eraser',
      fill: 'Fill',
    };

    Object.entries(map).forEach(([name, btn]) => {
      const active = state.tool === name;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    el.pixelGrid.dataset.tool = state.tool;
    el.toolReadout.textContent = `Tool: ${labels[state.tool]}`;
  }

  function updateColorUI() {
    const normalized = state.color.toLowerCase();
    el.customColorInput.value = normalized;
    el.activeHexReadout.textContent = normalized;

    swatchButtons.forEach((btn, hex) => {
      btn.classList.toggle('is-active', hex === normalized);
    });
  }

  function updateGridLinesUI() {
    el.pixelGrid.classList.toggle('show-lines', state.showGridLines);
    el.toggleGridBtn.textContent = `Grid Lines: ${state.showGridLines ? 'ON' : 'OFF'}`;
    el.toggleGridBtn.setAttribute('aria-pressed', String(state.showGridLines));
  }

  function updateSpeedUI() {
    el.speedBtns.forEach((btn) => {
      const speed = Number(btn.dataset.speed);
      const active = speed === state.replaySpeed;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', String(active));
    });
    if (state.isReplaying) {
      el.replayBannerText.textContent = `REPLAYING · ${state.replaySpeed}×`;
    }
  }

  function updateHistoryUI() {
    const undoCount = history.undoStack.length;
    const redoCount = history.redoStack.length;
    const frameCount = history.buildReplayFrames().length;
    const paintedCount = history.getPaintedCount();

    el.statUndo.textContent = String(undoCount);
    el.statRedo.textContent = String(redoCount);
    el.statFrames.textContent = String(frameCount);
    el.statPainted.textContent = `${paintedCount} / ${CELL_COUNT}`;

    el.undoBtn.disabled = state.isReplaying || undoCount === 0;
    el.redoBtn.disabled = state.isReplaying || redoCount === 0;
    el.replayBtn.disabled = state.isReplaying || frameCount === 0;

    if (!state.isReplaying) {
      el.replayStepText.textContent = `0 / ${frameCount} steps`;
      el.replayProgressFill.style.setProperty('--progress', '0%');
    }

    renderStrokeLog();
  }

  function renderStrokeLog() {
    el.strokeLog.innerHTML = '';
    const stack = history.undoStack;
    if (stack.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'stroke-empty';
      empty.textContent = 'No strokes recorded yet.';
      el.strokeLog.appendChild(empty);
      return;
    }

    const recent = stack.slice(-6).reverse();
    const frag = document.createDocumentFragment();
    recent.forEach((action) => {
      const li = document.createElement('li');
      li.className = 'stroke-item';

      const dot = document.createElement('span');
      dot.className = 'stroke-dot';
      const sampleColor = action.changes[0] ? action.changes[0].nextColor : null;
      if (sampleColor) {
        dot.style.setProperty('--dot-color', sampleColor);
      }

      const label = document.createElement('span');
      const toolName =
        action.tool === 'eraser' ? 'Erase' : action.tool === 'fill' ? 'Fill' : 'Brush';
      label.textContent = `#${action.id} · ${toolName}`;

      const count = document.createElement('span');
      count.className = 'stroke-count';
      const n = action.changes.length;
      count.textContent = `${n} px`;

      li.append(dot, label, count);
      frag.appendChild(li);
    });

    el.strokeLog.appendChild(frag);
  }

  function setReplayControlsLocked(locked) {
    el.pixelGrid.classList.toggle('is-replaying', locked);
    el.pixelGrid.setAttribute('aria-disabled', String(locked));
    el.replayBanner.hidden = !locked;
    el.replayBtn.hidden = locked;
    el.stopReplayBtn.hidden = !locked;

    el.toolBrushBtn.disabled = locked;
    el.toolEraserBtn.disabled = locked;
    el.toolFillBtn.disabled = locked;
    el.customColorInput.disabled = locked;
    el.loadDemoBtn.disabled = locked;
    el.exportPngBtn.disabled = locked;
    swatchButtons.forEach((btn) => {
      btn.disabled = locked;
    });

    if (locked) {
      el.html.setAttribute('data-app-state', 'replaying');
      el.statusPill.setAttribute('data-state', 'replaying');
      el.statusPillText.textContent = `Replaying (${state.replaySpeed}×)`;
    } else {
      el.html.setAttribute('data-app-state', 'idle');
      el.statusPill.setAttribute('data-state', 'idle');
      el.statusPillText.textContent = 'Ready to Paint';
    }
    updateHistoryUI();
  }

  function getActivePaintColor() {
    return state.tool === 'eraser' ? null : state.color;
  }

  function getCellFromEvent(event) {
    // elementFromPoint guarantees smooth drag painting across mouse, pen, and touch
    const target =
      typeof document.elementFromPoint === 'function'
        ? document.elementFromPoint(event.clientX, event.clientY)
        : event.target;
    if (!target || !target.classList || !target.classList.contains('pixel-cell')) {
      return null;
    }
    const idx = Number(target.dataset.index);
    return isValidIndex(idx) ? target : null;
  }

  function updateCoordReadout(cell) {
    if (!cell) {
      el.coordReadout.textContent = 'Cell: —';
      return;
    }
    const row = Number(cell.dataset.row) + 1;
    const col = Number(cell.dataset.col) + 1;
    el.coordReadout.textContent = `Cell: R${row}, C${col}`;
  }

  // Event-delegated pointer handlers (attached ONCE on the parent grid + window release net)
  function handleGridPointerDown(event) {
    if (state.isReplaying) {
      setStatus('warning', 'Replay is running — stop replay or wait for it to finish before editing.');
      return;
    }
    if (event.button !== 0 && event.pointerType === 'mouse') {
      return;
    }

    const cell = event.target.closest ? event.target.closest('.pixel-cell') : null;
    if (!cell) return;

    event.preventDefault();
    const index = Number(cell.dataset.index);
    if (!isValidIndex(index)) return;

    if (state.tool === 'fill') {
      const action = history.floodFill(index, state.color);
      if (action) {
        action.changes.forEach((ch) => renderCellElement(ch.index, ch.nextColor, false));
        saveToStorage();
        updateHistoryUI();
        setStatus('success', `Filled <strong>${action.changes.length}</strong> connected pixel(s) in one undoable step.`);
      }
      return;
    }

    state.isDrawing = true;
    state.activePointerId = event.pointerId;
    el.html.setAttribute('data-app-state', 'drawing');

    history.beginStroke(state.tool);
    if (history.applyCellInStroke(index, getActivePaintColor())) {
      renderCellElement(index, getActivePaintColor(), false);
    }
  }

  function handleWindowPointerMove(event) {
    const hovered = getCellFromEvent(event);
    updateCoordReadout(hovered);

    if (!state.isDrawing || state.isReplaying) return;
    if (state.activePointerId !== null && event.pointerId !== state.activePointerId) return;
    if (!hovered) return;

    const index = Number(hovered.dataset.index);
    if (history.applyCellInStroke(index, getActivePaintColor())) {
      renderCellElement(index, getActivePaintColor(), false);
    }
  }

  function handleWindowPointerUp(event) {
    if (!state.isDrawing) return;
    if (state.activePointerId !== null && event.pointerId !== state.activePointerId) return;

    state.isDrawing = false;
    state.activePointerId = null;
    if (!state.isReplaying) {
      el.html.setAttribute('data-app-state', 'idle');
    }

    const committed = history.commitStroke();
    if (committed) {
      saveToStorage();
      updateHistoryUI();
      const label = committed.tool === 'eraser' ? 'Erased' : 'Painted';
      setStatus(
        'idle',
        `${label} <strong>${committed.changes.length}</strong> pixel(s) in stroke <code>#${committed.id}</code> (saved to <code>localStorage</code>).`
      );
    }
  }

  function performUndo() {
    if (state.isReplaying) return;
    const undone = history.undo();
    if (!undone) return;
    undone.changes.forEach((ch) => renderCellElement(ch.index, ch.prevColor, false));
    saveToStorage();
    updateHistoryUI();
    setStatus('idle', `Undid stroke <code>#${undone.id}</code> (${undone.changes.length} px).`);
  }

  function performRedo() {
    if (state.isReplaying) return;
    const redone = history.redo();
    if (!redone) return;
    redone.changes.forEach((ch) => renderCellElement(ch.index, ch.nextColor, false));
    saveToStorage();
    updateHistoryUI();
    setStatus('idle', `Redid stroke <code>#${redone.id}</code> (${redone.changes.length} px).`);
  }

  /**
   * Time-Lapse Replay engine using chained setTimeout so changing replaySpeed
   * mid-playback takes effect IMMEDIATELY on the very next frame.
   */
  function startReplay() {
    if (state.isReplaying) return;
    const frames = history.buildReplayFrames();
    if (frames.length === 0) {
      setStatus('warning', 'Nothing to replay yet — paint some pixels or load the demo sprite first.');
      return;
    }

    state.isReplaying = true;
    state.replayFrames = frames;
    state.replayCursor = 0;

    // Clear visual DOM grid (history.cells remains untouched as the true artwork snapshot)
    for (let i = 0; i < CELL_COUNT; i++) {
      renderCellElement(i, null, false);
    }

    el.replayBannerText.textContent = `REPLAYING · ${state.replaySpeed}×`;
    el.replayStepText.textContent = `0 / ${frames.length} steps`;
    el.replayProgressFill.style.setProperty('--progress', '0%');
    setReplayControlsLocked(true);
    setStatus('replay', `Replaying <strong>${frames.length}</strong> recorded step(s) from <code>undoStack</code> at <strong>${state.replaySpeed}×</strong> speed…`);

    scheduleNextReplayStep();
  }

  function scheduleNextReplayStep() {
    clearTimeout(state.replayTimerId);
    if (!state.isReplaying) return;
    const delayMs = REPLAY_DELAYS_MS[state.replaySpeed] || REPLAY_DELAYS_MS[2];
    state.replayTimerId = window.setTimeout(runReplayStep, delayMs);
  }

  function runReplayStep() {
    if (!state.isReplaying) return;

    const frames = state.replayFrames;
    if (state.replayCursor >= frames.length) {
      finishReplay(true);
      return;
    }

    const frame = frames[state.replayCursor];
    renderCellElement(frame.index, frame.nextColor, true);
    state.replayCursor += 1;

    const pct = (state.replayCursor / frames.length) * 100;
    el.replayStepText.textContent = `${state.replayCursor} / ${frames.length} steps`;
    el.replayProgressFill.style.setProperty('--progress', `${pct.toFixed(1)}%`);

    if (state.replayCursor >= frames.length) {
      state.replayTimerId = window.setTimeout(() => finishReplay(true), 180);
    } else {
      scheduleNextReplayStep();
    }
  }

  function finishReplay(completed = true) {
    clearTimeout(state.replayTimerId);
    state.replayTimerId = null;
    state.isReplaying = false;
    state.replayFrames = [];
    state.replayCursor = 0;

    renderFullGrid();
    setReplayControlsLocked(false);

    if (completed) {
      setStatus('success', 'Time-lapse replay complete! Editing re-enabled.');
    } else {
      setStatus('idle', 'Replay stopped — full artwork restored.');
    }
  }

  /**
   * Stops any active replay cleanly, cancels pending timeouts, clears stacks,
   * wipes the DOM grid, and persists the blank state to localStorage.
   */
  function clearBoard() {
    const wasReplaying = state.isReplaying;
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

    setStatus(
      wasReplaying ? 'warning' : 'idle',
      wasReplaying
        ? 'Replay aborted and board cleared — history reset.'
        : 'Board cleared and history stacks reset.'
    );
  }

  function loadDemoSprite() {
    if (state.isReplaying) return;
    history.clearAll();
    const strokes = buildDemoStrokes();
    strokes.forEach((stroke) => {
      history.beginStroke(stroke.tool);
      stroke.coords.forEach(([row, col]) => {
        history.applyCellInStroke(row * GRID_SIZE + col, stroke.color);
      });
      history.commitStroke();
    });
    renderFullGrid();
    saveToStorage();
    updateHistoryUI();
    setStatus('success', `Loaded 16×16 demo rocket (${strokes.length} strokes). Click <strong>Replay Artwork</strong> to watch it draw!`);
  }

  function exportToPng() {
    if (state.isReplaying) return;
    const scale = 32; // 16 * 32 = 512×512 crisp pixel PNG
    const canvas = document.createElement('canvas');
    canvas.width = GRID_SIZE * scale;
    canvas.height = GRID_SIZE * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setStatus('warning', 'PNG export is not supported in this browser.');
      return;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < CELL_COUNT; i++) {
      const color = history.cells[i];
      if (!color) continue;
      const row = Math.floor(i / GRID_SIZE);
      const col = i % GRID_SIZE;
      ctx.fillStyle = color;
      ctx.fillRect(col * scale, row * scale, scale, scale);
    }

    const link = document.createElement('a');
    link.download = 'pixel-replay-512x512.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
    setStatus('success', 'Exported crisp 512×512 transparent PNG (<code>pixel-replay-512x512.png</code>).');
  }

  function setTool(tool) {
    if (state.isReplaying) return;
    state.tool = tool;
    updateToolUI();
    saveToStorage();
  }

  function setColor(hex) {
    if (state.isReplaying) return;
    state.color = hex.toLowerCase();
    if (state.tool === 'eraser') {
      state.tool = 'brush';
      updateToolUI();
    }
    updateColorUI();
    saveToStorage();
  }

  function setReplaySpeed(speed) {
    if (!REPLAY_DELAYS_MS[speed]) return;
    state.replaySpeed = speed;
    updateSpeedUI();
    saveToStorage();

    if (state.isReplaying) {
      el.statusPillText.textContent = `Replaying (${speed}×)`;
      setStatus('replay', `Speed switched live to <strong>${speed}×</strong> — continuing from step ${state.replayCursor}.`);
      // Reschedule immediately so the new tempo takes effect without waiting
      scheduleNextReplayStep();
    }
  }

  function handleKeyDown(event) {
    const tag = event.target && event.target.tagName ? event.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea') return;

    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();

    if (mod && key === 'z' && !event.shiftKey) {
      event.preventDefault();
      performUndo();
      return;
    }
    if ((mod && key === 'y') || (mod && key === 'z' && event.shiftKey)) {
      event.preventDefault();
      performRedo();
      return;
    }
    if (mod || event.altKey) return;

    if (key === 'b') setTool('brush');
    else if (key === 'e') setTool('eraser');
    else if (key === 'g') setTool('fill');
  }

  function bindEvents() {
    // Delegated grid pointer events (ZERO per-cell listeners!)
    el.pixelGrid.addEventListener('pointerdown', handleGridPointerDown);
    el.pixelGrid.addEventListener('pointerleave', () => updateCoordReadout(null));
    el.pixelGrid.addEventListener('contextmenu', (e) => e.preventDefault());

    // Window-level tracking keeps strokes clean even when releasing outside the grid
    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerUp);
    window.addEventListener('keydown', handleKeyDown);

    el.toolBrushBtn.addEventListener('click', () => setTool('brush'));
    el.toolEraserBtn.addEventListener('click', () => setTool('eraser'));
    el.toolFillBtn.addEventListener('click', () => setTool('fill'));

    // Event delegation on palette swatches
    el.paletteGrid.addEventListener('click', (event) => {
      const btn = event.target.closest ? event.target.closest('.swatch-btn') : null;
      if (!btn || btn.disabled) return;
      setColor(btn.dataset.color);
    });

    el.customColorInput.addEventListener('input', (event) => {
      setColor(event.target.value);
    });

    el.undoBtn.addEventListener('click', performUndo);
    el.redoBtn.addEventListener('click', performRedo);
    el.toggleGridBtn.addEventListener('click', () => {
      state.showGridLines = !state.showGridLines;
      updateGridLinesUI();
      saveToStorage();
    });
    el.exportPngBtn.addEventListener('click', exportToPng);
    el.clearBoardBtn.addEventListener('click', clearBoard);
    el.loadDemoBtn.addEventListener('click', loadDemoSprite);

    el.speedBtns.forEach((btn) => {
      btn.addEventListener('click', () => setReplaySpeed(Number(btn.dataset.speed)));
    });
    el.replayBtn.addEventListener('click', startReplay);
    el.stopReplayBtn.addEventListener('click', () => finishReplay(false));
  }

  function init() {
    buildGridDOM();
    buildPaletteDOM();
    renderFullGrid();
    updateToolUI();
    updateColorUI();
    updateGridLinesUI();
    updateSpeedUI();
    updateHistoryUI();
    bindEvents();
  }

  init();
})();
