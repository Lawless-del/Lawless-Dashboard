// Open tickets from SolarWinds Service Desk.
// Needs secrets.solarwinds.apiToken in config.json. Options: title, maxTickets (8).
Dashboard.register('solarwinds', {
  title: 'Ticket Queue',
  source: 'solarwinds',
  refreshSeconds: 120,
  render(body, d, ctx) {
    const { esc, timeAgo } = Dashboard;
    if (d.notConfigured) {
      body.innerHTML = `<div class="status">Service Desk isn't set up yet.<br>Add your <code>apiToken</code> under <code>secrets.solarwinds</code> in config.json.</div>`;
      return;
    }
    ctx.setSubtitle(`${d.total} open`);
    const chips = Object.entries(d.byPriority)
      .map(([p, n]) => `<span class="chip p-${esc(p.toLowerCase())}">${esc(p)}: ${n}</span>`).join('');
    if (!d.tickets.length) {
      body.innerHTML = '<div class="status">Queue is clear 🎉</div>';
      return;
    }
    body.innerHTML = `<div class="summary">${chips}</div><div class="list">${d.tickets.map((t) => `
      <div class="t prio-${esc((t.priority || 'none').toLowerCase())}">
        <span class="num">#${esc(t.number)}</span>
        <span class="name">${esc(t.title)}</span>
        <span class="age">${esc(t.state)} · ${timeAgo(t.createdAt)}</span>
        <span class="who">${esc(t.requester || '')}${t.assignee ? ` → ${esc(t.assignee)}` : ' · unassigned'}</span>
      </div>`).join('')}</div>`;
  },
});
