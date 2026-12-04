// Slow, always-on motion drawn on the shared animation clock (see Dashboard.tick in core.js) instead of as CSS
// animations. A CSS animation makes the screen redraw 60 times a second even when it only moves a hair, which
// kept the GPU busy and the PC warm. These follow exactly the same paths and timing as the old CSS:
//  - the background glow drifts (38 s, 46 s and 52 s, ease-in-out, back and forth), redrawn 10 times a second;
//  - the radio equalizer bars bounce while music plays, 30 times a second.
// Low power mode keeps the background still and the bars at 15 frames a second.
window.Motion = (() => {
  // CSS "ease-in-out": cubic-bezier(.42, 0, .58, 1).
  function ease(x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const bx = (t) => 3 * (1 - t) * (1 - t) * t * 0.42 + 3 * (1 - t) * t * t * 0.58 + t * t * t;
    let lo = 0;
    let hi = 1;
    let t = x;
    for (let i = 0; i < 20; i++) { if (bx(t) < x) lo = t; else hi = t; t = (lo + hi) / 2; }
    return 3 * (1 - t) * t * t + t * t * t;
  }
  // Progress (0..1, eased) of an "infinite alternate" animation, seconds in.
  function alternate(sec, dur) {
    const cycles = Math.max(0, sec) / dur;
    const n = Math.floor(cycles);
    const p = cycles - n;
    return ease(n % 2 ? 1 - p : p);
  }

  // ---- Background glow ----
  const DRIFT = [{ dur: 38, delay: 0 }, { dur: 46, delay: -12 }, { dur: 52, delay: 0 }];
  const t0 = performance.now();
  let glows = null;
  let still = null; // last "still" state, so a stopped background is only reset once
  function drift(now) {
    glows = glows || [...document.querySelectorAll('.bg i')];
    const body = document.body.classList;
    const stop = body.contains('static-bg') || body.contains('low-power');
    if (stop) {
      if (still !== true) glows.forEach((g) => { g.style.transform = ''; });
      still = true;
      return;
    }
    still = false;
    const sec = (now - t0) / 1000;
    glows.forEach((g, i) => {
      const k = alternate(sec - DRIFT[i].delay, DRIFT[i].dur);
      g.style.transform = `translate(${(8 * k).toFixed(3)}vmax, ${(6 * k).toFixed(3)}vmax) scale(${(1 + 0.15 * k).toFixed(4)})`;
    });
  }

  // ---- Radio equalizer ----
  const EQ = [{ dur: 1.1, delay: 0 }, { dur: 0.8, delay: -0.3 }, { dur: 1.3, delay: -0.6 }, { dur: 0.9, delay: -0.2 }, { dur: 1.2, delay: -0.8 }];
  const started = new WeakMap();
  function equalizer(now) {
    document.querySelectorAll('.lofi .eq').forEach((eq) => {
      const playing = eq.closest('.lofi').classList.contains('playing');
      const bars = eq.children;
      if (!playing) {
        if (started.has(eq)) { started.delete(eq); for (const b of bars) { b.style.height = ''; b.style.transition = ''; } }
        return;
      }
      if (!started.has(eq)) started.set(eq, now);
      const sec = (now - started.get(eq)) / 1000;
      for (let i = 0; i < bars.length; i++) {
        const { dur, delay } = EQ[i % EQ.length];
        bars[i].style.transition = 'none';
        bars[i].style.height = `${(12 + 88 * alternate(sec - delay, dur)).toFixed(2)}%`;
      }
    });
  }

  Dashboard.tick(drift, 10, { decor: true });
  Dashboard.tick(equalizer, 30);
  return { ease, alternate };
})();
