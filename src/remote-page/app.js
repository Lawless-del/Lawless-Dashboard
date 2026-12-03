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
    $('#widgets').replaceChildren(...s.widgets.map((w) => {
      const sw = el('input', { type: 'checkbox', className: 'switch', checked: w.on, onchange: (e) => act({ kind: 'widget', index: w.index, on: e.target.checked }) });
      return el('label', { className: 'row' }, [el('span', { text: w.name }), sw]);
    }));
  }

  $('#pair-form').addEventListener('submit', (e) => { e.preventDefault(); pair($('#pin').value); });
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
