// Layout editor: press E (or the Arrange button) to drag widgets around and resize them.
// Widgets snap to the grid, other widgets slide out of the way, and the layout is saved to config.json.
window.LayoutEditor = (() => {
  const EASE = 'cubic-bezier(.2, .8, .2, 1)';
  const DURATION = 320;

  let grid, cols, rows, items, editing = false;
  let guides, ghost, hint, toggleBtn, toast;

  const overlap = (a, b) => a.col < b.col + b.colSpan && b.col < a.col + a.colSpan
    && a.row < b.row + b.rowSpan && b.row < a.row + a.rowSpan;
  const inBounds = (p) => p.col >= 1 && p.row >= 1 && p.col + p.colSpan - 1 <= cols && p.row + p.rowSpan - 1 <= rows;
  const same = (a, b) => a.col === b.col && a.row === b.row && a.colSpan === b.colSpan && a.rowSpan === b.rowSpan;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function metrics() {
    const r = grid.getBoundingClientRect();
    const cs = getComputedStyle(grid);
    const pad = parseFloat(cs.paddingLeft);
    const gap = parseFloat(cs.columnGap) || 0;
    return {
      left: r.left + pad, top: r.top + pad, gap,
      cellW: (r.width - pad * 2 - gap * (cols - 1)) / cols,
      cellH: (r.height - pad * 2 - gap * (rows - 1)) / rows,
    };
  }

  // ---- Animations (FLIP: measure, change layout, animate from the old spot) ----
  function animateMoves(changes) {
    const before = changes.map(({ item }) => item.el.getBoundingClientRect());
    changes.forEach(({ item, pos }) => Dashboard.place(item.el, pos));
    changes.forEach(({ item }, i) => {
      const after = item.el.getBoundingClientRect();
      const dx = before[i].left - after.left;
      const dy = before[i].top - after.top;
      if (!dx && !dy) return;
      item.el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
        { duration: DURATION, easing: EASE });
    });
  }

  // Where would the others go if `item` moved to `cand`? Returns the moves, or null if it doesn't fit.
  function planMove(item, cand) {
    if (!inBounds(cand)) return null;
    const others = items.filter((o) => o !== item);
    const hit = others.filter((o) => overlap(o.pos, cand));
    if (!hit.length) return [];
    const fixed = others.filter((o) => !hit.includes(o));
    const fits = (moves) => moves.every(({ pos }, i) => inBounds(pos) && !overlap(pos, cand)
      && fixed.every((f) => !overlap(f.pos, pos))
      && moves.every((m, j) => j === i || !overlap(m.pos, pos)));

    // 1) Swap: shift the covered widgets into the space the dragged one leaves.
    const dc = item.pos.col - cand.col;
    const dr = item.pos.row - cand.row;
    let moves = hit.map((o) => ({ item: o, pos: { ...o.pos, col: o.pos.col + dc, row: o.pos.row + dr } }));
    if (fits(moves)) return moves;
    // 2) One widget in the way: move it to the dragged widget's old top-left corner.
    if (hit.length === 1) {
      moves = [{ item: hit[0], pos: { ...hit[0].pos, col: item.pos.col, row: item.pos.row } }];
      if (fits(moves)) return moves;
    }
    // 3) Push the covered widgets into any free spot.
    return relocate(hit, fits);
  }

  function relocate(hit, fits) {
    const moves = [];
    for (const o of hit) {
      let spot = null;
      for (let r = 1; r <= rows && !spot; r++) {
        for (let c = 1; c <= cols && !spot; c++) {
          const p = { ...o.pos, col: c, row: r };
          if (fits([...moves, { item: o, pos: p }])) spot = p;
        }
      }
      if (!spot) return null;
      moves.push({ item: o, pos: spot });
    }
    return moves;
  }

  // Growing a widget pushes the ones it covers into free space, if there is any.
  function planResize(item, cand) {
    if (!inBounds(cand)) return null;
    const others = items.filter((o) => o !== item);
    const hit = others.filter((o) => overlap(o.pos, cand));
    if (!hit.length) return [];
    const fixed = others.filter((o) => !hit.includes(o));
    const fits = (moves) => moves.every(({ pos }, i) => inBounds(pos) && !overlap(pos, cand)
      && fixed.every((f) => !overlap(f.pos, pos))
      && moves.every((m, j) => j === i || !overlap(m.pos, pos)));
    return relocate(hit, fits);
  }

  // A free spot for a widget being turned on: its saved size if it fits, otherwise smaller.
  function findFreeSpot(pref) {
    const sizes = [[pref.colSpan, pref.rowSpan], [2, 1], [1, 1]];
    const tryAt = (p) => inBounds(p) && items.every((o) => !overlap(o.pos, p));
    if (tryAt(pref)) return { ...pref };
    for (const [colSpan, rowSpan] of sizes) {
      for (let r = 1; r <= rows; r++) {
        for (let c = 1; c <= cols; c++) {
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
      const wasMoved = previewed.find((x) => x.item === o);
      const current = wasMoved ? wasMoved.pos : o.pos;
      if (!same(current, target)) changes.push({ item: o, pos: target });
    }
    if (changes.length) animateMoves(changes);
    previewed = next;
  }

  function showGhost(pos, ok) {
    Dashboard.place(ghost, pos);
    ghost.hidden = false;
    ghost.classList.toggle('bad', !ok);
  }

  // ---- Dragging ----
  function startDrag(e, item, mode) {
    if (!editing || e.button !== 0) return;
    e.preventDefault();
    const el = item.el;
    const start = { x: e.clientX, y: e.clientY, rect: el.getBoundingClientRect() };
    const m = metrics();
    let cand = { ...item.pos };
    let plan = [];
    el.classList.add(mode === 'move' ? 'lx-dragging' : 'lx-resizing');
    document.body.classList.add('lx-active');
    showGhost(cand, true);

    const onMove = (ev) => {
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      let next;
      if (mode === 'move') {
        el.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.02)`;
        const col = Math.round((start.rect.left + dx - m.left) / (m.cellW + m.gap)) + 1;
        const row = Math.round((start.rect.top + dy - m.top) / (m.cellH + m.gap)) + 1;
        next = {
          ...item.pos,
          col: clamp(col, 1, cols - item.pos.colSpan + 1),
          row: clamp(row, 1, rows - item.pos.rowSpan + 1),
        };
      } else {
        const w = Math.max(m.cellW * 0.6, start.rect.width + dx);
        const h = Math.max(m.cellH * 0.6, start.rect.height + dy);
        el.style.width = `${w}px`;
        el.style.height = `${h}px`;
        next = {
          ...item.pos,
          colSpan: clamp(Math.round((w + m.gap) / (m.cellW + m.gap)), 1, cols - item.pos.col + 1),
          rowSpan: clamp(Math.round((h + m.gap) / (m.cellH + m.gap)), 1, rows - item.pos.row + 1),
        };
      }
      if (same(next, cand)) return;
      cand = next;
      plan = mode === 'move' ? planMove(item, cand) : planResize(item, cand);
      showGhost(cand, !!plan);
      preview(plan);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      el.classList.remove('lx-dragging', 'lx-resizing');
      document.body.classList.remove('lx-active');
      ghost.hidden = true;

      const ok = !!plan && !same(cand, item.pos);
      const final = ok ? cand : item.pos;
      if (ok) for (const mv of plan) mv.item.pos = mv.pos;
      if (!ok) preview([]);
      previewed = [];

      if (mode === 'move') {
        const from = el.getBoundingClientRect();
        el.style.transform = '';
        Dashboard.place(el, final);
        const to = el.getBoundingClientRect();
        el.animate([
          { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(1.02)` },
          { transform: 'none' },
        ], { duration: DURATION, easing: EASE });
      } else {
        const from = el.getBoundingClientRect();
        el.style.width = '';
        el.style.height = '';
        Dashboard.place(el, final);
        const to = el.getBoundingClientRect();
        el.animate([
          { width: `${from.width}px`, height: `${from.height}px` },
          { width: `${to.width}px`, height: `${to.height}px` },
        ], { duration: DURATION, easing: EASE });
      }
      item.pos = { ...final };
      if (ok) save();
    };

    // Listen on the window so fast drags never "lose" the widget.
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  // ---- Saving ----
  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try {
        await window.dashboard.saveConfig({ widgets: items.map((i) => ({ index: i.index, position: i.pos })) });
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
    }, 1800);
  }

  // ---- Edit mode on/off ----
  function setEditing(on) {
    editing = on;
    document.body.classList.toggle('editing', on);
    toggleBtn.querySelector('span').textContent = on ? 'Done' : 'Arrange';
    hint.classList.toggle('show', on);
  }

  function init(opts) {
    ({ grid, items } = opts);
    cols = opts.columns;
    rows = opts.rows;
    toggleBtn = document.getElementById('edit-toggle');
    toast = document.getElementById('toast');

    guides = document.createElement('div');
    guides.className = 'lx-guides';
    guides.style.gridTemplateColumns = grid.style.gridTemplateColumns;
    guides.style.gridTemplateRows = grid.style.gridTemplateRows;
    guides.innerHTML = '<div></div>'.repeat(cols * rows);
    document.body.appendChild(guides);

    ghost = document.createElement('div');
    ghost.className = 'lx-ghost';
    ghost.hidden = true;
    grid.appendChild(ghost);

    hint = document.createElement('div');
    hint.className = 'lx-hint';
    hint.innerHTML = 'Drag a widget to move it · drag its corner to resize · <b>E</b> or <b>Esc</b> when done';
    document.body.appendChild(hint);

    toggleBtn.onclick = () => setEditing(!editing);
    document.addEventListener('keydown', (e) => {
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.key === 'e' || e.key === 'E') setEditing(!editing);
      else if (e.key === 'Escape' && editing) setEditing(false);
    });

    // The Arrange button only appears while the mouse is moving, so the TV stays clean.
    let idle = null;
    document.addEventListener('pointermove', () => {
      document.body.classList.add('mouse-active');
      clearTimeout(idle);
      idle = setTimeout(() => document.body.classList.remove('mouse-active'), 2500);
    });
  }

  // Adds the resize handle and drag behavior to a widget on screen.
  function attach(item) {
    const handle = document.createElement('div');
    handle.className = 'lx-resize';
    handle.title = 'Drag to resize';
    item.el.appendChild(handle);
    item.el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.lx-resize')) return;
      startDrag(e, item, 'move');
    });
    handle.addEventListener('pointerdown', (e) => { e.stopPropagation(); startDrag(e, item, 'resize'); });
  }

  // Change the grid size (from the settings menu). Returns false if a widget would no longer fit.
  function setGrid(c, r) {
    if (items.some((i) => i.pos.col + i.pos.colSpan - 1 > c || i.pos.row + i.pos.rowSpan - 1 > r)) return false;
    const before = items.map((i) => i.el.getBoundingClientRect());
    cols = c; rows = r;
    for (const t of [grid, guides]) {
      t.style.gridTemplateColumns = `repeat(${c}, minmax(0, 1fr))`;
      t.style.gridTemplateRows = `repeat(${r}, minmax(0, 1fr))`;
    }
    guides.innerHTML = '<div></div>'.repeat(c * r);
    items.forEach((i, n) => {
      const a = i.el.getBoundingClientRect();
      const b = before[n];
      i.el.animate([
        { transform: `translate(${b.left - a.left}px, ${b.top - a.top}px) scale(${b.width / a.width}, ${b.height / a.height})`, transformOrigin: 'top left' },
        { transform: 'none', transformOrigin: 'top left' },
      ], { duration: DURATION, easing: EASE });
    });
    return true;
  }

  return { init, attach, findFreeSpot, setGrid, size: () => ({ cols, rows }), setEditing: (on) => setEditing(on), isEditing: () => editing, toast: (t, bad) => showToast(t, bad) };
})();
