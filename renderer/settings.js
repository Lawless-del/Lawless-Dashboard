// Settings menu: turn widgets on and off, pick a color theme, change text size.
// Open it with the gear button (move the mouse to show it) or press S. Changes save to config.json.
window.Settings = (() => {
  const D = window.Dashboard;
  let panel, open = false, saveTimer = null, pendingDisplay = {};

  const NAMES = { clock: 'Clock', weather: 'Weather', stocks: 'Markets', lofi: 'Lofi Radio', worldradio: 'World Radio', solarwinds: 'Ticket Queue', flights: 'Flight Radar', sky: 'Space & Sky' };
  const widgetName = (w) => w.title || w.options?.title || D.widgets[w.type]?.title || NAMES[w.type] || w.type;

  function saveDisplay(changes) {
    Object.assign(pendingDisplay, changes);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const display = pendingDisplay;
      pendingDisplay = {};
      try { await window.dashboard.saveConfig({ display }); } catch (e) { window.LayoutEditor.toast(`Couldn't save: ${e.message}`, true); }
    }, 400);
  }

  function updateDisplay(changes) {
    const { cfg, applyDisplay } = window.App;
    for (const [k, v] of Object.entries(changes)) {
      if (v == null) delete cfg.display[k]; else cfg.display[k] = v;
    }
    applyDisplay(cfg.display);
    saveDisplay(changes);
    render();
  }

  async function toggleWidget(index, on) {
    const { cfg, items, mountWidget, unmountWidget } = window.App;
    const w = cfg.widgets[index];
    if (on) {
      const spot = window.LayoutEditor.findFreeSpot(D.toFine(w.position));
      if (!spot) {
        window.LayoutEditor.toast(`No free space for ${widgetName(w)}. Turn something off or shrink a widget first.`, true);
        render();
        return;
      }
      w.position = D.toCoarse(spot);
      delete w.enabled;
      mountWidget(index, { animate: false });
      await window.dashboard.saveConfig({ widgets: [{ index, enabled: true, position: w.position }] });
      window.LayoutEditor.toast(`${widgetName(w)} on`);
    } else {
      w.enabled = false;
      unmountWidget(index);
      await window.dashboard.saveConfig({ widgets: [{ index, enabled: false }] });
      window.LayoutEditor.toast(`${widgetName(w)} off`);
    }
    render();
    return items;
  }

  // Widget types that exist in renderer/widgets but aren't in config.json yet.
  function availableTypes() {
    const used = new Set(window.App.cfg.widgets.map((w) => w.type));
    return Object.keys(D.widgets).filter((t) => !used.has(t));
  }

  async function addWidget(type) {
    const { cfg, mountWidget } = window.App;
    const def = D.widgets[type];
    const [colSpan, rowSpan] = def.defaultSize || [2, 1];
    const spot = window.LayoutEditor.findFreeSpot(D.toFine({ col: 1, row: 1, colSpan, rowSpan }));
    if (!spot) {
      window.LayoutEditor.toast('No free space. Turn a widget off, shrink one, or add a row under Display.', true);
      render();
      return;
    }
    // New location-based widgets use the weather widget's place, if there is one.
    const weather = cfg.widgets.find((w) => w.type === 'weather')?.options || {};
    const options = { ...(def.defaults || {}) };
    for (const k of ['location', 'latitude', 'longitude', 'units']) if (weather[k] != null && options[k] == null) options[k] = weather[k];
    try {
      const position = D.toCoarse(spot);
      const { added } = await window.dashboard.saveConfig({ add: { type, options, position } });
      cfg.widgets[added] = { type, position, options };
      mountWidget(added, { animate: false });
      window.LayoutEditor.toast(`${NAMES[type] || def.title || type} added`);
    } catch (e) {
      window.LayoutEditor.toast(`Couldn't add widget: ${e.message}`, true);
    }
    render();
  }

  function setGrid(dc, dr) {
    const { cfg } = window.App;
    const { cols, rows } = window.LayoutEditor.size();
    const c = Math.min(12, Math.max(1, cols + dc));
    const r = Math.min(8, Math.max(1, rows + dr));
    if (c === cols && r === rows) return;
    if (!window.LayoutEditor.setGrid(c, r)) {
      window.LayoutEditor.toast('A widget is in the way. Move or shrink it first.', true);
      return;
    }
    cfg.grid = { ...(cfg.grid || {}), columns: c, rows: r };
    window.dashboard.saveConfig({ grid: { columns: c, rows: r } });
    render();
  }

  function render() {
    if (!panel) return;
    const { cfg, items } = window.App;
    const disp = cfg.display;
    const presets = window.Themes.presets;
    const custom = !!(disp.accent || disp.accent2);
    const activePreset = custom ? null : (disp.preset || 'midnight');
    const style = getComputedStyle(document.documentElement);
    const curAccent = disp.accent || presets[activePreset]?.accent || style.getPropertyValue('--accent').trim();
    const curAccent2 = disp.accent2 || presets[activePreset]?.accent2 || style.getPropertyValue('--accent-2').trim();
    const scalePct = Math.round((disp.scale || 1) * 100);

    panel.querySelector('.st-widgets').innerHTML = cfg.widgets.map((w, i) => {
      const on = items.some((it) => it.index === i);
      return `<label class="st-row">
        <span class="st-ico">${D.icons[D.widgets[w.type]?.icon || w.type] || ''}</span>
        <span class="st-name">${D.esc(widgetName(w))}</span>
        <input type="checkbox" class="st-switch" data-widget="${i}" ${on ? 'checked' : ''}>
      </label>`;
    }).join('') + availableTypes().map((type) => `<label class="st-row">
        <span class="st-ico">${D.icons[D.widgets[type]?.icon || type] || ''}</span>
        <span class="st-name">${D.esc(NAMES[type] || D.widgets[type]?.title || type)} <span class="st-new">New</span></span>
        <input type="checkbox" class="st-switch" data-add="${D.esc(type)}">
      </label>`).join('');
    const { cols, rows } = window.LayoutEditor.size();
    panel.querySelector('.st-cols').textContent = cols;
    panel.querySelector('.st-rows').textContent = rows;
    const snap = window.LayoutEditor.snap();
    panel.querySelectorAll('[data-snap]').forEach((b) => b.classList.toggle('on', Number(b.dataset.snap) === snap));

    panel.querySelector('.st-themes').innerHTML = Object.entries(presets).map(([key, t]) => `
      <button class="st-theme${key === activePreset ? ' on' : ''}" data-preset="${key}" title="${D.esc(t.name)}"
        style="--sw-a:${t.accent};--sw-b:${t.accent2};--sw-bg:${t.background}">
        <span class="sw"></span><span class="nm">${D.esc(t.name)}</span>
      </button>`).join('');

    panel.querySelector('[data-k="accent"]').value = toHex(curAccent);
    panel.querySelector('[data-k="accent2"]').value = toHex(curAccent2);
    panel.querySelector('.st-custom').classList.toggle('on', custom);
    panel.querySelector('[data-k="scale"]').value = scalePct;
    panel.querySelector('.st-scale-val').textContent = `${scalePct}%`;
    panel.querySelector('[data-k="animatedBackground"]').checked = disp.animatedBackground !== false;
  }

  function toHex(c) {
    if (/^#[0-9a-f]{6}$/i.test(c)) return c;
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.fillStyle = c || '#000';
    return ctx.fillStyle.startsWith('#') ? ctx.fillStyle : '#6ee7ff';
  }

  function setOpen(on) {
    open = on;
    if (on && window.LayoutEditor.isEditing()) window.LayoutEditor.setEditing(false);
    document.body.classList.toggle('settings-open', on);
    if (on) render();
  }

  function init() {
    panel = document.createElement('aside');
    panel.className = 'settings';
    panel.innerHTML = `
      <header><h3>Settings</h3><button class="st-close" title="Close (Esc)">✕</button></header>
      <div class="st-scroll">
        <section><h4>Widgets</h4><div class="st-widgets"></div></section>
        <section><h4>Theme</h4><div class="st-themes"></div>
          <div class="st-custom">
            <label>Accent <input type="color" data-k="accent"></label>
            <label>Second accent <input type="color" data-k="accent2"></label>
            <button class="st-reset" title="Go back to the theme's own colors">Reset</button>
          </div>
        </section>
        <section><h4>Display</h4>
          <label class="st-row"><span class="st-name">Text size</span><span class="st-scale-val muted"></span></label>
          <input type="range" min="70" max="170" step="5" data-k="scale" class="st-range">
          <div class="st-row"><span class="st-name">Grid columns</span>
            <span class="st-step"><button data-grid="-1,0">−</button><b class="st-cols"></b><button data-grid="1,0">+</button></span></div>
          <div class="st-row"><span class="st-name">Grid rows</span>
            <span class="st-step"><button data-grid="0,-1">−</button><b class="st-rows"></b><button data-grid="0,1">+</button></span></div>
          <div class="st-row"><span class="st-name">Snap to</span>
            <span class="st-seg">${[[1, 'Whole'], [2, '½'], [4, '¼'], [8, '⅛']].map(([n, l]) => `<button data-snap="${n}">${l}</button>`).join('')}</span></div>
          <label class="st-row"><span class="st-name">Moving background</span><input type="checkbox" class="st-switch" data-k="animatedBackground"></label>
        </section>
      </div>
      <footer>
        <button class="st-arrange">Arrange widgets</button>
        <button class="st-file ghost">Open config file</button>
      </footer>`;
    document.body.appendChild(panel);
    const scrim = document.createElement('div');
    scrim.className = 'settings-scrim';
    scrim.onclick = () => setOpen(false);
    document.body.appendChild(scrim);

    panel.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.widget != null) toggleWidget(Number(t.dataset.widget), t.checked);
      else if (t.dataset.add) addWidget(t.dataset.add);
      else if (t.dataset.k === 'animatedBackground') updateDisplay({ animatedBackground: t.checked ? null : false });
    });
    panel.addEventListener('input', (e) => {
      const t = e.target;
      if (t.dataset.k === 'scale') {
        const v = Number(t.value) / 100;
        window.App.cfg.display.scale = v;
        window.App.applyDisplay(window.App.cfg.display);
        panel.querySelector('.st-scale-val').textContent = `${t.value}%`;
        saveDisplay({ scale: v });
      } else if (t.dataset.k === 'accent' || t.dataset.k === 'accent2') {
        const { cfg, applyDisplay } = window.App;
        cfg.display[t.dataset.k] = t.value;
        applyDisplay(cfg.display);
        panel.querySelector('.st-custom').classList.add('on');
        panel.querySelectorAll('.st-theme').forEach((b) => b.classList.remove('on'));
        saveDisplay({ [t.dataset.k]: t.value });
      }
    });
    panel.addEventListener('click', (e) => {
      const preset = e.target.closest('[data-preset]');
      const gridBtn = e.target.closest('[data-grid]');
      const snapBtn = e.target.closest('[data-snap]');
      if (snapBtn) {
        const n = Number(snapBtn.dataset.snap);
        window.LayoutEditor.setSnap(n);
        window.App.cfg.grid = { ...(window.App.cfg.grid || {}), snap: n };
        window.dashboard.saveConfig({ grid: { snap: n } });
        render();
      } else if (gridBtn) {
        const [dc, dr] = gridBtn.dataset.grid.split(',').map(Number);
        setGrid(dc, dr);
      } else if (preset) {
        const p = window.Themes.presets[preset.dataset.preset];
        updateDisplay({ preset: preset.dataset.preset, accent: null, accent2: null, background: null, theme: p.theme || null });
      } else if (e.target.closest('.st-reset')) {
        updateDisplay({ accent: null, accent2: null });
      } else if (e.target.closest('.st-close')) setOpen(false);
      else if (e.target.closest('.st-arrange')) { setOpen(false); window.LayoutEditor.setEditing(true); }
      else if (e.target.closest('.st-file')) window.dashboard.openConfigFile();
    });

    document.getElementById('settings-toggle').onclick = () => setOpen(!open);
    document.addEventListener('keydown', (e) => {
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'checkbox' && e.target.type !== 'range') return;
      if (e.key === 's' || e.key === 'S') setOpen(!open);
      else if (e.key === 'Escape' && open) setOpen(false);
    });
  }

  return { init, isOpen: () => open };
})();
