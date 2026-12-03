// Animated weather radar around the location set in Settings.
// Radar images from RainViewer, map from CARTO / OpenStreetMap. Options: zoom (5 to 7, default 7).
Dashboard.register('radar', {
  title: 'Weather Radar',
  source: 'radar',
  refreshSeconds: 300,
  defaultSize: [2, 2],
  defaults: {},
  mount(body, ctx) {
    body.innerHTML = `<div class="rd-map">
      <div class="rd-layer rd-base"></div><div class="rd-frames"></div><div class="rd-layer rd-labels"></div>
      <div class="rd-pin"><i></i></div>
      <div class="rd-bar"><span class="rd-time"></span><div class="rd-ticks"></div></div>
      <div class="rd-credit">RainViewer · © CARTO · © OpenStreetMap</div>
      <div data-status><div class="status"><div class="spinner"></div></div></div>
    </div>`;
    const map = body.querySelector('.rd-map');
    // A missing tile (edge of the radar area, or offline) just stays blank.
    map.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.style.visibility = 'hidden'; }, true);
    const st = { data: null, layers: [], idx: 0, key: '', timer: 0 };
    ctx._radar = st;

    const TILE = 256;
    const zoom = () => Math.min(7, Math.max(4, Math.round(Number(ctx.options.zoom) || 7)));
    const project = (lat, lon, z) => {
      const n = TILE * 2 ** z;
      const s = Math.sin((lat * Math.PI) / 180);
      return { x: ((lon + 180) / 360) * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
    };

    // Lays out the map tiles that cover the widget for one layer; url(z, x, y) gives each tile.
    function tiles(layer, url) {
      const { data } = st;
      const z = zoom();
      const W = map.clientWidth, H = map.clientHeight;
      const c = project(data.lat, data.lon, z);
      const x0 = c.x - W / 2, y0 = c.y - H / 2;
      const max = 2 ** z;
      const html = [];
      for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y0 + H) / TILE); ty++) {
        if (ty < 0 || ty >= max) continue;
        for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x0 + W) / TILE); tx++) {
          const wx = ((tx % max) + max) % max;
          html.push(`<img src="${url(z, wx, ty)}" style="left:${Math.round(tx * TILE - x0)}px;top:${Math.round(ty * TILE - y0)}px" alt="" draggable="false">`);
        }
      }
      layer.innerHTML = html.join('');
    }

    function buildBase() {
      const light = document.body.classList.contains('theme-light');
      const sub = 'abcd';
      let i = 0;
      const carto = (style) => (z, x, y) => `https://${sub[(i++) % 4]}.basemaps.cartocdn.com/${style}/${z}/${x}/${y}@2x.png`;
      tiles(map.querySelector('.rd-base'), carto(light ? 'light_nolabels' : 'dark_nolabels'));
      tiles(map.querySelector('.rd-labels'), carto(light ? 'light_only_labels' : 'dark_only_labels'));
    }

    function buildFrames() {
      const { data } = st;
      const box = map.querySelector('.rd-frames');
      box.innerHTML = '';
      st.layers = data.frames.map((f) => {
        const layer = document.createElement('div');
        layer.className = 'rd-layer rd-frame';
        tiles(layer, (z, x, y) => `${data.host}${f.path}/256/${z}/${x}/${y}/2/1_1.png`);
        box.appendChild(layer);
        return layer;
      });
      map.querySelector('.rd-ticks').innerHTML = data.frames.map((f) => `<i class="${f.nowcast ? 'fc' : ''}"></i>`).join('');
      const lastPast = data.frames.map((f) => f.nowcast).lastIndexOf(false);
      st.idx = Math.max(0, lastPast);
      show(st.idx);
    }

    function show(i) {
      const { data } = st;
      st.layers.forEach((l, j) => l.classList.toggle('on', j === i));
      map.querySelectorAll('.rd-ticks i').forEach((t, j) => t.classList.toggle('on', j <= i));
      const f = data.frames[i];
      const t = new Date(f.time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      map.querySelector('.rd-time').textContent = f.nowcast ? `${t} forecast` : t;
    }

    // Plays the loop: 0.5 s per frame, with a pause on the latest image.
    function tick() {
      if (!st.data || !st.layers.length) return;
      const lastPast = st.data.frames.map((f) => f.nowcast).lastIndexOf(false);
      st.idx = (st.idx + 1) % st.layers.length;
      show(st.idx);
      st.timer = setTimeout(tick, st.idx === lastPast ? 2000 : st.idx === st.layers.length - 1 ? 1200 : 500);
    }

    st.rebuild = (all) => {
      if (!st.data || !map.clientWidth) return;
      clearTimeout(st.timer);
      if (all) buildBase();
      buildFrames();
      st.timer = setTimeout(tick, 2000);
    };

    let rt = 0;
    const ro = new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => st.rebuild(true), 200); });
    ro.observe(map);
    let light = document.body.classList.contains('theme-light');
    const themeWatch = new MutationObserver(() => {
      const now = document.body.classList.contains('theme-light');
      if (now !== light) { light = now; st.rebuild(true); }
    });
    themeWatch.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    ctx.onCleanup(() => { clearTimeout(st.timer); clearTimeout(rt); ro.disconnect(); themeWatch.disconnect(); });
  },
  render(body, d, ctx) {
    const st = ctx._radar;
    ctx.setSubtitle(d.place || '');
    body.querySelector('[data-status]').innerHTML = '';
    const key = `${d.lat},${d.lon}`;
    const frames = d.frames.map((f) => f.path).join();
    const placeChanged = key !== st.key;
    if (!placeChanged && st.frames === frames) return;
    st.data = d;
    st.key = key;
    st.frames = frames;
    st.rebuild(placeChanged || !body.querySelector('.rd-base img'));
  },
});
