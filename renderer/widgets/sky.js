// Space & sky: NASA's Astronomy Picture of the Day as the backdrop, with the moon phase,
// sunrise and sunset, and the next times the International Space Station passes over you.
// Options: location (or latitude + longitude), label, showPicture (true), minElevation (10, degrees).
Dashboard.register('sky', {
  title: 'Space & Sky',
  source: 'sky',
  refreshSeconds: 900,
  defaults: { showPicture: true },
  defaultSize: [2, 2],

  render(body, d, ctx) {
    const { esc } = Dashboard;
    const time = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const dayLabel = (ms) => {
      const day = new Date(ms); const today = new Date();
      const diff = Math.round((new Date(day.toDateString()) - new Date(today.toDateString())) / 86400000);
      if (diff === 0) return new Date(ms).getHours() >= 17 ? 'Tonight' : 'Today';
      if (diff === 1) return 'Tomorrow';
      return day.toLocaleDateString([], { weekday: 'short' });
    };
    const daysUntil = (ms) => Math.max(0, Math.round((ms - Date.now()) / 86400000));

    // Picture of the day as the card background
    const el = ctx.el;
    const pic = d.apod?.image;
    el.classList.toggle('has-pic', !!pic);
    el.style.setProperty('--sky-pic', pic ? `url("${encodeURI(pic)}")` : 'none');
    ctx.setSubtitle(d.place);

    const m = d.moon;
    const moonTile = `
      <div class="sk-tile">
        ${moonSvg(m.phase)}
        <div>
          <div class="sk-big">${esc(m.name)}</div>
          <div class="sk-sub">${Math.round(m.illumination * 100)}% lit · full in ${daysUntil(m.nextFull)}d</div>
        </div>
      </div>`;

    const sun = d.sun;
    const sunTile = sun ? `
      <div class="sk-tile">
        <div class="sk-ico">☀️</div>
        <div>
          <div class="sk-big">${time(sun.sunrise)} <span class="sk-dim">→</span> ${time(sun.sunset)}</div>
          <div class="sk-sub">${Math.floor(sun.daylightMinutes / 60)}h ${sun.daylightMinutes % 60}m of daylight${sun.tomorrowDiffMinutes ? ` · ${sun.tomorrowDiffMinutes > 0 ? '+' : ''}${sun.tomorrowDiffMinutes} min tomorrow` : ''}</div>
        </div>
      </div>` : '';

    const iss = d.iss;
    const next = iss?.passes?.[0];
    const issTile = iss ? `
      <div class="sk-tile">
        <div class="sk-ico">🛰️</div>
        <div>
          ${next ? `
            <div class="sk-big">ISS ${dayLabel(next.start)} ${time(next.start)}${next.dark ? ' <span class="sk-chip">look up</span>' : ''}</div>
            <div class="sk-sub">${next.maxElevation}° high · ${next.from} → ${next.to} · ${next.minutes} min${iss.passes[1] ? ` · then ${dayLabel(iss.passes[1].start)} ${time(iss.passes[1].start)}` : ''}</div>`
          : '<div class="sk-big">ISS</div><div class="sk-sub">No passes over you in the next 3 days</div>'}
        </div>
      </div>` : '';

    const errs = Object.keys(d.errors || {});
    body.innerHTML = `
      <div class="sk-tiles">${moonTile}${sunTile}${issTile}</div>
      ${d.apod ? `<div class="sk-credit">
          <span class="sk-apod">NASA Picture of the Day</span>
          <span class="sk-title">${esc(d.apod.title)}${d.apod.copyright ? ` · © ${esc(d.apod.copyright)}` : ''}</span>
        </div>` : ''}
      ${errs.length ? `<div class="sk-err" title="${esc(Object.values(d.errors).join('\n'))}">Some sky data is unavailable right now</div>` : ''}`;

    function moonSvg(phase) {
      // Lit part: the outer limb on the lit side plus an elliptical terminator.
      const r = 20;
      const waxing = phase < 0.5;
      const k = Math.cos(phase * 2 * Math.PI); // 1 new, 0 quarter, -1 full
      const rx = Math.abs(k) * r;
      const gibbous = k < 0;
      const path = `M0 ${-r} A${r} ${r} 0 0 1 0 ${r} A${rx.toFixed(2)} ${r} 0 0 ${gibbous ? 1 : 0} 0 ${-r}Z`;
      return `<svg class="sk-moon" viewBox="-22 -22 44 44">
        <circle r="${r}" class="sk-moon-dark"/>
        <path d="${path}" class="sk-moon-lit" transform="${waxing ? '' : 'scale(-1 1)'}"/>
      </svg>`;
    }
  },
});
