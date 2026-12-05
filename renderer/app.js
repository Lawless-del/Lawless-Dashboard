// Builds the grid from config.json, keeps each widget refreshed,
// and lets the settings menu turn widgets on and off without reloading.
(async function () {
  const D = window.Dashboard;
  const cfg = await window.dashboard.getConfig();
  console.log(`Config file: ${cfg.configPath}`);
  window.dashboard.onConfigChanged(() => location.reload());
  window.dashboard.onTodoChanged(() => window.dispatchEvent(new Event('todo-changed')));
  window.dashboard.onNotepadChanged((evt) => window.dispatchEvent(new CustomEvent('notepad-changed', { detail: evt })));

  const banner = document.getElementById('banner');
  if (cfg.configError) { banner.textContent = cfg.configError; banner.hidden = false; }

  // Colors, text size and background
  const THEMES = window.Themes;
  function applyDisplay(disp) {
    const root = document.documentElement.style;
    const preset = THEMES.presets[disp.preset] || null;
    let t = { ...(preset || {}), ...stripUndefined({ accent: disp.accent, accent2: disp.accent2, background: disp.background, theme: disp.theme }) };
    // A theme pack (holiday, season or live weather) covers the theme while it's on.
    const pack = window.Packs.resolve(disp, () => applyDisplay(cfg.display));
    if (pack) t = { accent: pack.accent, accent2: pack.accent2, accent3: pack.accent3, background: pack.background, theme: 'dark' };
    window.Packs.setEffect(pack ? pack.effects : [], t);
    document.body.dataset.themePack = pack ? pack.key : '';
    root.setProperty('--scale', disp.scale || 1);
    for (const [k, v] of [['--accent', t.accent], ['--accent-2', t.accent2], ['--accent-3', t.accent3], ['--bg', t.background]]) {
      if (v) root.setProperty(k, v); else root.removeProperty(k);
    }
    document.body.classList.toggle('theme-light', t.theme === 'light');
    document.body.classList.toggle('static-bg', disp.animatedBackground === false);
    // Low power mode: on, off ("full", the default), or auto (on while a laptop or tablet runs on battery).
    const perf = disp.performance === 'low' || disp.performance === 'auto' ? disp.performance : 'full';
    document.body.classList.toggle('low-power', perf === 'low' || (perf === 'auto' && onBattery));
    // Touch screen mode: on, off, or auto (on when the screen supports touch).
    const hasTouch = navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches;
    document.body.classList.toggle('touch', disp.touchMode === true || (disp.touchMode !== false && hasTouch));
    window.Night?.apply(disp.night);
  }
  // Battery state for the automatic low power mode (desktop PCs report "charging", so they stay on full).
  let onBattery = false;
  navigator.getBattery?.().then((b) => {
    const update = () => { const was = onBattery; onBattery = !b.charging; if (was !== onBattery) applyDisplay(cfg.display); };
    b.addEventListener('chargingchange', update);
    update();
  }).catch(() => {});
  function stripUndefined(o) { return Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== '')); }
  cfg.display = cfg.display || {};
  applyDisplay(cfg.display);
  // Packs change with the date, and the live theme with the time of day and the weather.
  setInterval(() => applyDisplay(cfg.display), 60 * 1000);

  // Load every script in renderer/widgets
  const files = await window.dashboard.listWidgets();
  await Promise.all(files.map((f) => new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = `widgets/${f}`;
    s.onload = s.onerror = resolve;
    document.head.appendChild(s);
  })));

  // Grid
  const g = cfg.grid || { columns: 4, rows: 3 };
  const grid = document.getElementById('grid');
  grid.style.gridTemplateColumns = `repeat(${g.columns * D.F}, minmax(0, 1fr))`;
  grid.style.gridTemplateRows = `repeat(${g.rows * D.F}, minmax(0, 1fr))`;
  if (g.gap != null) document.documentElement.style.setProperty('--gap', `${g.gap}px`);

  const items = []; // widgets on screen: { el, index, pos, cleanup }

  function mountWidget(index, { animate = true } = {}) {
    const w = cfg.widgets[index];
    const def = D.widgets[w.type];
    const el = document.createElement('section');
    el.className = `widget ${w.type}`;
    el.style.setProperty('--enter-delay', animate ? `${items.length * 70}ms` : '0ms');
    el.addEventListener('animationend', (e) => { if (e.animationName === 'enter') el.classList.add('entered'); });
    const pos = D.toFine(w.position);
    D.place(el, pos);
    const cleanup = [];
    const item = { el, index, pos, cleanup, type: w.type, ctx: null };
    items.push(item);

    const title = w.title ?? w.options?.title ?? def?.title ?? w.type;
    const icon = D.icons[def?.icon || w.type] || '';
    el.innerHTML = `${title ? `<h2><span class="ttl">${icon}<span>${D.esc(title)}</span></span><span class="sub"></span></h2>` : ''}<div class="body"></div>`;
    grid.appendChild(el);
    window.LayoutEditor.attach(item);
    const body = el.querySelector('.body');

    if (!def) {
      body.innerHTML = `<div class="status error">No widget named "${D.esc(w.type)}".<br>Check renderer/widgets.</div>`;
      return item;
    }

    const ctx = {
      options: w.options || {},
      el,
      setSubtitle: (t, html) => { const s = el.querySelector('h2 .sub'); if (s) s[html ? 'innerHTML' : 'textContent'] = t || ''; },
      refresh: null,
      onCleanup: (fn) => cleanup.push(fn), // widgets register timers, audio and key listeners here
    };
    item.ctx = ctx;

    if (def.mount) def.mount(body, ctx);
    if (!def.source) return item;

    if (!def.mount) body.innerHTML = '<div class="status"><div class="spinner"></div></div>';
    let hasData = false;
    const refresh = async () => {
      try {
        const data = await window.dashboard.getData(def.source, ctx.options);
        if (!el.isConnected) return;
        def.render(body, data, ctx);
        hasData = true;
        el.querySelector('.stale')?.remove();
      } catch (err) {
        const msg = String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
        console.error(`[${w.type}]`, msg);
        const slot = def.mount ? body.querySelector('[data-status]') : body;
        if (!hasData && slot) slot.innerHTML = `<div class="status error">${D.esc(msg)}</div>`;
        else if (!el.querySelector('.stale')) {
          // Keep showing the last good data, with a small dot to show it's out of date.
          const dot = document.createElement('div');
          dot.className = 'stale'; dot.title = msg; el.appendChild(dot);
        }
      }
    };
    ctx.refresh = refresh;
    refresh();
    const timer = setInterval(refresh, 1000 * (w.refreshSeconds || def.refreshSeconds || 300));
    cleanup.push(() => clearInterval(timer));
    return item;
  }

  function unmountWidget(index) {
    const i = items.findIndex((it) => it.index === index);
    if (i < 0) return;
    const [item] = items.splice(i, 1);
    item.cleanup.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
    const anim = item.el.animate(
      [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.92)' }],
      { duration: 260, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' },
    );
    anim.onfinish = () => item.el.remove();
  }

  window.LayoutEditor.init({ grid, columns: g.columns, rows: g.rows, snap: g.snap, items });
  cfg.widgets = cfg.widgets || [];
  cfg.widgets.forEach((w, index) => { if (w.enabled !== false) mountWidget(index); });

  // After the location or units change in Settings: drop each widget's own place and reload its data.
  const LOCATION_WIDGETS = ['weather', 'flights', 'sky', 'radar', 'gas'];
  function refreshLocationWidgets() {
    for (const w of cfg.widgets) {
      if (!LOCATION_WIDGETS.includes(w.type) || !w.options) continue;
      for (const k of ['location', 'latitude', 'longitude', 'label', 'units']) delete w.options[k];
    }
    for (const it of items) {
      if (!LOCATION_WIDGETS.includes(it.type) || !it.ctx?.refresh) continue;
      for (const k of ['location', 'latitude', 'longitude', 'label', 'units']) delete it.ctx.options[k];
      it.ctx.refresh();
    }
  }

  // Re-create a widget in place after its options change in Settings.
  function remountWidget(index) {
    const i = items.findIndex((it) => it.index === index);
    if (i < 0) return;
    const [item] = items.splice(i, 1);
    item.cleanup.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
    item.el.remove();
    const fresh = mountWidget(index, { animate: false });
    fresh.el.classList.add('entered');
  }

  window.App = { cfg, items, grid, columns: g.columns, rows: g.rows, mountWidget, unmountWidget, remountWidget, applyDisplay, refreshLocationWidgets };
  window.Settings.init();
  window.Night.init();
  window.Voice.init();
})();
