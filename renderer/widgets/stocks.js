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
    body.innerHTML = `<div class="as-view"><div class="as-track"><table>${rows}</table></div></div>`;
    Dashboard.autoScroll(body, ctx);
  },
});
