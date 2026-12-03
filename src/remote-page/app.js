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
