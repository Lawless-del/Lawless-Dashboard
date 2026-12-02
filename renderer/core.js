// Widget registry and small helpers shared by every widget.
// A widget file calls Dashboard.register('name', { ... }) and nothing else is needed.
window.Dashboard = {
  widgets: {},
  register(type, def) { this.widgets[type] = def; },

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
  sparkline(points, up) {
    if (!points || points.length < 2) return '';
    const min = Math.min(...points), max = Math.max(...points), range = max - min || 1;
    const d = points.map((p, i) => `${(i / (points.length - 1)) * 100},${30 - ((p - min) / range) * 28 - 1}`).join(' ');
    return `<svg viewBox="0 0 100 30" preserveAspectRatio="none"><polyline points="${d}" fill="none"
      stroke="var(${up ? '--up' : '--down'})" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
  },
};
