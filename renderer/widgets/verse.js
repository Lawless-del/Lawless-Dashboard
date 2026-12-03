// Verse of the day. Options: version ("default" = NIV, or "kjv", "web", "asv", "bbe"), set under Settings › Widgets › Verse › Options.
Dashboard.register('verse', {
  title: 'Verse of the Day',
  source: 'verse',
  refreshSeconds: 1800,
  defaultSize: [2, 1],
  defaults: {},
  render(body, d, ctx) {
    const { esc } = Dashboard;
    ctx.setSubtitle(d.version || '');
    const len = d.text.length;
    const size = len > 420 ? 's' : len > 240 ? 'm' : 'l';
    body.innerHTML = `<figure class="vs vs-${size}">
      <span class="vs-q">“</span>
      <blockquote>${esc(d.text)}</blockquote>
      <figcaption>${esc(d.reference)}</figcaption>
    </figure>`;
  },
});
