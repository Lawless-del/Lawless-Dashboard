// Layout editor: press E (or the Arrange button) to drag widgets around and resize them.
// The grid is split into eighths of a cell. Widgets snap to the "snap" step (¼ cell by default,
// changeable in Settings); hold Shift while dragging for the finest step (⅛ cell).
// Widgets in the way slide aside (or shrink, when you resize into them), and the layout is saved to config.json.
window.LayoutEditor = (() => {
  const D = window.Dashboard;
  const F = D.F;
  const EASE = 'cubic-bezier(.2, .8, .2, 1)';
  const DURATION = 300;
  const DIRS = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

  let grid, cols, rows, items, editing = false, snap = 4;
  let guides, ghost, badge, hint, toggleBtn, toast;
  // Touch screen mode (Settings › Display): bigger handles, buttons always on screen, press and hold to arrange.
  // body.touch is set by app.js from display.touchMode ("auto" turns it on when the screen supports touch).
  const isTouch = () => document.body.classList.contains('touch');
  const hintText = () => (isTouch()
    ? 'Drag to move · drag any edge or corner to resize · tap <b>Done</b> when finished'
    : 'Drag to move · drag any edge or corner to resize · hold <b>Shift</b> for finer steps · <b>E</b> or <b>Esc</b> when done');

  const overlap = (a, b) => a.col < b.col + b.colSpan && b.col < a.col + a.colSpan
    && a.row < b.row + b.rowSpan && b.row < a.row + a.rowSpan;
  const inBounds = (p) => p.col >= 1 && p.row >= 1 && p.col + p.colSpan - 1 <= cols && p.row + p.rowSpan - 1 <= rows;
  const same = (a, b) => a.col === b.col && a.row === b.row && a.colSpan === b.colSpan && a.rowSpan === b.rowSpan;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // Size of one fine unit in pixels, and where the grid starts.
  function metrics() {
    const r = grid.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(grid).paddingLeft);
    const gap = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gap')) || 0;
    return {
      left: r.left + pad, top: r.top + pad, gap,
      unitW: (r.width - pad * 2) / cols,
      unitH: (r.height - pad * 2) / rows,
    };
  }

  // ---- Animations (FLIP: measure, change layout, animate from the old spot) ----
  function animateMoves(changes) {
    const before = changes.map(({ item }) => item.el.getBoundingClientRect());
    changes.forEach(({ item, pos }) => D.place(item.el, pos));
    changes.forEach(({ item }, i) => slide(item.el, before[i]));
  }
  // Animate an element from where it was (a rect) to where it is now. A plain move animates only the position,
  // which the graphics side does on its own; the size is animated only when it really changes, since that
  // makes the page lay the widget out again on every frame.
  function slide(el, b) {
    const a = el.getBoundingClientRect();
    const sized = Math.abs(b.width - a.width) >= 0.5 || Math.abs(b.height - a.height) >= 0.5;
    if (!sized && Math.abs(b.left - a.left) < 0.5 && Math.abs(b.top - a.top) < 0.5) return;
    const from = { transform: `translate(${b.left - a.left}px, ${b.top - a.top}px)` };
    const to = { transform: 'none' };
    if (sized) Object.assign(from, { width: `${b.width}px`, height: `${b.height}px` }), Object.assign(to, { width: `${a.width}px`, height: `${a.height}px` });
    el.getAnimations().forEach((x) => { if (x instanceof CSSAnimation || x instanceof CSSTransition) return; x.cancel(); });
    el.animate([from, to], { duration: DURATION, easing: EASE });
  }

  // ---- Planning: where do the other widgets go? (null = doesn't fit) ----
  function relocate(hit, fits) {
    const moves = [];
    for (const o of hit) {
      let spot = null;
      // Search near the widget's current place first, so things don't jump across the screen.
      const cands = [];
      for (let r = 1; r + o.pos.rowSpan - 1 <= rows; r++) {
        for (let c = 1; c + o.pos.colSpan - 1 <= cols; c++) cands.push({ c, r, d: Math.hypot(c - o.pos.col, r - o.pos.row) });
      }
      cands.sort((a, b) => a.d - b.d);
      for (const { c, r } of cands) {
        const p = { ...o.pos, col: c, row: r };
        if (fits([...moves, { item: o, pos: p }])) { spot = p; break; }
      }
      if (!spot) return null;
      moves.push({ item: o, pos: spot });
    }
    return moves;
  }

  function fitsWith(item, cand, hit) {
    const fixed = items.filter((o) => o !== item && !hit.includes(o));
    return (moves) => moves.every(({ pos }, i) => inBounds(pos) && !overlap(pos, cand)
      && fixed.every((f) => !overlap(f.pos, pos))
      && moves.every((m, j) => j === i || !overlap(m.pos, pos)));
  }

  function planMove(item, cand) {
    if (!inBounds(cand)) return null;
    const hit = items.filter((o) => o !== item && overlap(o.pos, cand));
    if (!hit.length) return [];
    const fits = fitsWith(item, cand, hit);
    // 1) Swap: shift the covered widgets into the space the dragged one leaves.
    const dc = item.pos.col - cand.col;
    const dr = item.pos.row - cand.row;
    let moves = hit.map((o) => ({ item: o, pos: { ...o.pos, col: o.pos.col + dc, row: o.pos.row + dr } }));
    if (fits(moves)) return moves;
    // 2) One widget in the way: move it to the dragged widget's old corner.
    if (hit.length === 1) {
      moves = [{ item: hit[0], pos: { ...hit[0].pos, col: item.pos.col, row: item.pos.row } }];
      if (fits(moves)) return moves;
    }
    // 3) Push the covered widgets into the nearest free space.
    return relocate(hit, fits);
  }

  // Growing into a neighbor trims that neighbor from the touching side (like tiling windows).
  // If that would make it too small, the neighbor is pushed into free space instead.
  function trimmed(o, cand, mode) {
    const MIN = F / 2; // neighbors never get smaller than half a cell
    const oRight = o.pos.col + o.pos.colSpan - 1;
    const oBottom = o.pos.row + o.pos.rowSpan - 1;
    const cRight = cand.col + cand.colSpan - 1;
    const cBottom = cand.row + cand.rowSpan - 1;
    const opts = [];
    if (mode.includes('s') && o.pos.row > cand.row) opts.push({ ...o.pos, row: cBottom + 1, rowSpan: oBottom - cBottom });
    if (mode.includes('n') && oBottom < cBottom) opts.push({ ...o.pos, rowSpan: cand.row - o.pos.row });
    if (mode.includes('e') && o.pos.col > cand.col) opts.push({ ...o.pos, col: cRight + 1, colSpan: oRight - cRight });
    if (mode.includes('w') && oRight < cRight) opts.push({ ...o.pos, colSpan: cand.col - o.pos.col });
    return opts.find((p) => p.colSpan >= MIN && p.rowSpan >= MIN && !overlap(p, cand)) || null;
  }

  function planResize(item, cand, mode) {
    if (!inBounds(cand)) return null;
    const hit = items.filter((o) => o !== item && overlap(o.pos, cand));
    if (!hit.length) return [];
    const fits = fitsWith(item, cand, hit);
    const trims = hit.map((o) => ({ item: o, pos: trimmed(o, cand, mode) }));
    if (trims.every((t) => t.pos) && fits(trims)) return trims;
    return relocate(hit, fits);
  }

  // A free spot for a widget being turned on: its saved size if it fits, otherwise smaller.
  function findFreeSpot(pref) {
    const sizes = [[pref.colSpan, pref.rowSpan], [2 * F, F], [F, F], [F, F / 2]];
    const tryAt = (p) => inBounds(p) && items.every((o) => !overlap(o.pos, p));
    if (tryAt(pref)) return { ...pref };
    for (const [colSpan, rowSpan] of sizes) {
      for (let r = 1; r <= rows; r += F / 4) {
        for (let c = 1; c <= cols; c += F / 4) {
          const p = { col: c, row: r, colSpan, rowSpan };
          if (tryAt(p)) return p;
        }
      }
    }
    return null;
  }

  // Others temporarily slide aside while dragging, so you can see what will happen.
  let previewed = [];
  function preview(moves) {
    const next = moves || [];
    const changes = [];
    for (const o of items) {
      const m = next.find((x) => x.item === o);
      const target = m ? m.pos : o.pos;
      const was = previewed.find((x) => x.item === o);
      if (!same(was ? was.pos : o.pos, target)) changes.push({ item: o, pos: target });
    }
    if (changes.length) animateMoves(changes);
    previewed = next;
  }

  function showGhost(pos, ok) {
    D.place(ghost, pos);
    ghost.hidden = false;
    ghost.classList.toggle('bad', !ok);
    badge.textContent = `${D.cells(pos.colSpan)} × ${D.cells(pos.rowSpan)}`;
  }

  // ---- Dragging and resizing ----
  // mode: 'move' or a resize direction ('n', 'se', ...)
  function startDrag(e, item, mode) {
    if (!editing || e.button !== 0) return;
    e.preventDefault();
    const el = item.el;
    const m = metrics();
    const start = { x: e.clientX, y: e.clientY, rect: el.getBoundingClientRect(), pos: { ...item.pos } };
    const resizing = mode !== 'move';
    let cand = { ...item.pos };
    let plan = [];
    el.classList.add(resizing ? 'lx-resizing' : 'lx-dragging');
    document.body.classList.add('lx-active');
    if (resizing) document.body.dataset.resize = mode;
    showGhost(cand, true);

    // Round a fine-unit offset to the current snap step.
    const stepOf = (ev) => (ev.shiftKey ? 1 : F / snap);
    const snapTo = (v, step) => Math.round(v / step) * step;
    const minSpan = (step) => Math.max(step, 2);

    // Pointer events can come hundreds of times a second (gaming mice, pens); work on the newest one once per frame.
    let pending = null;
    let raf = 0;
    const onPointer = (ev) => {
      pending = { clientX: ev.clientX, clientY: ev.clientY, shiftKey: ev.shiftKey };
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (pending) onMove(pending); pending = null; });
    };
    const onMove = (ev) => {
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      const step = stepOf(ev);
      let next;
      if (!resizing) {
        el.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.02)`;
        const col = snapTo((start.rect.left - m.gap / 2 + dx - m.left) / m.unitW, step) + 1;
        const row = snapTo((start.rect.top - m.gap / 2 + dy - m.top) / m.unitH, step) + 1;
        next = {
          ...start.pos,
          col: clamp(col, 1, cols - start.pos.colSpan + 1),
          row: clamp(row, 1, rows - start.pos.rowSpan + 1),
        };
      } else {
        // Edges in fine units (0-based), moved by the pointer and snapped.
        let left = start.pos.col - 1;
        let right = left + start.pos.colSpan;
        let top = start.pos.row - 1;
        let bottom = top + start.pos.rowSpan;
        const ms = minSpan(step);
        if (mode.includes('e')) right = clamp(snapTo(right + dx / m.unitW, step), left + ms, cols);
        if (mode.includes('w')) left = clamp(snapTo(left + dx / m.unitW, step), 0, right - ms);
        if (mode.includes('s')) bottom = clamp(snapTo(bottom + dy / m.unitH, step), top + ms, rows);
        if (mode.includes('n')) top = clamp(snapTo(top + dy / m.unitH, step), 0, bottom - ms);
        next = { col: left + 1, row: top + 1, colSpan: right - left, rowSpan: bottom - top };

        // The widget itself follows the pointer smoothly; the ghost shows where it will snap.
        let w = start.rect.width;
        let h = start.rect.height;
        let tx = 0;
        let ty = 0;
        const minW = ms * m.unitW - m.gap;
        const minH = ms * m.unitH - m.gap;
        if (mode.includes('e')) w = Math.max(minW, start.rect.width + dx);
        if (mode.includes('s')) h = Math.max(minH, start.rect.height + dy);
        if (mode.includes('w')) { w = Math.max(minW, start.rect.width - dx); tx = start.rect.width - w; }
        if (mode.includes('n')) { h = Math.max(minH, start.rect.height - dy); ty = start.rect.height - h; }
        el.style.width = `${w}px`;
        el.style.height = `${h}px`;
        el.style.transform = tx || ty ? `translate(${tx}px, ${ty}px)` : '';
      }
      if (same(next, cand)) return;
      cand = next;
      plan = resizing ? planResize(item, cand, mode) : planMove(item, cand);
      showGhost(cand, !!plan);
      preview(plan);
    };

    const onUp = () => {
      if (raf) { cancelAnimationFrame(raf); raf = 0; if (pending) onMove(pending); pending = null; }
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      el.classList.remove('lx-dragging', 'lx-resizing');
      document.body.classList.remove('lx-active');
      delete document.body.dataset.resize;
      ghost.hidden = true;

      const ok = !!plan && !same(cand, item.pos);
      const final = ok ? cand : item.pos;
      if (ok) for (const mv of plan) mv.item.pos = mv.pos;
      else preview([]);
      previewed = [];

      const from = el.getBoundingClientRect();
      el.style.transform = '';
      el.style.width = '';
      el.style.height = '';
      D.place(el, final);
      slide(el, from);
      item.pos = { ...final };
      if (ok) save();
    };

    // Listen on the window so fast drags never "lose" the widget.
    window.addEventListener('pointermove', onPointer);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  // ---- Saving ----
  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try {
        await window.dashboard.saveConfig({ widgets: items.map((i) => ({ index: i.index, position: D.toCoarse(i.pos) })) });
        showToast('Layout saved');
      } catch (err) {
        showToast(`Couldn't save layout: ${err.message}`, true);
      }
    }, 250);
  }

  let toastTimer = null;
  function showToast(text, bad) {
    toast.textContent = text;
    toast.classList.toggle('bad', !!bad);
    toast.hidden = false;
    requestAnimationFrame(() => toast.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => { toast.hidden = true; }, 300);
    }, 2200);
  }

  // ---- Edit mode on/off ----
  function setEditing(on) {
    editing = on;
    document.body.classList.toggle('editing', on);
    toggleBtn.querySelector('span').textContent = on ? 'Done' : 'Arrange';
    if (on) hint.innerHTML = hintText();
    hint.classList.toggle('show', on);
  }

  // Grid lines: whole cells, plus faint lines at the snap step.
  function drawGuides() {
    const c = cols / F;
    const r = rows / F;
    guides.style.gridTemplateColumns = `repeat(${c}, minmax(0, 1fr))`;
    guides.style.gridTemplateRows = `repeat(${r}, minmax(0, 1fr))`;
    guides.innerHTML = '<div></div>'.repeat(c * r);
    guides.style.setProperty('--snap', snap);
  }

  function setSnap(n) {
    snap = [1, 2, 4, 8].includes(n) ? n : 4;
    if (guides) drawGuides();
  }

  // Change the grid size in whole cells (from the settings menu). Returns false if a widget would no longer fit.
  function setGrid(c, r) {
    const fc = c * F;
    const fr = r * F;
    if (items.some((i) => i.pos.col + i.pos.colSpan - 1 > fc || i.pos.row + i.pos.rowSpan - 1 > fr)) return false;
    const before = items.map((i) => i.el.getBoundingClientRect());
    cols = fc; rows = fr;
    grid.style.gridTemplateColumns = `repeat(${fc}, minmax(0, 1fr))`;
    grid.style.gridTemplateRows = `repeat(${fr}, minmax(0, 1fr))`;
    drawGuides();
    items.forEach((i, n) => {
      const a = i.el.getBoundingClientRect();
      const b = before[n];
      i.el.animate([
        { transform: `translate(${b.left - a.left}px, ${b.top - a.top}px)`, width: `${b.width}px`, height: `${b.height}px` },
        { transform: 'none', width: `${a.width}px`, height: `${a.height}px` },
      ], { duration: DURATION, easing: EASE });
    });
    return true;
  }

  function init(opts) {
    ({ grid, items } = opts);
    cols = opts.columns * F;
    rows = opts.rows * F;
    snap = [1, 2, 4, 8].includes(Number(opts.snap)) ? Number(opts.snap) : 4;
    toggleBtn = document.getElementById('edit-toggle');
    toast = document.getElementById('toast');

    guides = document.createElement('div');
    guides.className = 'lx-guides';
    document.body.appendChild(guides);
    drawGuides();

    ghost = document.createElement('div');
    ghost.className = 'lx-ghost';
    ghost.hidden = true;
    badge = document.createElement('span');
    badge.className = 'lx-badge';
    ghost.appendChild(badge);
    grid.appendChild(ghost);

    hint = document.createElement('div');
    hint.className = 'lx-hint';
    document.body.appendChild(hint);

    toggleBtn.onclick = () => setEditing(!editing);
    document.addEventListener('keydown', (e) => {
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.key === 'e' || e.key === 'E') setEditing(!editing);
      else if (e.key === 'Escape' && editing) setEditing(false);
    });

    // The dock buttons only appear while the mouse is moving or after a tap, so the screen stays clean.
    // A tap on a widget control (Spotify skip, a to-do checkbox, a Home Assistant light...) presses it
    // right away and also brings the dock back. Only controls that are invisible until the screen
    // wakes up (like the karaoke close button) treat the first touch tap as a wake-up and nothing more,
    // so you can't press something you can't see.
    const HIDDEN_UNTIL_WAKE = '.ky-close';
    let idle = null;
    const shown = () => document.body.classList.contains('mouse-active') || editing || document.body.classList.contains('settings-open');
    const wake = (ms) => {
      document.body.classList.add('mouse-active');
      clearTimeout(idle);
      idle = setTimeout(() => document.body.classList.remove('mouse-active'), ms);
    };
    document.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') wake(1500); });
    let swallow = false;
    document.addEventListener('pointerdown', (e) => {
      const touch = e.pointerType !== 'mouse';
      swallow = touch && isTouch() && !shown() && !!e.target.closest(HIDDEN_UNTIL_WAKE);
      wake(touch ? 3000 : 1500);
    }, true);
    const block = (e) => { if (swallow) { e.preventDefault(); e.stopPropagation(); } };
    document.addEventListener('mousedown', block, true);
    document.addEventListener('click', (e) => { block(e); swallow = false; }, true);

    // Touch: press and hold a widget for a moment to start arranging (like a phone home screen).
    let hold = null;
    const cancelHold = () => { clearTimeout(hold); hold = null; };
    grid.addEventListener('pointerdown', (e) => {
      if (editing || e.pointerType === 'mouse' || e.target.closest('button, input, select, a, [role=button], .can-toggle, .np-pad')) return;
      const x0 = e.clientX, y0 = e.clientY;
      cancelHold();
      hold = setTimeout(() => { hold = null; setEditing(true); if (navigator.vibrate) navigator.vibrate(15); }, 700);
      const move = (ev) => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 12) cancelHold(); };
      const up = () => { cancelHold(); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    });
  }

  // Adds resize handles (every edge and corner) and drag behavior to a widget on screen.
  function attach(item) {
    for (const dir of DIRS) {
      const h = document.createElement('div');
      h.className = `lx-h lx-${dir}`;
      h.addEventListener('pointerdown', (e) => { e.stopPropagation(); startDrag(e, item, dir); });
      item.el.appendChild(h);
    }
    item.el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.lx-h')) return;
      startDrag(e, item, 'move');
    });
  }

  return {
    init, attach, findFreeSpot, setGrid, setSnap,
    size: () => ({ cols: cols / F, rows: rows / F }),
    snap: () => snap,
    setEditing: (on) => setEditing(on),
    isEditing: () => editing,
    toast: (t, bad) => showToast(t, bad),
  };
})();
