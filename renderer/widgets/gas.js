// Average gas prices for your state (AAA), from the location in Settings.
// Options: state ("IN"; leave out to use the Settings location).
Dashboard.register('gas', {
  title: 'Gas Prices',
  source: 'gas',
  refreshSeconds: 3600,
  defaultSize: [2, 1],
  defaults: {},
  render(body, d, ctx) {
    const { esc } = Dashboard;
    ctx.setSubtitle(`${d.stateName} average`);
    const p = d.prices;
    const money = (v) => (v == null ? '–' : `$${v.toFixed(2)}`);
    // Cheaper than before shows green, pricier shows red.
    const delta = (now, then, label) => {
      if (now == null || then == null) return '';
      const diff = now - then;
      const flat = Math.abs(diff) < 0.005;
      const cls = flat ? 'flat' : diff > 0 ? 'down' : 'up';
      const sign = flat ? '±' : diff > 0 ? '▲' : '▼';
      return `<span class="gs-d ${cls}">${sign} ${Math.abs(diff * 100).toFixed(0)}¢ <i>${label}</i></span>`;
    };
    const grades = [['midgrade', 'Mid-grade'], ['premium', 'Premium'], ['diesel', 'Diesel']];
    body.innerHTML = `<div class="gs">
      <div class="gs-main">
        <div class="gs-big">${money(p.current.regular)}<span>/gal</span></div>
        <div class="gs-lbl">Regular · ${esc(d.stateName)}</div>
        <div class="gs-trend">${delta(p.current.regular, p.week?.regular, 'vs last week')}${delta(p.current.regular, p.year?.regular, 'vs last year')}</div>
      </div>
      <div class="gs-grid">${grades.map(([k, label]) => `
        <div class="gs-cell"><span class="gs-k">${label}</span><b>${money(p.current[k])}</b>${delta(p.current[k], p.week?.[k], 'wk')}</div>`).join('')}
        ${d.metro ? `<div class="gs-cell metro"><span class="gs-k">${esc(d.metro.name)}</span><b>${money(d.metro.prices.current.regular)}</b><span class="gs-d flat"><i>regular</i></span></div>` : ''}
      </div>
    </div>`;
  },
});
