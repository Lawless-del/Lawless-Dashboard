// Server stats from Portainer: CPU, memory, containers, and Home Assistant uptime.
// Connect in Settings › Portainer (address, access token and environment name).
Dashboard.register('server', {
  title: 'Server',
  source: 'server',
  refreshSeconds: 30,
  defaultSize: [2, 2],
  defaults: {},
  render(body, d, ctx) {
    const { esc } = Dashboard;
    if (d.notConfigured) {
      ctx.setSubtitle('');
      body.innerHTML = '<div class="status">Portainer isn\'t connected yet.<br>Open Settings (S) › Portainer to add the address and an access token.</div>';
      return;
    }
    ctx.setSubtitle(d.host || d.environment);
    const gb = (b) => (b == null ? '–' : b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : `${Math.round(b / 1024 ** 2)} MB`);
    const memPct = d.memTotal ? Math.min(100, (d.memUsed / d.memTotal) * 100) : 0;
    const ring = (pct, label, big, small) => {
      const r = 42, c = 2 * Math.PI * r, cls = pct >= 85 ? 'hot' : pct >= 60 ? 'warm' : '';
      return `<div class="sv-ring ${cls}">
        <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="${r}" class="trk"/>
          <circle cx="50" cy="50" r="${r}" class="val" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct / 100)}"/></svg>
        <div class="sv-rt"><b>${big}</b><span>${label}</span><small>${small}</small></div>
      </div>`;
    };
    const upFor = (since) => {
      if (!since) return '';
      const s = (Date.now() - since) / 1000;
      const dd = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), mm = Math.floor((s % 3600) / 60);
      return dd ? `${dd}d ${hh}h` : hh ? `${hh}h ${mm}m` : `${mm}m`;
    };
    const ha = d.ha;
    const haHtml = ha ? `<div class="sv-ha ${ha.state === 'running' ? 'ok' : 'bad'}">
        <span class="sv-ha-ic">${Dashboard.icons.homeassistant}</span>
        <span class="sv-ha-t">Home Assistant${ha.version ? ` <small>${esc(ha.version)}</small>` : ''}</span>
        <span class="sv-ha-up">${ha.state === 'running' ? (ha.since ? `Up ${esc(upFor(ha.since))}` : 'Running') : esc(ha.state || 'Down')}</span>
      </div>` : '';
    const dot = (x) => (x.state !== 'running' ? 'off' : x.health === 'unhealthy' ? 'bad' : x.health === 'health: starting' ? 'warm' : 'ok');
    const rows = d.containers.map((x) => `<div class="sv-c ${x.state !== 'running' ? 'stopped' : ''}">
        <i class="sv-dot ${dot(x)}"></i><span class="sv-cn">${esc(x.name)}</span>
        <span class="sv-cu">${x.state === 'running' ? `${x.cpu != null ? `${x.cpu.toFixed(1)}%` : ''}<small>${x.mem != null ? gb(x.mem) : ''}</small>` : esc(x.state)}</span>
      </div>`).join('');
    body.innerHTML = `
      <div class="sv-top">
        ${ring(d.cpu, 'CPU', `${Math.round(d.cpu)}%`, d.cores ? `${d.cores} cores` : '')}
        ${ring(memPct, 'Memory', `${Math.round(memPct)}%`, `${gb(d.memUsed).replace(' GB', '')} / ${gb(d.memTotal)}`)}
        <div class="sv-counts">
          <div><b>${d.counts.running}</b><span>running</span></div>
          <div class="${d.counts.stopped ? 'warn' : ''}"><b>${d.counts.stopped}</b><span>stopped</span></div>
          <div class="${d.counts.unhealthy ? 'bad' : ''}"><b>${d.counts.unhealthy}</b><span>unhealthy</span></div>
        </div>
      </div>
      ${haHtml}
      <div class="sv-list"><div class="as-view"><div class="as-track"><div class="sv-grid">${rows}</div></div></div></div>
      ${d.source === 'containers' ? '<div class="sv-note">CPU and memory used by containers</div>' : ''}`;
    Dashboard.autoScroll(body.querySelector('.sv-list'), ctx);
  },
});
