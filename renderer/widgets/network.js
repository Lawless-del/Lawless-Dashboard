// Network health: internet up/down, ping, last speed test, and devices on the home network.
// Options (Settings › Widgets › Network › Options): speedEveryMinutes (60, 0 = off), devices to watch ([{ name, ip }]).
Dashboard.register('network', {
  title: 'Network',
  source: 'network',
  refreshSeconds: 30,
  defaultSize: [2, 1],
  defaults: { speedEveryMinutes: 60, devices: [] },
  mount(body, ctx) {
    body.innerHTML = '<div class="nw"></div><div data-status><div class="status"><div class="spinner"></div></div></div>';
    body.addEventListener('click', async (e) => {
      if (!e.target.closest('.nw-run') || document.body.classList.contains('editing')) return;
      e.target.closest('.nw-run').textContent = 'Testing…';
      await window.dashboard.runSpeedTest();
      ctx.refresh();
    });
  },
  render(body, d, ctx) {
    const { esc, sparkline, timeAgo } = Dashboard;
    body.querySelector('[data-status]').innerHTML = '';
    const online = d.ping.online;
    ctx.setSubtitle(online ? '<span class="nw-dot ok"></span>Online' : '<span class="nw-dot bad"></span>Offline', true);
    const mbps = (v) => (v == null ? '–' : v >= 100 ? Math.round(v) : v.toFixed(1));
    const pingCls = d.ping.ms == null ? '' : d.ping.ms < 40 ? 'up' : d.ping.ms < 100 ? 'warn' : 'down';
    const sp = d.speed;
    const tested = sp.running ? 'Testing now…' : sp.error ? sp.error : sp.at ? `Tested ${timeAgo(new Date(sp.at).toISOString())} ago` : 'First test starts shortly';
    const dev = d.scan;
    const named = dev.devices.filter((x) => x.name && !x.self).slice(0, 40);
    body.querySelector('.nw').innerHTML = `
      <div class="nw-stats">
        <div class="nw-stat"><span class="nw-k">Download</span><b>${mbps(sp.down)}</b><small>Mbps</small></div>
        <div class="nw-stat"><span class="nw-k">Upload</span><b>${mbps(sp.up)}</b><small>Mbps</small></div>
        <div class="nw-stat"><span class="nw-k">Ping</span><b class="${pingCls}">${d.ping.ms ?? '–'}</b><small>ms${d.ping.jitter != null ? ` · ±${d.ping.jitter}` : ''}</small></div>
        <div class="nw-stat"><span class="nw-k">Devices</span><b>${dev.at ? dev.count : '…'}</b><small>${dev.running && !dev.at ? 'scanning' : 'online'}</small></div>
      </div>
      <div class="nw-mid">
        <div class="nw-spark">${sp.history.length > 1 ? sparkline(sp.history, true) : ''}</div>
        <span class="nw-tested${sp.error ? ' bad' : ''}">${esc(tested)}</span>
        <button class="nw-run" ${sp.running ? 'disabled' : ''}>Test now</button>
      </div>
      ${d.watched.length ? `<div class="nw-watch">${d.watched.map((w) => `<span class="nw-dev ${w.up ? 'up' : 'off'}" title="${esc(w.ip)}"><i></i>${esc(w.name)}</span>`).join('')}</div>` : ''}
      ${named.length ? `<div class="nw-list">${named.map((x) => `<span class="nw-chip" title="${esc(x.ip)}">${esc(x.name)}</span>`).join('')}</div>` : ''}`;
  },
});
