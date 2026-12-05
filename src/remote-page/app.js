// Phone remote page. Talks only to the dashboard that served it, with the key it got when pairing.
(() => {
  const KEY = 'lawless-remote-key';
  const $ = (s) => document.querySelector(s);
  let key = localStorage.getItem(KEY) || '';
  let state = null;
  let busy = false;

  const status = (t, bad) => { $('#status').textContent = t || ''; $('#status').classList.toggle('bad', !!bad); };

  async function api(path, body) {
    const res = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) { forget(); throw new Error('This phone is no longer paired.'); }
    if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
    return data;
  }

  function forget() { key = ''; localStorage.removeItem(KEY); show(); }

  function show() {
    $('#pair').hidden = !!key;
    $('#app').hidden = !key;
    if (key) load();
    else status('');
  }

  async function pair(pin) {
    $('#pair-msg').className = 'msg';
    $('#pair-msg').textContent = 'Pairing…';
    try {
      const r = await api('/api/pair', { pin: String(pin).replace(/\D/g, '') });
      key = r.key;
      localStorage.setItem(KEY, key);
      $('#pair-msg').textContent = '';
      show();
    } catch (e) {
      $('#pair-msg').textContent = e.message;
    }
  }

  async function load() {
    try {
      const s = await api('/api/state');
      if (s.loading) { status('Dashboard is loading…'); setTimeout(load, 2000); return; }
      state = s;
      status('Connected');
      render();
      if (!editing) await loadLists();
    } catch (e) {
      status(e.message.includes('fetch') ? "Can't reach the dashboard" : e.message, true);
    }
  }

  async function act(body) {
    if (busy) return;
    busy = true;
    try {
      await api('/api/action', body);
      setTimeout(load, body.kind === 'reload' ? 2500 : 600);
    } catch (e) {
      status(e.message, true);
    } finally {
      busy = false;
    }
  }

  function el(tag, props = {}, kids = []) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'text') n.textContent = v;
      else if (k === 'style') Object.assign(n.style, v);
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k.includes('-')) n.setAttribute(k, v);
      else n[k] = v;
    }
    kids.forEach((c) => n.appendChild(c));
    return n;
  }

  function fmt(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  function render() {
    const s = state;
    $('#night').checked = !!s.night.enabled;
    $('#night-hours').textContent = `${fmt(s.night.start)}–${fmt(s.night.end)}`;
    $('#scale-val').textContent = `${Math.round(s.scale * 100)}%`;
    $('#themes').replaceChildren(...s.themes.map((t) => el('button', {
      className: `theme${t.key === s.theme ? ' on' : ''}`,
      onclick: () => act({ kind: 'theme', preset: t.key }),
    }, [el('i', { style: { background: `linear-gradient(135deg, ${t.accent}, ${t.accent2})`, boxShadow: `inset 0 0 0 .5rem ${t.background}` } }), el('span', { text: t.name })])));
    document.querySelectorAll('#pack-mode [data-pack]').forEach((b) => b.classList.toggle('on', b.dataset.pack === s.pack));
    $('#pack-now').textContent = s.pack === 'off' ? 'Off: your theme is used all year.' : s.packNow ? `Now showing: ${s.packNow}` : 'No pack for today.';
    $('#packs').replaceChildren(...s.packs.map((t) => el('button', {
      className: `theme${t.key === s.pack ? ' on' : ''}`,
      title: t.dates,
      onclick: () => act({ kind: 'pack', value: s.pack === t.key ? 'auto' : t.key }),
    }, [el('i', { style: { background: `linear-gradient(135deg, ${t.accent}, ${t.accent2})`, boxShadow: `inset 0 0 0 .5rem ${t.background}` } }), el('span', { text: t.name })])));
    $('#widgets').replaceChildren(...s.widgets.map((w) => {
      const sw = el('input', { type: 'checkbox', className: 'switch', checked: w.on, onchange: (e) => act({ kind: 'widget', index: w.index, on: e.target.checked }) });
      return el('label', { className: 'row' }, [el('span', { text: w.name }), sw]);
    }));
  }

  // ---- Chores and to-do lists ----
  const LIST_KEY = 'lawless-remote-list';
  let lists = [];
  let list = null;
  let editing = null; // item id being edited
  const listMsg = (t) => { $('#list-msg').textContent = t || ''; };
  const REP_NEXT = { '': 'daily', daily: 'weekly', weekly: '' };
  const REP_LABEL = { '': 'Once', daily: '↻ Daily', weekly: '↻ Weekly' };

  async function loadLists() {
    try {
      const r = await api('/api/lists');
      lists = r.lists;
      let id = localStorage.getItem(LIST_KEY);
      if (!lists.some((l) => l.id === id)) id = lists[0]?.id || '';
      list = await api(`/api/list?id=${encodeURIComponent(id)}`);
      listMsg(r.haError ? `Home Assistant lists: ${r.haError}` : '');
    } catch (e) {
      listMsg(e.message);
    }
    drawList();
  }

  async function todo(body) {
    try {
      list = await api('/api/todo', { list: list?.id, ...body });
      if (body.op === 'createList' || body.op === 'deleteList' || body.op === 'renameList') {
        localStorage.setItem(LIST_KEY, list.id);
        await loadLists();
        return;
      }
      listMsg('');
    } catch (e) {
      listMsg(e.message);
    }
    drawList();
  }

  function drawList() {
    const local = list?.source === 'local';
    $('#list-tabs').replaceChildren(...lists.map((l) => el('button', {
      className: `tab${l.id === list?.id ? ' on' : ''}`,
      onclick: () => { localStorage.setItem(LIST_KEY, l.id); editing = null; loadLists(); },
    }, [document.createTextNode(l.name), ...(l.source === 'ha' ? [el('small', { text: 'HA' })] : [])])));
    $('#add-rep').hidden = !local;
    $('#rename-list').hidden = !local;
    $('#delete-list').hidden = !local || lists.filter((l) => l.source === 'local').length < 2;
    $('#clear-done').hidden = !list?.items.some((i) => i.done && !i.repeat);
    if (!list) { $('#items').replaceChildren(); return; }
    const items = [...list.items.filter((i) => !i.done), ...list.items.filter((i) => i.done)];
    if (!items.length) { $('#items').replaceChildren(el('li', { className: 'empty', text: 'Nothing here yet. Add something above.' })); return; }
    $('#items').replaceChildren(...items.map((i) => {
      const kids = [el('button', { className: 'check', 'aria-label': i.done ? 'Uncheck' : 'Check', onclick: () => { i.done = !i.done; drawList(); todo({ op: 'update', item: i.id, done: i.done }); } })];
      if (editing === i.id) {
        const input = el('input', { value: i.text, maxLength: 200, enterKeyHint: 'done' });
        const save = () => {
          if (editing !== i.id) return;
          editing = null;
          const t = input.value.trim();
          if (t && t !== i.text) todo({ op: 'update', item: i.id, text: t }); else drawList();
        };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } else if (e.key === 'Escape') { editing = null; drawList(); } });
        input.addEventListener('blur', save);
        kids.push(input);
        setTimeout(() => { input.focus(); input.setSelectionRange(input.value.length, input.value.length); });
      } else {
        kids.push(el('span', { className: 'text', text: i.text, onclick: () => { editing = i.id; drawList(); } }));
      }
      if (local) {
        const r = i.repeat || '';
        kids.push(el('button', { className: `rep${r ? ' set' : ''}`, text: REP_LABEL[r], onclick: () => todo({ op: 'update', item: i.id, repeat: REP_NEXT[r] || null }) }));
      }
      kids.push(el('button', { className: 'del', text: '×', 'aria-label': 'Remove', onclick: () => todo({ op: 'remove', item: i.id }) }));
      return el('li', { className: `item${i.done ? ' done' : ''}` }, kids);
    }));
  }

  $('#add-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('#add-text').value.trim();
    if (!text || !list) return;
    $('#add-text').value = '';
    const rep = $('#add-rep').value;
    todo({ op: 'add', text, ...(rep ? { repeat: rep } : {}) });
    $('#add-rep').value = '';
    $('#add-text').focus();
  });
  $('#clear-done').addEventListener('click', () => todo({ op: 'clearDone' }));
  let listMode = null;
  const openListForm = (mode) => {
    listMode = mode;
    $('#list-form').hidden = false;
    $('#list-name').value = mode === 'rename' ? list?.name || '' : '';
    $('#list-name').focus();
  };
  $('#new-list').addEventListener('click', () => openListForm('new'));
  $('#rename-list').addEventListener('click', () => openListForm('rename'));
  $('#list-cancel').addEventListener('click', () => { $('#list-form').hidden = true; });
  $('#list-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#list-name').value.trim();
    if (!name) return;
    $('#list-form').hidden = true;
    todo(listMode === 'rename' ? { op: 'renameList', name } : { op: 'createList', name });
  });
  let sure = 0;
  $('#delete-list').addEventListener('click', (e) => {
    if (Date.now() - sure > 4000) { sure = Date.now(); e.target.textContent = 'Tap again to delete'; setTimeout(() => { e.target.textContent = 'Delete list'; }, 4000); return; }
    sure = 0;
    todo({ op: 'deleteList' });
  });

  // ---- Notepad: draw here, and it shows up live on the dashboard ----
  // Each stroke goes to the dashboard a few points at a time while the finger moves.
  // Points are whole numbers from 0 to 1000 across the page (same as src/notepad.js).
  const NP_COLORS = { ink: '#f1f5fb', yellow: '#facc15', orange: '#fb923c', red: '#f87171', pink: '#f472b6', purple: '#a78bfa', blue: '#60a5fa', green: '#4ade80' };
  const NP_WIDTH = { 1: 4, 2: 9, 3: 18, 4: 34 };
  const np = { rev: 0, aspect: 1.6, strokes: [], W: 0, H: 0, dpr: 1 };
  const pen = { color: 'ink', size: 2 };
  const npCanvas = $('#np-canvas');
  const npG = npCanvas.getContext('2d');
  const npBase = document.createElement('canvas');
  const npBG = npBase.getContext('2d');
  let stroke = null; // the stroke under the finger: { id, color, size, pts, pending, pointer }
  const npQueue = [];
  let npSending = false;
  let npSeen = false; // the notepad is on screen (only then does it check for changes)
  const npMsg = (t) => { $('#np-msg').textContent = t || ''; };

  function drawStroke(g, s, W, H) {
    const p = s.pts;
    if (!p.length) return;
    const erase = s.color === 'erase';
    g.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
    g.strokeStyle = g.fillStyle = erase ? '#000' : NP_COLORS[s.color] || NP_COLORS.ink;
    const lw = Math.max(1, (NP_WIDTH[s.size] || 9) * (erase ? 2.5 : 1) * W / 1000);
    const X = (i) => p[i] * W / 1000;
    const Y = (i) => p[i + 1] * H / 1000;
    if (p.length === 2) { g.beginPath(); g.arc(X(0), Y(0), lw / 2, 0, Math.PI * 2); g.fill(); return; }
    g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(X(0), Y(0));
    for (let i = 2; i < p.length - 2; i += 2) g.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 2)) / 2, (Y(i) + Y(i + 2)) / 2);
    g.lineTo(X(p.length - 2), Y(p.length - 2));
    g.stroke();
  }

  function npRebuild() {
    npBG.globalCompositeOperation = 'source-over';
    npBG.clearRect(0, 0, npBase.width, npBase.height);
    for (const s of np.strokes) drawStroke(npBG, s, npBase.width, npBase.height);
    npPaint();
  }
  let npFrame = 0;
  function npPaint() {
    npFrame = 0;
    npG.globalCompositeOperation = 'source-over';
    npG.clearRect(0, 0, npCanvas.width, npCanvas.height);
    npG.drawImage(npBase, 0, 0);
    if (stroke) drawStroke(npG, stroke, npCanvas.width, npCanvas.height);
    $('#np-undo').disabled = !np.strokes.length && !stroke;
  }
  const npSoon = () => { if (!npFrame) npFrame = requestAnimationFrame(npPaint); };

  // Fit the page (the dashboard widget's shape) into the space it has.
  function npFit() {
    const area = $('#np-area');
    const full = $('#notepad').classList.contains('full');
    const aw = area.clientWidth;
    const ah = full ? area.clientHeight : Math.min(window.innerHeight * 0.62, aw / np.aspect);
    if (!aw || !ah) return;
    let w = aw, h = aw / np.aspect;
    if (h > ah) { h = ah; w = ah * np.aspect; }
    np.W = Math.round(w); np.H = Math.round(h);
    np.dpr = Math.min(3, window.devicePixelRatio || 1);
    Object.assign($('#np-pad').style, { width: `${np.W}px`, height: `${np.H}px` });
    for (const c of [npCanvas, npBase]) { c.width = Math.round(np.W * np.dpr); c.height = Math.round(np.H * np.dpr); }
    npRebuild();
  }

  async function npLoad() {
    if (stroke || npSending || npQueue.length) return; // wait until this stroke has gone through
    try {
      const p = await api(`/api/notepad?rev=${np.rev}`);
      if (p.same || stroke || npSending || npQueue.length) return;
      const reshape = Math.abs(p.aspect - np.aspect) > 0.001 || !np.W;
      Object.assign(np, { rev: p.rev, aspect: p.aspect, strokes: p.strokes });
      if (reshape) npFit(); else npRebuild();
      npMsg('');
    } catch (e) { npMsg(e.message); }
  }

  async function npChange(body) {
    const before = np.rev;
    const r = await api('/api/notepad', body);
    // Nobody else drew in between: keep the page we have instead of downloading it again.
    if (r.rev === before + 1) np.rev = r.rev;
    return r;
  }

  function npTake(s) {
    if (!s?.pending.length) return;
    for (let i = 0; i < s.pending.length; i += 600) npQueue.push({ op: 'draw', id: s.id, color: s.color, size: s.size, pts: s.pending.slice(i, i + 600) });
    s.pending = [];
  }
  async function npSend() {
    if (npSending) return;
    npSending = true;
    try {
      while (npQueue.length || stroke?.pending.length) {
        npTake(stroke);
        const c = npQueue.shift();
        try { await npChange(c); } catch (e) {
          npMsg(e.message);
          npQueue.length = 0;
          if (stroke) stroke.pending = [];
        }
      }
    } finally { npSending = false; }
  }

  const npAt = (e) => {
    const r = npCanvas.getBoundingClientRect();
    return [Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * 1000), Math.round(Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * 1000)];
  };
  function npAdd(p) {
    const last = stroke.pts.length ? [stroke.pts[stroke.pts.length - 2], stroke.pts[stroke.pts.length - 1]] : null;
    if (last && Math.abs(p[0] - last[0]) + Math.abs(p[1] - last[1]) < 3) return;
    stroke.pts.push(p[0], p[1]);
    stroke.pending.push(p[0], p[1]);
    npSoon();
  }
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
  npCanvas.addEventListener('pointerdown', (e) => {
    if (stroke) return;
    e.preventDefault();
    npCanvas.setPointerCapture(e.pointerId);
    stroke = { id: newId(), color: pen.color, size: pen.size, pts: [], pending: [], pointer: e.pointerId };
    npAdd(npAt(e));
    npSend();
  });
  npCanvas.addEventListener('pointermove', (e) => {
    if (!stroke || e.pointerId !== stroke.pointer) return;
    for (const ce of e.getCoalescedEvents?.() || [e]) npAdd(npAt(ce));
  });
  const npEnd = (e) => {
    if (!stroke || e.pointerId !== stroke.pointer) return;
    const s = stroke;
    npTake(s);
    stroke = null;
    np.strokes.push({ id: s.id, color: s.color, size: s.size, pts: s.pts });
    drawStroke(npBG, s, npBase.width, npBase.height);
    npPaint();
    npSend();
  };
  npCanvas.addEventListener('pointerup', npEnd);
  npCanvas.addEventListener('pointercancel', npEnd);
  setInterval(() => { if (stroke?.pending.length) npSend(); }, 50);

  function npTools() {
    document.querySelectorAll('#np-tools [data-color]').forEach((b) => b.classList.toggle('on', b.dataset.color === pen.color));
    $('#np-size i').style.setProperty('--d', `${0.3 + pen.size * 0.17}rem`);
  }
  $('#np-colors').replaceChildren(...Object.entries(NP_COLORS).map(([k, c]) => {
    const b = el('button', { className: 'np-tool np-color', 'aria-label': k, 'data-color': k, onclick: () => { pen.color = k; npTools(); } });
    b.style.setProperty('--c', c);
    return b;
  }));
  $('#np-erase').addEventListener('click', () => { pen.color = 'erase'; npTools(); });
  $('#np-size').addEventListener('click', () => { pen.size = pen.size % 4 + 1; npTools(); });
  $('#np-undo').addEventListener('click', async () => {
    try { await api('/api/notepad', { op: 'undo' }); } catch (e) { npMsg(e.message); }
    np.rev = -1;
    npLoad();
  });
  let npSure = 0;
  $('#np-clear').addEventListener('click', async (e) => {
    if (Date.now() - npSure > 4000) { npSure = Date.now(); e.target.textContent = 'Tap again to clear'; setTimeout(() => { e.target.textContent = 'Clear'; }, 4000); return; }
    npSure = 0;
    e.target.textContent = 'Clear';
    try { await api('/api/notepad', { op: 'clear' }); } catch (err) { npMsg(err.message); }
    np.rev = -1;
    npLoad();
  });
  // Full screen: the pad fills the phone. Turn the phone sideways for a wide widget.
  $('#np-big').addEventListener('click', () => {
    const full = $('#notepad').classList.toggle('full');
    $('#np-big').textContent = full ? 'Done' : 'Full screen';
    document.body.classList.toggle('np-open', full);
    npFit();
  });
  npTools();
  window.addEventListener('resize', () => { if (np.W) npFit(); });
  new IntersectionObserver(([en]) => { npSeen = en.isIntersecting; if (npSeen && key) npLoad(); }).observe($('#notepad'));
  // Drawings from the dashboard's screen or another phone show up here too.
  setInterval(() => { if (key && npSeen && !document.hidden) npLoad(); }, 1500);

  $('#pair-form').addEventListener('submit', (e) => { e.preventDefault(); pair($('#pin').value); });
  document.querySelectorAll('#pack-mode [data-pack]').forEach((b) => b.addEventListener('click', () => act({ kind: 'pack', value: b.dataset.pack })));
  $('#night').addEventListener('change', (e) => act({ kind: 'night', enabled: e.target.checked }));
  document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => act({ kind: b.dataset.act })));
  document.querySelectorAll('[data-scale]').forEach((b) => b.addEventListener('click', () => {
    if (!state) return;
    const v = Math.min(1.7, Math.max(0.7, Math.round((state.scale + Number(b.dataset.scale)) * 20) / 20));
    state.scale = v;
    $('#scale-val').textContent = `${Math.round(v * 100)}%`;
    act({ kind: 'scale', value: v });
  }));
  $('#unpair').addEventListener('click', async () => {
    try { await api('/api/unpair', {}); } catch { /* already gone */ }
    forget();
  });

  // Opened from the QR code: the PIN is in the #fragment (never sent over the network).
  const m = location.hash.match(/pin=(\d{6})/);
  if (m) {
    history.replaceState(null, '', location.pathname);
    if (!key) { $('#pin').value = m[1]; show(); pair(m[1]); return; }
  }
  show();
  setInterval(() => { if (key && !document.hidden) load(); }, 10000);
  document.addEventListener('visibilitychange', () => { if (key && !document.hidden) load(); });
})();
