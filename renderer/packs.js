// The effect layer floats over the widgets (it never takes taps) and pauses in night mode and with Moving background off.
// Theme packs: seasonal and holiday looks that switch on by date (snow in December, bats in October...).
// Each pack has colors like a theme plus a light background effect drawn behind the widgets.
// display.pack in config.json: unset or "auto" = by date, "off" = never, or a pack name to keep one on.
// Add your own: give it colors, an effect, and a when(date) that says which days it's on.
window.Packs = (() => {
  const md = (d) => (d.getMonth() + 1) * 100 + d.getDate(); // Dec 25 -> 1225
  const between = (a, b) => (d) => (a <= b ? md(d) >= a && md(d) <= b : md(d) >= a || md(d) <= b);
  function thanksgiving(year) { // 4th Thursday of November
    const first = new Date(year, 10, 1).getDay();
    return new Date(year, 10, 1 + ((4 - first + 7) % 7) + 21);
  }
  const thanksgivingWeek = (d) => {
    const t = thanksgiving(d.getFullYear());
    const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    return day >= new Date(t.getFullYear(), 10, t.getDate() - 6) && day <= new Date(t.getFullYear(), 10, t.getDate() + 1);
  };

  // Holidays come first so they win over the season around them.
  const list = {
    newyear: { name: "New Year's", accent: '#fbbf24', accent2: '#f8fafc', accent3: '#c084fc', background: '#08070f', effect: 'fireworks', when: between(1231, 101), dates: 'Dec 31 – Jan 1' },
    christmas: { name: 'Christmas', accent: '#f87171', accent2: '#4ade80', accent3: '#fde68a', background: '#070d0a', effect: 'snow', when: between(1201, 1226), dates: 'Dec 1 – 26' },
    valentines: { name: "Valentine's", accent: '#fb7185', accent2: '#f0abfc', accent3: '#fda4af', background: '#12060b', effect: 'hearts', when: between(207, 214), dates: 'Feb 7 – 14' },
    stpatricks: { name: "St. Patrick's", accent: '#4ade80', accent2: '#facc15', accent3: '#22c55e', background: '#03100a', effect: 'clovers', when: between(314, 317), dates: 'Mar 14 – 17' },
    july4: { name: 'Fourth of July', accent: '#f87171', accent2: '#60a5fa', accent3: '#f8fafc', background: '#060914', effect: 'fireworks', when: between(701, 704), dates: 'Jul 1 – 4' },
    halloween: { name: 'Halloween', accent: '#fb923c', accent2: '#a855f7', accent3: '#84cc16', background: '#0a0510', effect: 'bats', when: between(1015, 1031), dates: 'Oct 15 – 31' },
    thanksgiving: { name: 'Thanksgiving', accent: '#f59e0b', accent2: '#dc2626', accent3: '#a16207', background: '#110904', effect: 'leaves', when: thanksgivingWeek, dates: 'Thanksgiving week' },
    winter: { name: 'Winter', accent: '#93c5fd', accent2: '#c4b5fd', accent3: '#e0f2fe', background: '#050a14', effect: 'snow', when: between(1227, 228), dates: 'Dec 27 – Feb' },
    spring: { name: 'Spring', accent: '#f9a8d4', accent2: '#86efac', accent3: '#fde68a', background: '#0b0910', effect: 'petals', when: between(301, 531), dates: 'Mar – May' },
    summer: { name: 'Summer', accent: '#fbbf24', accent2: '#fb7185', accent3: '#38bdf8', background: '#0f0a05', effect: 'fireflies', when: between(601, 831), dates: 'Jun – Aug' },
    fall: { name: 'Fall', accent: '#fb923c', accent2: '#facc15', accent3: '#b45309', background: '#100904', effect: 'leaves', when: between(901, 1130), dates: 'Sep – Nov' },
  };

  function forDate(d = new Date()) {
    return Object.keys(list).find((k) => list[k].when(d)) || null;
  }
  // The pack showing right now for these display settings, or null.
  function current(disp, d = new Date()) {
    const mode = disp?.pack;
    if (mode === 'off') return null;
    if (mode && mode !== 'auto') return list[mode] ? mode : null;
    return forDate(d);
  }

  // ---- Background effects ----
  const rand = (a, b) => a + Math.random() * (b - a);
  const EFFECTS = {
    snow: { count: 80, make: (w, h, top) => ({ x: rand(0, w), y: top ? rand(-h, 0) : rand(0, h), r: rand(1, 3.4), vy: rand(0.25, 0.8), sway: rand(0, 6.28) }),
      step(p, t) { p.y += p.vy * (0.6 + p.r / 3); p.x += Math.sin(t / 1600 + p.sway) * 0.35; },
      draw(c, p) { c.globalAlpha = 0.3 + p.r / 8; c.fillStyle = '#fff'; c.beginPath(); c.arc(p.x, p.y, p.r, 0, 6.29); c.fill(); } },
    fireflies: { count: 36, make: (w, h) => ({ x: rand(0, w), y: rand(0, h), r: rand(1.2, 2.6), a: rand(0, 6.28), sp: rand(0.15, 0.4), ph: rand(0, 6.28) }),
      step(p, t) { p.a += rand(-0.08, 0.08); p.x += Math.cos(p.a) * p.sp; p.y += Math.sin(p.a) * p.sp; },
      draw(c, p, t, col) { c.globalAlpha = 0.25 + 0.5 * Math.max(0, Math.sin(t / 900 + p.ph)); c.fillStyle = col.accent; c.shadowColor = col.accent; c.shadowBlur = 12; c.beginPath(); c.arc(p.x, p.y, p.r, 0, 6.29); c.fill(); c.shadowBlur = 0; },
      wrap: true },
  };
  // Falling, rising or flying emoji (leaves, hearts, bats...).
  const glyph = (chars, { count = 18, size = [16, 30], dir = 'down', speed = [0.3, 0.8], spin = true, alpha = 0.45 } = {}) => ({
    count,
    make: (w, h, top) => ({
      x: rand(0, w), y: top ? (dir === 'up' ? h + rand(0, h * 0.3) : rand(-h * 0.3, -20)) : rand(0, h),
      s: rand(size[0], size[1]), v: rand(speed[0], speed[1]), rot: rand(0, 6.28), vr: spin ? rand(-0.012, 0.012) : 0,
      sway: rand(0, 6.28), ch: chars[Math.floor(Math.random() * chars.length)],
    }),
    step(p, t) {
      if (dir === 'side') { p.x += p.v * 1.6; p.y += Math.sin(t / 500 + p.sway) * 0.6; } else { p.y += dir === 'up' ? -p.v : p.v; p.x += Math.sin(t / 1400 + p.sway) * 0.5; }
      p.rot += p.vr;
    },
    draw(c, p) { c.globalAlpha = alpha; c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.font = `${p.s}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(p.ch, 0, 0); c.restore(); },
    dir,
  });
  EFFECTS.leaves = glyph(['🍂', '🍁', '🍂'], { count: 16 });
  EFFECTS.petals = glyph(['🌸', '🌸', '💮'], { count: 18, size: [12, 22] });
  EFFECTS.hearts = glyph(['💗', '💕', '❤️'], { count: 16, dir: 'up', spin: false, size: [14, 26] });
  EFFECTS.clovers = glyph(['🍀', '☘️'], { count: 14 });
  EFFECTS.bats = glyph(['🦇', '🦇', '🦇', '🎃'], { count: 9, dir: 'side', spin: false, speed: [0.4, 0.9], size: [18, 34], alpha: 0.42 });
  // Fireworks: a burst every couple of seconds.
  EFFECTS.fireworks = {
    count: 0,
    bursts: [],
    tick(c, w, h, t, col) {
      if (!this.next || t > this.next) {
        this.next = t + rand(900, 2400);
        const x = rand(w * 0.1, w * 0.9);
        const y = rand(h * 0.1, h * 0.5);
        const color = [col.accent, col.accent2, col.accent3][Math.floor(Math.random() * 3)];
        const n = 46;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * 6.283;
          const sp = rand(1.2, 2.8);
          this.bursts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, color });
        }
      }
      for (const p of this.bursts) {
        p.x += p.vx; p.y += p.vy; p.vy += 0.025; p.vx *= 0.985; p.vy *= 0.985; p.life -= 0.012;
        c.globalAlpha = Math.max(0, p.life) * 0.7; c.fillStyle = p.color;
        c.beginPath(); c.arc(p.x, p.y, 1.8, 0, 6.29); c.fill();
      }
      this.bursts = this.bursts.filter((p) => p.life > 0);
    },
  };

  // ---- Live weather & time of day ----
  // Uses the weather widget's data source (your location in Settings), refreshed every 10 minutes.
  let live = { at: 0, weather: null, error: '' };
  async function refreshLive(onChange) {
    if (Date.now() - live.at < 9 * 60 * 1000) return;
    live.at = Date.now();
    try {
      const d = await window.dashboard.getData('weather', { days: 1 });
      live.weather = d.current;
      live.place = d.place;
      live.error = '';
    } catch (e) {
      live.error = String(e.message || e).replace(/^.*?Error: /, '');
    }
    onChange?.();
  }
  function phase(now = Date.now()) {
    const w = live.weather;
    const W = 45 * 60 * 1000;
    if (w?.sunrise && w?.sunset) {
      // Today's times; shift by days if the dashboard has been up a while.
      const day = 86400000;
      const rise = w.sunrise + Math.round((now - w.sunrise) / day) * day;
      const set = w.sunset + Math.round((now - w.sunset) / day) * day;
      if (Math.abs(now - rise) <= W) return 'dawn';
      if (Math.abs(now - set) <= W) return 'dusk';
      return now > rise && now < set ? 'day' : 'night';
    }
    const h = new Date(now).getHours();
    return h >= 6 && h < 8 ? 'dawn' : h >= 8 && h < 18 ? 'day' : h >= 18 && h < 20 ? 'dusk' : 'night';
  }
  function condition(code) {
    if (code == null) return 'clear';
    if (code >= 95) return 'storm';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return code <= 57 ? 'drizzle' : 'rain';
    if (code === 45 || code === 48) return 'fog';
    if (code === 3) return 'overcast';
    if (code === 2) return 'cloudy';
    return 'clear';
  }
  const PHASES = {
    dawn: { accent: '#fdba74', accent2: '#f9a8d4', accent3: '#fde68a', background: '#120b14', label: 'Dawn' },
    day: { accent: '#7dd3fc', accent2: '#fde68a', accent3: '#a5f3fc', background: '#06101c', label: 'Day' },
    dusk: { accent: '#fb923c', accent2: '#a78bfa', accent3: '#f472b6', background: '#0e0814', label: 'Dusk' },
    night: { accent: '#818cf8', accent2: '#38bdf8', accent3: '#c4b5fd', background: '#04060e', label: 'Night' },
  };
  const WEATHER = {
    clear: { label: 'Clear', fx: { day: ['sun'], dawn: ['sun'], dusk: ['stars'], night: ['stars'] } },
    cloudy: { label: 'Partly cloudy', fx: { day: ['sun', 'clouds'], dawn: ['clouds'], dusk: ['clouds'], night: ['stars', 'clouds'] } },
    overcast: { label: 'Cloudy', colors: { accent: '#cbd5e1', accent2: '#94a3b8' }, fx: ['clouds'] },
    fog: { label: 'Fog', colors: { accent: '#e2e8f0', accent2: '#94a3b8', background: '#0a0c10' }, fx: ['fog'] },
    drizzle: { label: 'Drizzle', colors: { accent: '#93c5fd', accent2: '#94a3b8' }, fx: ['clouds', 'drizzle'] },
    rain: { label: 'Rain', colors: { accent: '#60a5fa', accent2: '#94a3b8', background: '#04070c' }, fx: ['clouds', 'rain'] },
    storm: { label: 'Thunderstorm', colors: { accent: '#a5b4fc', accent2: '#facc15', background: '#030509' }, fx: ['clouds', 'rain', 'lightning'] },
    snow: { label: 'Snow', colors: { accent: '#e0f2fe', accent2: '#c4b5fd' }, fx: ['snow'] },
  };
  function liveLook(now = Date.now()) {
    const ph = phase(now);
    const cond = condition(live.weather?.code);
    const wx = WEATHER[cond];
    const fx = Array.isArray(wx.fx) ? wx.fx : wx.fx[ph];
    const colors = { ...PHASES[ph], ...(wx.colors || {}) };
    if (ph === 'night' && wx.colors?.background == null) colors.background = PHASES.night.background;
    return { key: 'live', name: `${wx.label}, ${PHASES[ph].label.toLowerCase()}`, ...colors, effects: fx, phase: ph, condition: cond };
  }

  // What to show for these display settings: { key, name, accent, accent2, accent3, background, effects } or null.
  function resolve(disp, onChange) {
    if (disp?.pack === 'live') {
      refreshLive(onChange);
      return liveLook();
    }
    const k = current(disp);
    return k ? { key: k, ...list[k], effects: [list[k].effect] } : null;
  }

  // ---- More effects for live weather ----
  EFFECTS.rain = { count: 110, make: (w, h, top) => ({ x: rand(-50, w), y: top ? rand(-h * 0.3, 0) : rand(0, h), l: rand(10, 22), v: rand(9, 15) }),
    step(p) { p.y += p.v; p.x += p.v * 0.18; },
    draw(c, p) { c.globalAlpha = 0.28; c.strokeStyle = '#bfdbfe'; c.lineWidth = 1.1; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.l * 0.18, p.y - p.l); c.stroke(); } };
  EFFECTS.drizzle = { ...EFFECTS.rain, count: 50, make: (w, h, top) => ({ x: rand(-50, w), y: top ? rand(-h * 0.3, 0) : rand(0, h), l: rand(6, 11), v: rand(5, 8) }) };
  EFFECTS.stars = { count: 90, make: (w, h) => ({ x: rand(0, w), y: rand(0, h * 0.75), r: rand(0.4, 1.4), ph: rand(0, 6.28), sp: rand(600, 1800) }),
    step() {}, wrap: true,
    draw(c, p, t) { c.globalAlpha = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(t / p.sp + p.ph)); c.fillStyle = '#fff'; c.beginPath(); c.arc(p.x, p.y, p.r, 0, 6.29); c.fill(); } };
  EFFECTS.clouds = { count: 7, make: (w, h, top) => ({ x: top ? -w * 0.4 : rand(-w * 0.2, w), y: rand(-h * 0.05, h * 0.45), r: rand(w * 0.12, w * 0.25), v: rand(0.08, 0.22) }),
    step(p) { p.x += p.v; },
    draw(c, p) { const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r); g.addColorStop(0, 'rgba(203,213,225,.10)'); g.addColorStop(1, 'rgba(203,213,225,0)'); c.globalAlpha = 1; c.fillStyle = g; c.beginPath(); c.ellipse(p.x, p.y, p.r * 1.6, p.r * 0.7, 0, 0, 6.29); c.fill(); },
    out: (p, w) => p.x - p.r * 1.6 > w };
  EFFECTS.fog = { count: 9, make: (w, h, top) => ({ x: top ? -w * 0.5 : rand(-w * 0.3, w), y: rand(h * 0.1, h), r: rand(w * 0.2, w * 0.35), v: rand(0.05, 0.15) }),
    step(p) { p.x += p.v; },
    draw(c, p) { const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r); g.addColorStop(0, 'rgba(226,232,240,.12)'); g.addColorStop(1, 'rgba(226,232,240,0)'); c.globalAlpha = 1; c.fillStyle = g; c.beginPath(); c.ellipse(p.x, p.y, p.r * 1.8, p.r * 0.5, 0, 0, 6.29); c.fill(); },
    out: (p, w) => p.x - p.r * 1.8 > w };
  EFFECTS.sun = { count: 1, make: (w, h) => ({ x: w * 0.88, y: h * 0.06 }), step() {}, wrap: true,
    draw(c, p, t, col) { const r = Math.min(innerWidth, innerHeight) * (0.42 + 0.03 * Math.sin(t / 3000)); const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); g.addColorStop(0, 'rgba(253,230,138,.20)'); g.addColorStop(1, 'rgba(253,230,138,0)'); c.globalAlpha = 1; c.fillStyle = g; c.fillRect(0, 0, innerWidth, innerHeight); } };
  // Lightning: now and then a bolt and a flash.
  EFFECTS.lightning = {
    count: 0,
    tick(c, w, h, t) {
      if (!this.next) this.next = t + rand(3000, 8000);
      if (t > this.next) {
        this.next = t + rand(5000, 14000);
        this.flash = 1;
        let x = rand(w * 0.15, w * 0.85);
        let y = 0;
        this.bolt = [[x, y]];
        while (y < h * rand(0.5, 0.8)) { x += rand(-40, 40); y += rand(25, 60); this.bolt.push([x, y]); }
      }
      if (this.flash > 0) {
        c.globalAlpha = this.flash * 0.14; c.fillStyle = '#e0e7ff'; c.fillRect(0, 0, w, h);
        c.globalAlpha = Math.min(1, this.flash * 1.4); c.strokeStyle = '#f8fafc'; c.lineWidth = 2; c.shadowColor = '#c7d2fe'; c.shadowBlur = 18;
        c.beginPath(); this.bolt.forEach(([bx, by], i) => (i ? c.lineTo(bx, by) : c.moveTo(bx, by))); c.stroke(); c.shadowBlur = 0;
        this.flash -= 0.06;
      }
    },
  };

  let canvas = null;
  let ctx = null;
  let running = ''; // effect names joined
  let layers = []; // [{ fx, parts }]
  let raf = 0;
  let last = 0;
  let colors = {};

  function size() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (t - last < 33) return; // about 30 frames a second is plenty
    last = t;
    const quiet = document.hidden || document.body.classList.contains('night') || document.body.classList.contains('static-bg');
    canvas.style.display = quiet ? 'none' : '';
    if (quiet) return;
    const w = innerWidth;
    const h = innerHeight;
    ctx.clearRect(0, 0, w, h);
    for (const layer of layers) {
      const { fx, parts } = layer;
      if (fx.tick) { fx.tick(ctx, w, h, t, colors); continue; }
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        fx.step(p, t);
        const out = fx.out ? fx.out(p, w, h) : p.y > h + 40 || p.y < -h * 0.4 - 40 || p.x < -60 || p.x > w + 60;
        if (fx.wrap) { p.x = (p.x + w) % w; p.y = (p.y + h) % h; } else if (out) parts[i] = fx.make(w, h, true);
        fx.draw(ctx, parts[i], t, colors);
      }
    }
    ctx.globalAlpha = 1;
  }

  // names: one effect name or a list (e.g. ['clouds', 'rain', 'lightning']).
  function setEffect(names, cols) {
    colors = cols || {};
    const list2 = (Array.isArray(names) ? names : [names]).filter((n) => EFFECTS[n]);
    const key = list2.join(',');
    if (key === running) return;
    running = key;
    cancelAnimationFrame(raf);
    if (!list2.length) { if (canvas) canvas.remove(); canvas = null; layers = []; return; }
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.className = 'pack-fx';
      document.body.appendChild(canvas);
      ctx = canvas.getContext('2d');
      window.addEventListener('resize', () => canvas && size());
    }
    size();
    layers = list2.map((n) => {
      const fx = EFFECTS[n];
      fx.bursts = []; fx.next = 0; fx.flash = 0;
      return { fx, parts: Array.from({ length: fx.count }, () => fx.make(innerWidth, innerHeight, false)) };
    });
    raf = requestAnimationFrame(frame);
  }

  const liveInfo = () => ({ ...live, look: liveLook() });

  return { list, current, forDate, resolve, setEffect, thanksgiving, liveInfo, _test: { phase, condition, liveLook, setLive: (w) => { live = { at: Date.now(), weather: w, error: '' }; } } };
})();
