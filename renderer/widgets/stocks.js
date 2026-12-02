// Stock and index quotes with an intraday sparkline.
// Options: symbols (["^GSPC", "AAPL", ...]). Yahoo Finance by default; set secrets.stocks.finnhubApiKey to use Finnhub.
Dashboard.register('stocks', {
  title: 'Markets',
  source: 'stocks',
  refreshSeconds: 60,
  render(body, d, ctx) {
    const { esc, sparkline } = Dashboard;
    const NAMES = { '^GSPC': 'S&P 500', '^IXIC': 'Nasdaq', '^DJI': 'Dow Jones', '^RUT': 'Russell 2000', '^VIX': 'VIX' };
    const fmt = (n, dp = 2) => Number(n).toLocaleString(undefined, { minimumFractionDigits: dp, maximumFractionDigits: dp });
    ctx.setSubtitle(new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
    const rows = d.quotes.map((q) => {
      const label = NAMES[q.symbol] || q.symbol.replace(/^\^/, '');
      if (q.error) return `<tr><td class="sym">${esc(label)}</td><td colspan="3" class="muted" style="text-align:right">unavailable</td></tr>`;
      const up = q.change >= 0;
      const cls = up ? 'up' : 'down';
      return `<tr>
        <td class="sym">${esc(label)}<span class="n">${esc(NAMES[q.symbol] ? q.symbol : q.name)}</span></td>
        <td class="spark">${sparkline(q.spark, up)}</td>
        <td class="px">${fmt(q.price)}</td>
        <td class="ch ${cls}">${up ? '▲' : '▼'} ${fmt(Math.abs(q.changePct))}%</td>
      </tr>`;
    }).join('');
    body.innerHTML = `<div class="st-view"><div class="st-track"><table>${rows}</table></div></div>`;
    ticker(body, ctx);
  },
});

// When the list is taller than the widget, scroll it upward in a seamless loop.
// The scroll position survives the 60-second data refresh and widget resizes.
function ticker(body, ctx) {
  const SPEED = 22; // pixels per second
  let s = ctx._ticker;
  if (!s) {
    s = ctx._ticker = { offset: 0, raf: 0, last: 0, paused: false, body: null };
    s.ro = new ResizeObserver(() => fit(s));
    ctx.onCleanup(() => { cancelAnimationFrame(s.raf); s.ro.disconnect(); });
  }
  s.body = body;
  s.ro.disconnect();
  s.ro.observe(body);
  const view = body.querySelector('.st-view');
  view.addEventListener('mouseenter', () => { s.paused = true; });
  view.addEventListener('mouseleave', () => { s.paused = false; });
  fit(s);

  function fit(s) {
    const view = s.body.querySelector('.st-view');
    const track = view && view.querySelector('.st-track');
    if (!track) return;
    const table = track.querySelector('table');
    const clone = track.querySelector('table.copy');
    const overflow = table.offsetHeight > view.clientHeight + 2;
    view.classList.toggle('scrolling', overflow);
    if (!overflow) {
      if (clone) clone.remove();
      cancelAnimationFrame(s.raf); s.raf = 0; s.offset = 0;
      track.style.transform = '';
      return;
    }
    if (!clone) {
      const c = table.cloneNode(true);
      c.classList.add('copy');
      c.setAttribute('aria-hidden', 'true');
      track.appendChild(c);
    }
    s.loop = table.offsetHeight;
    s.offset %= s.loop;
    track.style.transform = `translate3d(0, ${-s.offset}px, 0)`;
    if (!s.raf) { s.last = performance.now(); s.raf = requestAnimationFrame(step); }
  }

  function step(now) {
    const dt = Math.min(0.1, (now - s.last) / 1000);
    s.last = now;
    const track = s.body.querySelector('.st-track');
    if (track && s.loop) {
      if (!s.paused) s.offset = (s.offset + SPEED * dt) % s.loop;
      track.style.transform = `translate3d(0, ${-s.offset}px, 0)`;
    }
    s.raf = requestAnimationFrame(step);
  }
}
