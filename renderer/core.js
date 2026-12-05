// Widget registry and small helpers shared by every widget.
// A widget file calls Dashboard.register('name', { ... }) and nothing else is needed.
window.Dashboard = {
  widgets: {},
  register(type, def) { this.widgets[type] = def; },

  // The screen grid is split into eighths of a cell, so widgets can be sized finely.
  // config.json keeps positions in whole cells (fractions allowed, e.g. colSpan 2.5);
  // on screen everything is in eighths ("fine" units).
  F: 8,
  toFine(p) {
    const F = this.F;
    return {
      col: Math.round(((p?.col || 1) - 1) * F) + 1,
      row: Math.round(((p?.row || 1) - 1) * F) + 1,
      colSpan: Math.max(1, Math.round((p?.colSpan || 1) * F)),
      rowSpan: Math.max(1, Math.round((p?.rowSpan || 1) * F)),
    };
  },
  toCoarse(f) {
    const F = this.F;
    const r = (v) => Math.round(v * 1000) / 1000;
    return { col: r((f.col - 1) / F + 1), row: r((f.row - 1) / F + 1), colSpan: r(f.colSpan / F), rowSpan: r(f.rowSpan / F) };
  },
  // "2½" style labels for sizes in cells
  cells(fine) {
    const whole = Math.floor(fine / this.F);
    const frac = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'][fine % this.F];
    return `${whole || (frac ? '' : '0')}${frac}`;
  },

  // Put an element in its grid area (fine units).
  place(el, p) {
    el.style.gridColumn = `${p.col} / span ${p.colSpan}`;
    el.style.gridRow = `${p.row} / span ${p.rowSpan}`;
  },

  // Header icons (simple line icons, 24x24, drawn with currentColor).
  icons: Object.fromEntries(Object.entries({
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    weather: '<path d="M8 18h9a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.1 11 3.5 3.5 0 0 0 8 18z"/>',
    stocks: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    lofi: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
    worldradio: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    flights: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
    sky: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/><path d="M19 3v4M17 5h4"/>',
    sports: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18M5.6 5.6c3.5 3.5 3.5 9.3 0 12.8M18.4 5.6c-3.5 3.5-3.5 9.3 0 12.8"/>',
    radar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12 18.5 5.5"/><circle cx="12" cy="12" r="1"/>',
    crypto: '<circle cx="12" cy="12" r="9"/><path d="M9.5 7.5h4a2.25 2.25 0 0 1 0 4.5h-4zM9.5 12h4.5a2.25 2.25 0 0 1 0 4.5H9.5zM9.5 7.5v9M11 6v1.5M11 16.5V18"/>',
    gas: '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10"/><path d="M14 8h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V8l-3-3"/>',
    photos: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
    homeassistant: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/><circle cx="12" cy="14" r="2.2"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2"/>',
    network: '<path d="M2 9a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0"/><circle cx="12" cy="19.5" r="1"/>',
    server: '<rect x="3" y="4" width="18" height="7" rx="1.5"/><rect x="3" y="13" width="18" height="7" rx="1.5"/><path d="M7 7.5h.01M7 16.5h.01M11 7.5h6M11 16.5h6"/>',
    f1: '<path d="M3 16l4-8h14l-4 8z"/><path d="M8 12h9"/><circle cx="6" cy="18.5" r="1.5"/><circle cx="18" cy="18.5" r="1.5"/>',
    notepad: '<path d="M14.5 4.5 19.5 9.5 9 20H4v-5z"/><path d="m12.5 6.5 5 5"/><path d="M14 20h6"/>',
    todo: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1.5 1.5L7.5 5M3.5 12l1.5 1.5L7.5 11"/><rect x="3.5" y="16.5" width="3" height="3" rx=".6"/>',
    verse: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21a2 2 0 0 1 2-2h13v2M12 7v6M9.5 9.5h5"/>',
    spotify: '<circle cx="12" cy="12" r="9"/><path d="M7.5 9.5c3-1 6.5-.7 9 .8M8 12.6c2.5-.8 5.2-.5 7.3.7M8.6 15.4c2-.5 4-.3 5.6.6"/>',
    lyrics: '<path d="M4 6h10M4 10h10M4 14h6"/><path d="M17 17V5l4-1"/><circle cx="15" cy="17" r="2"/>',
    solarwinds: '<path d="M4 7h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4z"/><path d="M14 7v12" stroke-dasharray="2 2"/>',
  }).map(([k, d]) => [k, `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`])),

  // Build DOM from an HTML string. Use esc() for anything that came from an API.
  html(strings, ...values) {
    return strings.reduce((out, s, i) => out + s + (i < values.length ? values[i] : ''), '');
  },
  esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },
  timeAgo(iso) {
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return 'now';
    if (s < 3600) return `${Math.floor(s / 60)}m`;
    if (s < 86400) return `${Math.floor(s / 3600)}h`;
    return `${Math.floor(s / 86400)}d`;
  },
  // Lists taller than their widget scroll upward in a seamless loop (hover to pause).
  // Wrap the list as .as-view > .as-track > table and call this after each render;
  // the scroll position survives data refreshes and resizes.
  // One shared animation clock. Everything drawn frame by frame by the page (theme pack effects,
  // the flight radar, the background glow, the equalizer) draws on the same frames, at most 30 a second
  // (15 in Low power mode), so the screen is redrawn half as often as with separate 60 fps loops.
  // Nothing runs while the window is hidden or the night view covers the dashboard.
  // Dashboard.tick(fn, fps, { decor }) calls fn(now, secondsSinceItsLastCall) and returns a function that stops
  // it. decor: true marks background decoration that can pause while you arrange widgets.
  tick: (() => {
    const subs = new Set();
    let raf = 0;
    let last = 0;
    let n = 0;
    const loop = (now) => {
      raf = 0;
      if (!subs.size) return;
      // Under the night view, check back twice a second instead of every frame.
      if (document.body.classList.contains('night')) { raf = setTimeout(() => { raf = requestAnimationFrame(loop); }, 500); return; }
      raf = requestAnimationFrame(loop);
      const base = document.body.classList.contains('low-power') ? 15 : 30;
      if (now - last < 1000 / base - 4) return;
      last = now;
      n++;
      // While a widget is being dragged or resized, the background drift and theme effects hold still,
      // so the screen only redraws what's moving under your finger.
      const dragging = document.body.classList.contains('lx-active');
      for (const s of subs) {
        if (dragging && s.decor) continue;
        if (n % Math.max(1, Math.round(base / Math.min(s.fps, base)))) continue;
        const dt = s.last ? Math.min(0.25, (now - s.last) / 1000) : 0;
        s.last = now;
        try { s.fn(now, dt); } catch (e) { console.error(e); }
      }
    };
    return (fn, fps = 30, { decor = false } = {}) => {
      const s = { fn, fps, decor, last: 0 };
      subs.add(s);
      if (!raf) raf = requestAnimationFrame(loop);
      return () => subs.delete(s);
    };
  })(),

  // Scrolling lists (stocks, sports, crypto...). The scroll runs as a compositor animation: the graphics side
  // moves the list at the screen's own refresh rate (60, 120, 144 Hz...) with no work for the page, so it stays
  // smooth even while the page is busy. It holds still under the mouse, for 10 s after a tap, and at night.
  _scrollers: new Set(),
  autoScroll(body, ctx) {
    const SPEED = 22; // pixels per second
    let s = ctx._ticker;
    if (!s) {
      s = ctx._ticker = { anim: null, holds: new Set(), body: null, loop: 0 };
      s.ro = new ResizeObserver(() => fit(s));
      Dashboard._scrollers.add(s);
      ctx.onCleanup(() => { if (s.anim) s.anim.cancel(); s.ro.disconnect(); Dashboard._scrollers.delete(s); });
    }
    s.body = body;
    s.ro.disconnect();
    s.ro.observe(body);
    const view = body.querySelector('.as-view');
    view.addEventListener('mouseenter', () => Dashboard._hold(s, 'mouse', true));
    view.addEventListener('mouseleave', () => Dashboard._hold(s, 'mouse', false));
    view.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      Dashboard._hold(s, 'tap', true); // a tap holds the list still for a moment so it can be read or tapped
      clearTimeout(s.resume);
      s.resume = setTimeout(() => Dashboard._hold(s, 'tap', false), 10000);
    });
    fit(s);

    function fit(s) {
      const view = s.body.querySelector('.as-view');
      const track = view && view.querySelector('.as-track');
      if (!track) return;
      const table = track.firstElementChild;
      const clone = track.querySelector('.copy');
      const overflow = table.offsetHeight > view.clientHeight + 2;
      view.classList.toggle('scrolling', overflow);
      // Where the list is now, in pixels, so a refresh or resize carries on from the same spot.
      const offset = s.anim && s.loop ? ((s.anim.currentTime || 0) / 1000 * SPEED) % s.loop : 0;
      if (!overflow) {
        if (clone) clone.remove();
        if (s.anim) { s.anim.cancel(); s.anim = null; }
        s.loop = 0;
        return;
      }
      if (!clone) {
        const c = table.cloneNode(true);
        c.classList.add('copy');
        c.setAttribute('aria-hidden', 'true');
        track.appendChild(c);
      }
      const loop = table.offsetHeight;
      if (s.anim && loop === s.loop && s.anim.effect.target === track) return;
      if (s.anim) s.anim.cancel();
      s.loop = loop;
      s.anim = track.animate([{ transform: 'translate3d(0, 0, 0)' }, { transform: `translate3d(0, ${-loop}px, 0)` }],
        { duration: (loop / SPEED) * 1000, iterations: Infinity, easing: 'linear' });
      s.anim.currentTime = ((offset % loop) / SPEED) * 1000;
      Dashboard._hold(s);
    }
  },
  // Pause or resume one scroller; reason is 'mouse', 'tap' or 'night'.
  _hold(s, reason, on) {
    if (reason) { if (on) s.holds.add(reason); else s.holds.delete(reason); }
    if (!s.anim) return;
    if (s.holds.size) s.anim.pause(); else if (s.anim.playState !== 'running') s.anim.play();
  },
  _sparkId: 0,
  sparkline(points, up) {
    if (!points || points.length < 2) return '';
    const min = Math.min(...points), max = Math.max(...points), range = max - min || 1;
    const xy = points.map((p, i) => [(i / (points.length - 1)) * 100, 29 - ((p - min) / range) * 26]);
    const line = xy.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
    const id = `spk${this._sparkId++}`;
    const color = `var(${up ? '--up' : '--down'})`;
    return `<svg viewBox="0 0 100 30" preserveAspectRatio="none">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/>
      </linearGradient></defs>
      <polygon points="0,30 ${line} 100,30" fill="url(#${id})"/>
      <polyline points="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    </svg>`;
  },
};

// Scrolling lists hold still while the night view covers the dashboard.
(() => {
  let night = false;
  new MutationObserver(() => {
    const now = document.body.classList.contains('night');
    if (now === night) return;
    night = now;
    for (const s of Dashboard._scrollers) Dashboard._hold(s, 'night', night);
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
})();
