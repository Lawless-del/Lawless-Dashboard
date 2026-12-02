// Builds the grid from config.json and keeps each widget refreshed.
(async function () {
  const D = window.Dashboard;
  const cfg = await window.dashboard.getConfig();
  console.log(`Config file: ${cfg.configPath}`);
  window.dashboard.onConfigChanged(() => location.reload());

  // Theme and scale
  const root = document.documentElement.style;
  const disp = cfg.display || {};
  root.setProperty('--scale', disp.scale || 1);
  if (disp.accent) root.setProperty('--accent', disp.accent);
  if (disp.background) root.setProperty('--bg', disp.background);
  if (disp.theme === 'light') document.body.classList.add('theme-light');

  const banner = document.getElementById('banner');
  if (cfg.configError) { banner.textContent = cfg.configError; banner.hidden = false; }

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
  grid.style.gridTemplateColumns = `repeat(${g.columns}, minmax(0, 1fr))`;
  grid.style.gridTemplateRows = `repeat(${g.rows}, minmax(0, 1fr))`;
  if (g.gap != null) root.setProperty('--gap', `${g.gap}px`);

  for (const w of cfg.widgets || []) {
    if (w.enabled === false) continue;
    const def = D.widgets[w.type];
    const el = document.createElement('section');
    el.className = `widget ${w.type}`;
    const p = w.position || {};
    if (p.col) el.style.gridColumn = `${p.col} / span ${p.colSpan || 1}`;
    if (p.row) el.style.gridRow = `${p.row} / span ${p.rowSpan || 1}`;
    const title = w.title ?? w.options?.title ?? def?.title ?? w.type;
    el.innerHTML = `${title ? `<h2><span>${D.esc(title)}</span><span class="sub"></span></h2>` : ''}<div class="body"></div>`;
    grid.appendChild(el);
    const body = el.querySelector('.body');

    if (!def) {
      body.innerHTML = `<div class="status error">No widget named "${D.esc(w.type)}".<br>Check renderer/widgets.</div>`;
      continue;
    }

    const ctx = {
      options: w.options || {},
      el,
      setSubtitle: (t) => { const s = el.querySelector('h2 .sub'); if (s) s.textContent = t || ''; },
      refresh: null,
    };

    if (def.mount) def.mount(body, ctx);
    if (!def.source) continue;

    if (!def.mount) body.innerHTML = '<div class="status">Loading…</div>';
    let hasData = false;
    const refresh = async () => {
      try {
        const data = await window.dashboard.getData(def.source, ctx.options);
        def.render(body, data, ctx);
        hasData = true;
        el.querySelector('.stale')?.remove();
      } catch (err) {
        const msg = String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
        console.error(`[${w.type}]`, msg);
        if (!hasData && !def.mount) body.innerHTML = `<div class="status error">${D.esc(msg)}</div>`;
        else if (!el.querySelector('.stale')) {
          // Keep showing the last good data, with a small dot to show it's out of date.
          const dot = document.createElement('div');
          dot.className = 'stale'; dot.title = msg; el.appendChild(dot);
        }
      }
    };
    ctx.refresh = refresh;
    refresh();
    setInterval(refresh, 1000 * (w.refreshSeconds || def.refreshSeconds || 300));
  }
})();
