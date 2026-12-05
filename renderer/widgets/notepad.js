// Notepad: draw notes and doodles from the phone remote (or right on the screen) and they show up here live.
// The drawing is saved on this PC (notepad.json next to config.json). See src/notepad.js.
Dashboard.register('notepad', {
  title: 'Notepad',
  defaultSize: [2, 2],
  defaults: {},
  mount(body, ctx) {
    const P = window.NotepadInk;
    body.innerHTML = `<div class="np">
      <div class="np-pad"><canvas></canvas></div>
      <div class="np-hint"><span>Draw here, or open <b>Notepad</b> on the phone remote.</span></div>
      <div class="np-tools">
        ${P.PALETTE.map((c) => `<button class="np-color" data-color="${c}" style="--c:${P.cssColor(c)}" title="${c}"></button>`).join('')}
        <button class="np-erase" data-color="erase" title="Eraser"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m7 21-4-4L14 6l6 6-8 9z"/><path d="M7 21h13M9.5 10.5l6 6"/></svg></button>
        <button class="np-size" title="Pen size"><i></i></button>
        <button class="np-undo" title="Undo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg></button>
        <button class="np-clear" title="Clear">Clear</button>
      </div>
    </div><div data-status></div>`;
    const pad = body.querySelector('.np-pad');
    const canvas = pad.querySelector('canvas');
    const hint = body.querySelector('.np-hint');
    const tools = body.querySelector('.np-tools');
    const g = canvas.getContext('2d');
    const base = document.createElement('canvas'); // strokes that are finished, drawn once
    const bg = base.getContext('2d');

    const st = { aspect: 1.6, strokes: [], byId: new Map(), touched: new Map(), baked: 0, W: 0, H: 0, dpr: 1, ink: '', dirty: false };
    const mine = new Set(); // strokes drawn on this screen (their echoes from the main process are skipped)
    const pen = { color: 'ink', size: 2 };
    let drawing = null; // the stroke being drawn on this screen: { id, head, pending, last, pointer }
    const queue = []; // points waiting to go to the main process, in order
    const box = body.querySelector('.np');

    // ---- Drawing ----
    function rebuild() {
      st.ink = P.inkColor(body);
      bg.setTransform(1, 0, 0, 1, 0, 0);
      bg.clearRect(0, 0, base.width, base.height);
      st.baked = 0;
      bake();
      paint();
    }
    // Finished strokes go onto the base picture in order, so the screen only redraws the ones still moving.
    function bake() {
      const now = performance.now();
      while (st.baked < st.strokes.length) {
        const s = st.strokes[st.baked];
        if ((drawing?.id === s.id || now - (st.touched.get(s.id) || 0) < 900)) break;
        P.drawStroke(bg, s, st.W * st.dpr, st.H * st.dpr, st.ink);
        st.baked += 1;
      }
    }
    function paint() {
      st.dirty = false;
      g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.drawImage(base, 0, 0);
      for (let i = st.baked; i < st.strokes.length; i++) P.drawStroke(g, st.strokes[i], canvas.width, canvas.height, st.ink);
      hint.hidden = st.strokes.length > 0;
      tools.querySelector('.np-undo').disabled = !st.strokes.length;
      tools.querySelector('.np-clear').disabled = !st.strokes.length;
    }
    const frame = () => { if (!st.dirty) { st.dirty = true; requestAnimationFrame(() => { if (body.isConnected) paint(); }); } };

    // Fit the page into the widget, keeping its shape.
    function fit() {
      const bw = box.clientWidth, bh = box.clientHeight;
      if (!bw || !bh) return;
      let w = bw, h = bw / st.aspect;
      if (h > bh) { h = bh; w = bh * st.aspect; }
      st.W = Math.round(w); st.H = Math.round(h);
      st.dpr = Math.min(2, window.devicePixelRatio || 1);
      pad.style.width = `${st.W}px`;
      pad.style.height = `${st.H}px`;
      for (const c of [canvas, base]) { c.width = Math.round(st.W * st.dpr); c.height = Math.round(st.H * st.dpr); }
      rebuild();
    }

    function setPage(p) {
      st.aspect = p.aspect || 1.6;
      st.strokes = p.strokes.map((s) => ({ ...s, pts: [...s.pts] }));
      st.byId = new Map(st.strokes.map((s) => [s.id, s]));
      st.touched.clear();
      fit();
    }

    function addPoints(e) {
      let s = st.byId.get(e.id);
      if (!s) {
        s = { id: e.id, color: e.color, size: e.size, pts: [] };
        st.strokes.push(s);
        st.byId.set(e.id, s);
      }
      s.pts.push(...e.pts);
      st.touched.set(e.id, performance.now());
      if (st.strokes.indexOf(s) < st.baked) rebuild(); else frame();
    }

    // Tell the PC the widget's shape, so a blank page on the phone matches it.
    let shapeTimer = null;
    function sendShape() {
      clearTimeout(shapeTimer);
      shapeTimer = setTimeout(() => {
        const a = box.clientWidth / box.clientHeight;
        if (Number.isFinite(a) && a > 0 && !st.strokes.length) window.dashboard.notepadChange({ op: 'aspect', aspect: a }).catch(() => {});
      }, 600);
    }

    // ---- Live changes from the phone (or another notepad widget) ----
    let liveTimer = null;
    const onChanged = (ev) => {
      const e = ev.detail || {};
      if (e.type === 'page') { setPage(e); if (!e.strokes.length) sendShape(); return; }
      if (e.type !== 'draw' || mine.has(e.id)) return;
      addPoints(e);
      ctx.setSubtitle('✎ Drawing…');
      clearTimeout(liveTimer);
      liveTimer = setTimeout(() => ctx.setSubtitle(''), 1500);
    };
    window.addEventListener('notepad-changed', onChanged);

    // ---- Drawing on the screen (mouse or touch) ----
    let sending = false;
    // Move a stroke's new points into the queue, in pieces the main process accepts.
    function take(d) {
      if (!d?.pending.length) return;
      for (let i = 0; i < d.pending.length; i += 600) queue.push({ ...d.head, pts: d.pending.slice(i, i + 600) });
      d.pending = [];
    }
    async function send() {
      if (sending || !drawing?.pending.length && !queue.length) return;
      sending = true;
      try {
        while (queue.length || drawing?.pending.length) {
          take(drawing);
          const c = queue.shift();
          try { await window.dashboard.notepadChange({ op: 'draw', ...c }); } catch (err) {
            window.LayoutEditor.toast(String(err.message).replace(/^.*?Error: /, ''), true);
            queue.length = 0;
            if (drawing) drawing.pending = [];
          }
        }
      } finally { sending = false; }
    }
    const at = (e) => {
      const r = canvas.getBoundingClientRect();
      return [Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * 1000), Math.round(Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * 1000)];
    };
    function addLocal(p) {
      const d = drawing;
      if (d.last && Math.abs(p[0] - d.last[0]) + Math.abs(p[1] - d.last[1]) < 3) return;
      d.last = p;
      d.pending.push(p[0], p[1]);
      addPoints({ ...d.head, pts: p });
    }
    canvas.addEventListener('pointerdown', (e) => {
      if (window.LayoutEditor.isEditing() || document.body.classList.contains('night') || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      e.stopPropagation();
      canvas.setPointerCapture(e.pointerId);
      const id = P.newId();
      mine.add(id);
      drawing = { id, head: { id, color: pen.color, size: pen.size }, pending: [], last: null, pointer: e.pointerId };
      addLocal(at(e));
      send();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drawing || e.pointerId !== drawing.pointer) return;
      for (const ce of e.getCoalescedEvents?.() || [e]) addLocal(at(ce));
    });
    const end = (e) => {
      if (!drawing || e.pointerId !== drawing.pointer) return;
      take(drawing);
      drawing = null;
      send();
      setTimeout(() => { bake(); frame(); }, 950);
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    const flushTimer = setInterval(() => { if (drawing?.pending.length) send(); }, 40);

    // ---- Tools ----
    function drawTools() {
      tools.querySelectorAll('[data-color]').forEach((b) => b.classList.toggle('on', b.dataset.color === pen.color));
      tools.querySelector('.np-size i').style.setProperty('--d', `${0.25 + pen.size * 0.15}em`);
    }
    let sure = 0;
    tools.addEventListener('click', (e) => {
      if (window.LayoutEditor.isEditing()) return;
      const c = e.target.closest('[data-color]');
      if (c) { pen.color = c.dataset.color; drawTools(); return; }
      if (e.target.closest('.np-size')) { pen.size = pen.size % 4 + 1; drawTools(); return; }
      if (e.target.closest('.np-undo')) { window.dashboard.notepadChange({ op: 'undo' }).catch(() => {}); return; }
      const clr = e.target.closest('.np-clear');
      if (clr) {
        if (Date.now() - sure > 3000) { sure = Date.now(); clr.textContent = 'Sure?'; setTimeout(() => { clr.textContent = 'Clear'; }, 3000); return; }
        sure = 0;
        clr.textContent = 'Clear';
        window.dashboard.notepadChange({ op: 'clear' }).catch(() => {});
      }
    });
    drawTools();

    // Keep things tidy: finish strokes that stopped moving, and follow theme changes (the ink color).
    const tidy = setInterval(() => {
      if (P.inkColor(body) !== st.ink) { rebuild(); return; }
      if (st.baked < st.strokes.length) { const b = st.baked; bake(); if (st.baked !== b) frame(); }
    }, 500);
    const ro = new ResizeObserver(() => { fit(); sendShape(); });
    ro.observe(box);

    ctx.onCleanup(() => {
      window.removeEventListener('notepad-changed', onChanged);
      clearInterval(tidy); clearInterval(flushTimer); clearTimeout(shapeTimer); clearTimeout(liveTimer);
      ro.disconnect();
    });

    window.dashboard.notepadGet().then((p) => { setPage(p); if (!p.strokes.length) sendShape(); }).catch((err) => {
      body.querySelector('[data-status]').innerHTML = `<div class="status error">${Dashboard.esc(String(err.message).replace(/^.*?Error: /, ''))}</div>`;
    });
  },
});

// Shared stroke drawing for every notepad widget (the phone remote has its own copy in src/remote-page/app.js).
window.NotepadInk = window.NotepadInk || (() => {
  const COLORS = { yellow: '#facc15', orange: '#fb923c', red: '#f87171', pink: '#f472b6', purple: '#a78bfa', blue: '#60a5fa', green: '#4ade80' };
  const WIDTH = { 1: 4, 2: 9, 3: 18, 4: 34 }; // thousandths of the page width
  return {
    PALETTE: ['ink', ...Object.keys(COLORS)],
    cssColor: (c) => (c === 'ink' ? 'var(--text)' : COLORS[c]),
    inkColor: (el) => getComputedStyle(el).color || '#f1f5fb',
    newId: () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join(''),
    drawStroke(g, s, W, H, ink) {
      const p = s.pts;
      if (!p.length) return;
      const erase = s.color === 'erase';
      g.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
      g.strokeStyle = g.fillStyle = erase ? '#000' : s.color === 'ink' ? ink : COLORS[s.color] || ink;
      const lw = Math.max(1, (WIDTH[s.size] || 9) * (erase ? 2.5 : 1) * W / 1000);
      const X = (i) => p[i] * W / 1000;
      const Y = (i) => p[i + 1] * H / 1000;
      if (p.length === 2) {
        g.beginPath(); g.arc(X(0), Y(0), lw / 2, 0, Math.PI * 2); g.fill();
        return;
      }
      g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(X(0), Y(0));
      // Smooth curve through the midpoints, so fast strokes don't look jagged.
      for (let i = 2; i < p.length - 2; i += 2) g.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 2)) / 2, (Y(i) + Y(i + 2)) / 2);
      g.lineTo(X(p.length - 2), Y(p.length - 2));
      g.stroke();
    },
  };
})();
