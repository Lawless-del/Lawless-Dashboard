// Formula 1: countdown to the next race and its sessions, last race results, and driver and team standings.
// Data: Jolpica F1 API (free, no key). Tap Last race / Drivers / Teams to switch; it also rotates on its own.
// Options (Settings › Widgets › Formula 1 › Options): rotate (true), show ("last" | "drivers" | "teams" to start on).
(() => {
  const TEAM_COLORS = {
    red_bull: '#3671C6', ferrari: '#E8002D', mercedes: '#27F4D2', mclaren: '#FF8000', aston_martin: '#229971',
    alpine: '#FF87BC', williams: '#64C4FF', rb: '#6692FF', alphatauri: '#5E8FAA', sauber: '#52E252', alfa: '#C92D4B',
    haas: '#B6BABD', audi: '#BB0A30', cadillac: '#C9A24D', racing_bulls: '#6692FF', kick_sauber: '#52E252',
  };
  const VIEWS = [['last', 'Last race'], ['drivers', 'Drivers'], ['teams', 'Teams']];
  const color = (id) => TEAM_COLORS[id] || 'var(--muted)';

  function countdown(ms) {
    if (ms <= 0) return 'now';
    const m = Math.floor(ms / 60000);
    const d = Math.floor(m / 1440);
    const h = Math.floor((m % 1440) / 60);
    if (d > 0) return `${d}d ${h}h`;
    return h > 0 ? `${h}h ${m % 60}m` : `${m % 60}m`;
  }
  const fmtWhen = (t) => new Date(t).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  Dashboard.register('f1', {
    title: 'Formula 1',
    source: 'f1',
    refreshSeconds: 600,
    defaultSize: [2, 2],
    defaults: {},
    mount(body, ctx) {
      const st = { d: null, view: VIEWS.some(([k]) => k === ctx.options.show) ? ctx.options.show : 'last', pausedUntil: 0 };
      ctx._f1 = st;
      body.innerHTML = '<div class="f1"><div class="f1-next"></div><div class="f1-tabs"></div><div class="f1-list"></div></div><div data-status></div>';
      body.addEventListener('click', (e) => {
        const tab = e.target.closest('[data-view]');
        if (!tab || document.body.classList.contains('editing')) return;
        st.view = tab.dataset.view;
        st.pausedUntil = Date.now() + 60000; // leave it on the one you picked for a minute
        draw(body, ctx);
      });
      const tick = setInterval(() => drawNext(body, ctx), 30000);
      const rot = setInterval(() => {
        if (ctx.options.rotate === false || Date.now() < st.pausedUntil || !st.d) return;
        const avail = VIEWS.filter(([k]) => has(st.d, k));
        const i = avail.findIndex(([k]) => k === st.view);
        st.view = avail[(i + 1) % avail.length]?.[0] || st.view;
        draw(body, ctx);
      }, 15000);
      ctx.onCleanup(() => { clearInterval(tick); clearInterval(rot); });
    },
    render(body, d, ctx) {
      ctx._f1.d = d;
      body.querySelector('[data-status]').innerHTML = '';
      ctx.setSubtitle(d.season ? `${d.season} season` : '');
      draw(body, ctx);
    },
  });

  const has = (d, k) => (k === 'last' ? !!d.last?.results?.length : k === 'drivers' ? d.drivers.length > 0 : d.teams.length > 0);

  function drawNext(body, ctx) {
    const { esc } = Dashboard;
    const d = ctx._f1.d;
    const box = body.querySelector('.f1-next');
    if (!d || !box) return;
    const n = d.next;
    if (!n) { box.innerHTML = '<div class="f1-race muted">No upcoming races on the calendar yet.</div>'; return; }
    const now = Date.now();
    const nextSession = n.sessions.find((s) => s.at > now - 2 * 3600e3 && s.at + (s.name === 'Race' ? 2.5 : 1.2) * 3600e3 > now);
    const live = nextSession && nextSession.at <= now;
    box.innerHTML = `
      <div class="f1-race">
        <div class="f1-round">${d.seasonOver ? `${esc(n.season)} season opener` : `Round ${n.round}`} · ${esc(n.place)}</div>
        <div class="f1-name">${esc(n.name)}</div>
      </div>
      <div class="f1-count">
        <b>${live ? 'LIVE' : countdown(n.at - now)}</b>
        <span>${live ? esc(nextSession.name) : nextSession && nextSession.name !== 'Race' ? `${esc(nextSession.name)} ${esc(fmtWhen(nextSession.at))}` : `Race ${esc(fmtWhen(n.at))}`}</span>
      </div>`;
    box.classList.toggle('live', !!live);
  }

  function draw(body, ctx) {
    const { esc } = Dashboard;
    const st = ctx._f1;
    const d = st.d;
    if (!d) return;
    drawNext(body, ctx);
    if (!has(d, st.view)) st.view = VIEWS.find(([k]) => has(d, k))?.[0] || st.view;
    body.querySelector('.f1-tabs').innerHTML = VIEWS.filter(([k]) => has(d, k))
      .map(([k, l]) => `<button data-view="${k}" class="${k === st.view ? 'on' : ''}">${l}</button>`).join('');
    const list = body.querySelector('.f1-list');
    const bar = (id) => `<i class="f1-bar" style="background:${color(id)}"></i>`;
    let html = '';
    if (st.view === 'last' && d.last) {
      html = `<div class="f1-cap">${esc(d.last.name)}</div>` + d.last.results.map((r) => `
        <div class="f1-row${r.pos <= 3 ? ' podium' : ''}"><span class="f1-pos">${r.pos}</span>${bar(r.teamId)}
          <span class="f1-who"><b>${esc(r.code)}</b> <span class="muted">${esc(r.last)}</span>${r.fastest ? ' <span class="f1-fl" title="Fastest lap">⏱</span>' : ''}</span>
          <span class="f1-val">${esc(r.time)}</span></div>`).join('');
    } else if (st.view === 'drivers') {
      html = `<div class="f1-cap">After round ${d.standingsRound || ''}</div>` + d.drivers.map((r) => `
        <div class="f1-row${r.pos <= 3 ? ' podium' : ''}"><span class="f1-pos">${r.pos ?? '–'}</span>${bar(r.teamId)}
          <span class="f1-who"><b>${esc(r.code)}</b> <span class="muted">${esc(r.last)}</span></span>
          <span class="f1-val">${r.points} <small>pts</small></span></div>`).join('');
    } else if (st.view === 'teams') {
      html = `<div class="f1-cap">After round ${d.standingsRound || ''}</div>` + d.teams.map((r) => `
        <div class="f1-row${r.pos <= 3 ? ' podium' : ''}"><span class="f1-pos">${r.pos ?? '–'}</span>${bar(r.teamId)}
          <span class="f1-who"><b>${esc(r.name)}</b></span>
          <span class="f1-val">${r.points} <small>pts</small></span></div>`).join('');
    }
    list.innerHTML = html;
    list.scrollTop = 0;
  }
})();
