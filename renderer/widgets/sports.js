// Scores and standings for your teams (ESPN). Pick teams in Settings › Widgets › Sports.
// Options: teams ([{ league: "nfl", id: "3", name: "Chicago Bears" }, ...]).
Dashboard.register('sports', {
  title: 'Sports',
  source: 'sports',
  refreshSeconds: 30,
  defaultSize: [2, 1],
  defaults: { teams: [] },
  render(body, d, ctx) {
    const { esc } = Dashboard;
    if (d.notConfigured) {
      body.innerHTML = '<div class="status">No teams yet.<br>Open Settings (S) › Widgets › Sports to pick your teams.</div>';
      ctx.setSubtitle('');
      return;
    }
    const liveCount = d.teams.filter((t) => t.live).length;
    ctx.setSubtitle(liveCount ? `<span class="sp-livedot"></span>${liveCount} live` : '', true);
    const logo = (src, alt) => (src ? `<img src="${esc(src)}" alt="" loading="lazy">` : `<span class="sp-nologo">${esc((alt || '?').slice(0, 3))}</span>`);
    const when = (iso) => {
      const dt = new Date(iso);
      const days = Math.round((new Date(dt).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
      const time = dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      if (days === 0) return `Today ${time}`;
      if (days === 1) return `Tomorrow ${time}`;
      if (days > 1 && days < 7) return `${dt.toLocaleDateString([], { weekday: 'short' })} ${time}`;
      return dt.toLocaleDateString([], { month: 'short', day: 'numeric' });
    };
    const game = (g, kind) => {
      if (!g) return '';
      const vs = `${g.home ? 'vs' : '@'} ${logo(g.them?.logo, g.them?.abbr)}<b>${esc(g.them?.abbr || g.them?.name || '')}</b>`;
      if (kind === 'next') return `<div class="sp-game next"><span class="sp-k">Next</span><span class="sp-vs">${vs}</span><span class="sp-when">${esc(when(g.date))}</span></div>`;
      const us = Number(g.us?.score), them = Number(g.them?.score);
      const result = kind === 'last' ? (us > them ? 'W' : us < them ? 'L' : 'T') : '';
      return `<div class="sp-game ${kind}">
        <span class="sp-k">${kind === 'live' ? '<span class="sp-livedot"></span>Live' : `<span class="sp-res r-${result}">${result}</span>`}</span>
        <span class="sp-vs">${vs}</span>
        <span class="sp-score">${esc(g.us?.score ?? '')}<i>–</i>${esc(g.them?.score ?? '')}</span>
        <span class="sp-when">${esc(kind === 'live' ? g.detail : g.detail || 'Final')}</span>
      </div>`;
    };
    body.innerHTML = `<div class="as-view"><div class="as-track"><div class="sp-list">${d.teams.map((t) => t.error ? `
      <div class="sp-team"><div class="sp-head"><span class="sp-nologo">?</span><span class="sp-name">${esc(t.name)}</span></div>
      <div class="muted">${esc(t.error)}</div></div>` : `
      <div class="sp-team${t.live ? ' is-live' : ''}" style="${t.color ? `--team:${esc(t.color)}` : ''}">
        <div class="sp-head">${logo(t.logo, t.abbr)}
          <span class="sp-name">${esc(t.short)}<span class="sp-rec">${esc([t.record, t.standing].filter(Boolean).join(' · '))}</span></span>
          <span class="sp-league">${esc(t.leagueName)}</span></div>
        ${t.live ? game(t.live, 'live') : game(t.last, 'last')}
        ${game(t.next, 'next')}
      </div>`).join('')}</div></div></div>`;
    Dashboard.autoScroll(body, ctx);
  },
});
