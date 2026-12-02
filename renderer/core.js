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
