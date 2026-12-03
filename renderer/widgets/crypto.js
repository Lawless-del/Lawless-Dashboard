// Crypto prices with a two-day sparkline (CoinGecko, no key). Pick coins in Settings › Widgets › Crypto.
// Options: coins (["bitcoin", "ethereum", ...] CoinGecko ids), currency ("usd").
Dashboard.register('crypto', {
  title: 'Crypto',
  source: 'crypto',
  refreshSeconds: 120,
  defaultSize: [2, 1],
  defaults: { coins: ['bitcoin', 'ethereum', 'solana'] },
  render(body, d, ctx) {
    const { esc, sparkline } = Dashboard;
    if (!d.coins.length) {
      body.innerHTML = '<div class="status">No coins yet. Add some in Settings (S) › Widgets › Crypto.</div>';
      return;
    }
    const cur = d.currency.toUpperCase();
    const fmt = (n) => {
      const dp = n >= 1000 ? 0 : n >= 1 ? 2 : n >= 0.01 ? 4 : 6;
      try { return n.toLocaleString(undefined, { style: 'currency', currency: cur, minimumFractionDigits: dp, maximumFractionDigits: dp }); } catch { return `${n.toFixed(dp)} ${cur}`; }
    };
    ctx.setSubtitle(new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
    const rows = d.coins.map((c) => {
      const up = c.changePct >= 0;
      return `<tr>
        <td class="sym">${c.image ? `<img src="${esc(c.image)}" alt="">` : ''}<span>${esc(c.symbol)}<span class="n">${esc(c.name)}</span></span></td>
        <td class="spark">${sparkline(c.spark, up)}</td>
        <td class="px">${esc(fmt(c.price))}</td>
        <td class="ch ${up ? 'up' : 'down'}">${up ? '▲' : '▼'} ${Math.abs(c.changePct).toFixed(2)}%</td>
      </tr>`;
    }).join('');
    body.innerHTML = `<div class="as-view"><div class="as-track"><table>${rows}</table></div></div>`;
    Dashboard.autoScroll(body, ctx);
  },
});
