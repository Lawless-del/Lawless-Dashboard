// Home Assistant: lights, thermostat, doors, locks and other entities you pick.
// Connect in Settings › Home Assistant (address + long-lived access token); pick entities under Widgets › Home › Options.
// Tap a light, switch or fan to toggle it; use − and + to change the thermostat. Locks and doors are shown only.
Dashboard.register('homeassistant', {
  title: 'Home',
  source: 'homeassistant',
  refreshSeconds: 10,
  defaultSize: [2, 1],
  defaults: {},
  mount(body, ctx) {
    body.innerHTML = '<div class="ha-wrap"></div><div data-status></div>';
    // pending: what you just asked for, keyed by entity id ({ state } or { target }, plus when to give up).
    // Home Assistant often reports the old value for a few seconds after a change, so until it catches up
    // the tile keeps showing what you set instead of flicking back.
    const st = { d: null, pending: new Map(), timers: [] };
    ctx._ha = st;
    let seq = 0;
    const fetchAndRender = async (action, tile) => {
      const my = ++seq;
      try {
        const d = await window.dashboard.getData('homeassistant', { ...ctx.options, action });
        if (my === seq) Dashboard.widgets.homeassistant.render(body, d, ctx); // skip answers overtaken by a newer tap
      } catch (err) {
        if (!action) return;
        if (tile) st.pending.delete(tile.dataset.id);
        tile?.classList.remove('busy');
        window.LayoutEditor.toast(String(err.message).replace(/^.*?Error: /, ''), true);
        if (st.d) Dashboard.widgets.homeassistant.render(body, st.d, ctx);
      }
    };
    const run = (action, tile) => {
      tile?.classList.add('busy');
      fetchAndRender(action, tile);
      // Check back shortly so the real state shows as soon as the device reports it.
      st.timers.forEach(clearTimeout);
      st.timers = [2500, 6000, 12000].map((ms) => setTimeout(() => fetchAndRender(), ms));
    };
    body.addEventListener('click', (e) => {
      if (document.body.classList.contains('editing')) return;
      const step = e.target.closest('[data-temp]');
      if (step) {
        const tile = step.closest('[data-id]');
        const ent = st.d?.entities.find((x) => x.id === tile.dataset.id);
        if (!ent || ent.target == null) return;
        const temperature = Math.round((ent.target + Number(step.dataset.temp) * ent.step) * 10) / 10;
        tile.querySelector('.ha-target b').textContent = temperature;
        ent.target = temperature;
        const raw = st.raw?.entities.find((x) => x.id === ent.id);
        st.pending.set(ent.id, { target: temperature, base: raw?.updated, until: Date.now() + 20000 });
        clearTimeout(st.tempTimer); // wait for the last tap before sending
        st.tempTimer = setTimeout(() => run({ entity: ent.id, temperature }, tile), 700);
        return;
      }
      const tile = e.target.closest('.ha-tile.can-toggle');
      if (tile) {
        const turn = tile.classList.contains('on') ? 'off' : 'on';
        tile.classList.toggle('on', turn === 'on'); // show the change right away
        const label = tile.querySelector('.ha-state');
        if (label) label.textContent = turn === 'on' ? 'On' : 'Off';
        const raw = st.raw?.entities.find((x) => x.id === tile.dataset.id);
        st.pending.set(tile.dataset.id, { state: turn, base: raw?.changed, until: Date.now() + 15000 });
        run({ entity: tile.dataset.id, turn }, tile);
      }
    });
    ctx.onCleanup(() => { clearTimeout(st.tempTimer); st.timers.forEach(clearTimeout); });
  },
  render(body, d, ctx) {
    const { esc } = Dashboard;
    const st = ctx._ha;
    // Keep showing what you just set until Home Assistant reports it (or gives up after a few seconds).
    // It only counts as reported once the entity has actually changed since the tap, so a quick on-then-off
    // isn't mistaken for done while Home Assistant still shows the old "off" from before the first tap.
    st.raw = d;
    if (st.pending.size && d.entities) {
      d = { ...d, entities: d.entities.map((e) => {
        const p = st.pending.get(e.id);
        if (!p) return e;
        const done = p.state != null
          ? e.state === p.state && e.changed !== p.base
          : e.target != null && Math.abs(e.target - p.target) < 0.01 && e.updated !== p.base;
        if (done || Date.now() > p.until || e.state === 'unavailable') { st.pending.delete(e.id); return e; }
        return p.state != null ? { ...e, state: p.state } : { ...e, target: p.target };
      }) };
    }
    st.d = d;
    const wrap = body.querySelector('.ha-wrap');
    const status = body.querySelector('[data-status]');
    if (d.notConfigured) {
      wrap.innerHTML = '';
      ctx.setSubtitle('');
      status.innerHTML = '<div class="status">Home Assistant isn\'t connected yet.<br>Open Settings (S) › Home Assistant to add your address and access token.</div>';
      return;
    }
    status.innerHTML = d.entities.length ? '' : '<div class="status">No lights, thermostats or doors found.<br>Pick entities in Settings › Widgets › Home › Options.</div>';
    ctx.setSubtitle(d.name || '');

    const TOGGLE = ['light', 'switch', 'fan', 'input_boolean'];
    const cap = (s) => String(s || '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
    const ICON = {
      light: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
      switch: '<rect x="7" y="3" width="10" height="18" rx="3"/><circle cx="12" cy="8.5" r="2"/>',
      input_boolean: '<rect x="3" y="8" width="18" height="8" rx="4"/><circle cx="16" cy="12" r="2.2"/>',
      fan: '<path d="M12 12c0-4 1-8 4-8s3 4-4 8zM12 12c4 0 8 1 8 4s-4 3-8-4zM12 12c0 4-1 8-4 8s-3-4 4-8zM12 12c-4 0-8-1-8-4s4-3 8 4z"/>',
      climate: '<path d="M10 14V5a2 2 0 1 1 4 0v9a4 4 0 1 1-4 0z"/><path d="M12 10v6"/>',
      lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
      unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>',
      door: '<path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M4 21h16"/><circle cx="15" cy="12" r=".9"/>',
      garage: '<path d="M3 21V9l9-6 9 6v12"/><path d="M7 21v-9h10v9M7 15h10M7 18h10"/>',
      window: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M12 3v18M4 12h16"/>',
      motion: '<circle cx="12" cy="5" r="2"/><path d="m9 21 2-6 3 2v4M8 11l3-3 3 2 3 1M11 8l-1 5"/>',
      sensor: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
      person: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
      alarm: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
      media: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8"/>',
      dot: '<circle cx="12" cy="12" r="4"/>',
    };
    const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[k] || ICON.dot}</svg>`;

    // Icon, state text, and whether it's "on" (lit) or needs attention (open door, unlocked).
    const describe = (e) => {
      const s = e.state;
      if (s === 'unavailable' || s === 'unknown') return { ic: ICON[e.domain] ? e.domain : 'dot', text: 'Unavailable', off: true };
      switch (e.domain) {
        case 'light': case 'switch': case 'fan': case 'input_boolean':
          return { ic: e.domain, text: s === 'on' ? (e.brightness != null ? `On · ${e.brightness}%` : 'On') : 'Off', on: s === 'on' };
        case 'lock':
          return { ic: s === 'locked' ? 'lock' : 'unlock', text: cap(s), alert: s !== 'locked' };
        case 'cover':
          return { ic: e.deviceClass === 'garage' ? 'garage' : e.deviceClass === 'window' ? 'window' : 'door', text: cap(s), alert: s !== 'closed' };
        case 'binary_sensor': {
          const dc = e.deviceClass;
          if (['door', 'garage_door', 'window', 'opening'].includes(dc)) {
            return { ic: dc === 'garage_door' ? 'garage' : dc === 'window' ? 'window' : 'door', text: s === 'on' ? 'Open' : 'Closed', alert: s === 'on' };
          }
          if (dc === 'motion' || dc === 'occupancy' || dc === 'presence') return { ic: 'motion', text: s === 'on' ? 'Detected' : 'Clear', on: s === 'on' };
          return { ic: 'sensor', text: s === 'on' ? 'On' : 'Off', on: s === 'on' };
        }
        case 'sensor': return { ic: 'sensor', text: `${isNaN(Number(s)) ? cap(s) : Math.round(Number(s) * 10) / 10}${e.unit ? ` ${e.unit}` : ''}` };
        case 'person': return { ic: 'person', text: s === 'home' ? 'Home' : s === 'not_home' ? 'Away' : cap(s), on: s === 'home' };
        case 'alarm_control_panel': return { ic: 'alarm', text: cap(s), on: s.startsWith('armed'), alert: s === 'triggered' };
        case 'media_player': return { ic: 'media', text: cap(s), on: s === 'playing' };
        default: return { ic: 'dot', text: cap(s) };
      }
    };

    const tiles = d.entities.map((e) => {
      if (e.domain === 'climate') {
        const unit = d.tempUnit || '';
        const target = e.target != null
          ? `<span class="ha-target"><button data-temp="-1" title="Cooler">−</button><b>${esc(e.target)}</b><button data-temp="1" title="Warmer">+</button></span>`
          : e.targetLow != null ? `<span class="ha-target"><b>${esc(e.targetLow)}–${esc(e.targetHigh)}</b></span>` : '';
        const act = e.action && e.action !== 'idle' && e.action !== 'off' ? e.action : '';
        return `<div class="ha-tile ha-climate ${act ? `act-${esc(act)}` : ''}" data-id="${esc(e.id)}">
          <span class="ha-ic">${icon('climate')}</span>
          <span class="ha-name">${esc(e.name)}</span>
          <span class="ha-now">${e.current != null ? `${esc(Math.round(e.current))}<small>${esc(unit)}</small>` : '–'}</span>
          <span class="ha-mode">${esc(cap(act || e.state))}${target ? ' · set' : ''}</span>${target}
        </div>`;
      }
      const x = describe(e);
      const can = TOGGLE.includes(e.domain) && !x.off;
      return `<div class="ha-tile${x.on ? ' on' : ''}${x.alert ? ' alert' : ''}${x.off ? ' unavail' : ''}${can ? ' can-toggle' : ''}" data-id="${esc(e.id)}" ${can ? 'role="button"' : ''}>
        <span class="ha-ic">${icon(x.ic)}</span>
        <span class="ha-name">${esc(e.name)}</span>
        <span class="ha-state">${esc(x.text)}</span>
      </div>`;
    }).join('');
    wrap.innerHTML = `<div class="as-view"><div class="as-track"><div class="ha-grid">${tiles}</div></div></div>`;
    Dashboard.autoScroll(wrap, ctx);
  },
});
