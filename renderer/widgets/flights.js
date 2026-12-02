// Flight radar: planes near you from the OpenSky Network, drawn on a radar that moves them smoothly
// between updates. Options: location (or latitude + longitude), radiusKm (60), units ("imperial" | "metric"),
// showGround (false), label. Free and keyless; see the README for optional OpenSky credentials.
Dashboard.register('flights', {
  title: 'Flight Radar',
  source: 'flights',
  refreshSeconds: 240, // keeps under OpenSky's free daily limit; use 60 with credentials
  defaults: { radiusKm: 60, units: 'imperial' },
  defaultSize: [2, 2],

  mount(body, ctx) {
    body.innerHTML = `
      <div class="fr-wrap">
        <div class="fr-radar">
          <svg viewBox="-110 -110 220 220">
            <defs>
              <radialGradient id="fr-bg"><stop offset="0" stop-color="var(--accent)" stop-opacity=".10"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></radialGradient>
            </defs>
            <circle r="100" fill="url(#fr-bg)"/>
            <g class="fr-rings">
              <circle r="100"/><circle r="66.6"/><circle r="33.3"/>
              <path d="M-100 0H100M0 -100V100"/>
            </g>
            <g class="fr-labels">
              <text x="0" y="-103">N</text><text x="105" y="3">E</text><text x="0" y="109">S</text><text x="-105" y="3">W</text>
            </g>
            <g class="fr-planes"></g>
            <circle r="3" class="fr-home"/>
          </svg>
          <div class="fr-sweep"></div>
          <div class="fr-scale"></div>
        </div>
        <div class="fr-list" data-status><div class="status"><div class="spinner"></div></div></div>
      </div>`;
    const s = { data: null, nodes: new Map(), raf: 0, last: 0 };
    body._fr = s;

    const planesG = body.querySelector('.fr-planes');
    const NS = 'http://www.w3.org/2000/svg';
    const PLANE = 'M0,-7 L1.4,-2 L7,1.5 L7,3 L1.4,1.5 L1,5.5 L3,7 L3,8 L0,7.2 L-3,8 L-3,7 L-1,5.5 L-1.4,1.5 L-7,3 L-7,1.5 L-1.4,-2 Z';

    // Move each plane along its heading for the time since its last report (dead reckoning).
    const frame = (t) => {
      s.raf = requestAnimationFrame(frame);
      if (t - s.last < 66 || !s.data) return; // ~15 fps is plenty for slow-moving dots
      s.last = t;
      const { home, radiusKm, planes } = s.data;
      const nowSec = Date.now() / 1000;
      const seen = new Set();
      planes.forEach((p, i) => {
        const dt = Math.min(Math.max(nowSec - p.positionTime, 0), 600);
        const dKm = (p.speedMs * dt) / 1000;
        const north = (p.lat - home.lat) * 111.32 + dKm * Math.cos(p.track * Math.PI / 180);
        const east = (p.lon - home.lon) * 111.32 * Math.cos(home.lat * Math.PI / 180) + dKm * Math.sin(p.track * Math.PI / 180);
        const x = (east / radiusKm) * 100;
        const y = (-north / radiusKm) * 100;
        const r = Math.hypot(x, y);
        let g = s.nodes.get(p.id);
        if (!g) {
          g = document.createElementNS(NS, 'g');
          g.innerHTML = `<path d="${PLANE}" class="fr-plane"/><text class="fr-cs" x="9" y="-4"></text><text class="fr-alt" x="9" y="5"></text>`;
          planesG.appendChild(g);
          s.nodes.set(p.id, g);
        }
        seen.add(p.id);
        g.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
        g.firstChild.setAttribute('transform', `rotate(${p.track.toFixed(0)}) scale(.9)`);
        g.style.opacity = r > 100 ? Math.max(0, 1 - (r - 100) / 10) : 1;
        g.classList.toggle('low', p.altitude != null && p.altitude < (s.data.units.alt === 'ft' ? 10000 : 3000));
        // Label the closest few so the radar stays readable.
        const labelled = i < (ctx.options.labels ?? 4);
        g.children[1].textContent = labelled ? p.callsign : '';
        g.children[2].textContent = labelled && p.altitude != null ? `${Math.round(p.altitude / 100) * 100}${s.data.units.alt}` : '';
      });
      for (const [id, g] of s.nodes) if (!seen.has(id)) { g.remove(); s.nodes.delete(id); }
    };
    s.raf = requestAnimationFrame(frame);
    ctx.onCleanup(() => cancelAnimationFrame(s.raf));
  },

  render(body, d, ctx) {
    const { esc } = Dashboard;
    const s = body._fr;
    s.data = d;
    const u = d.units;
    const dist = (km) => `${Math.round(km * u.distPerKm)} ${u.dist}`;
    const compass = (b) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(b / 45) % 8];
    ctx.setSubtitle(`${d.planes.length} nearby · ${dist(d.radiusKm)}`);
    body.querySelector('.fr-scale').textContent = `${dist(d.radiusKm / 3)} rings`;
    const list = body.querySelector('.fr-list');
    if (!d.planes.length) {
      list.innerHTML = `<div class="status">No planes within ${dist(d.radiusKm)} of ${esc(d.place)} right now.</div>`;
      return;
    }
    list.innerHTML = d.planes.slice(0, ctx.options.listCount || 6).map((p) => `
      <div class="fr-row">
        <div class="fr-cs-big">${esc(p.callsign)}<span class="fr-country">${esc(p.country || '')}</span></div>
        <div class="fr-meta">
          <span>${p.altitude != null ? `${p.altitude.toLocaleString()} ${u.alt}` : '—'}${p.climb > 1 ? ' ↗' : p.climb < -1 ? ' ↘' : ''}</span>
          <span>${p.speed != null ? `${p.speed} ${u.speed}` : ''}</span>
          <span>${dist(p.distanceKm)} ${compass(p.bearing)}</span>
        </div>
      </div>`).join('');
  },
});
