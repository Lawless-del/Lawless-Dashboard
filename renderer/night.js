// Night mode: during the hours set in Settings › Display, the dashboard dims down to a big clock.
// A tap, mouse move or key press brings the full dashboard back for a minute, then it goes dark again.
// The auto-updater runs in the main process and doesn't care what the screen shows.
(function () {
  const WAKE_MS = 60 * 1000;
  let overlay = null;
  let timeEl = null;
  let dateEl = null;
  let settings = { enabled: false, start: '22:00', end: '06:00', dim: 0.5 };
  let awakeUntil = 0;
  let previewUntil = 0;
  let swallow = false;
  let quietUntil = 0; // ignore the mouse settling right after "Try it"
  let tick = null;

  const minutes = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

  // True when "now" is inside start–end. Handles schedules that cross midnight (22:00 → 06:00).
  function inWindow(now, start, end) {
    const s = minutes(start);
    const e = minutes(end);
    const m = now.getHours() * 60 + now.getMinutes();
    if (s === e) return false;
    return s < e ? m >= s && m < e : m >= s || m < e;
  }

  function scheduled(now = new Date()) {
    return !!settings.enabled && inWindow(now, settings.start, settings.end);
  }

  // Clock format follows the first clock widget's options when there is one.
  function clockOptions() {
    const w = (window.App?.cfg?.widgets || []).find((x) => x.type === 'clock' && x.enabled !== false);
    return w?.options || {};
  }

  function render() {
    const now = new Date();
    const o = clockOptions();
    const t = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: o.hour12 !== false, timeZone: o.timeZone });
    const [time, ampm = ''] = t.split(' ');
    timeEl.innerHTML = `${time}<span class="ampm">${ampm}</span>`;
    dateEl.textContent = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', timeZone: o.timeZone });
    // Move the clock a little each minute so a wall-mounted screen doesn't burn in.
    const k = now.getHours() * 60 + now.getMinutes();
    overlay.style.setProperty('--nx', `${((k * 37) % 21) - 10}vw`);
    overlay.style.setProperty('--ny', `${((k * 53) % 17) - 8}vh`);
  }

  function update() {
    const now = Date.now();
    const b = document.body.classList;
    const busy = b.contains('settings-open') || b.contains('editing') || b.contains('karaoke-on'); // karaoke stays up past bedtime
    const on = !busy && now >= awakeUntil && (now < previewUntil || scheduled());
    if (on && !document.body.classList.contains('night')) render();
    document.body.classList.toggle('night', on);
    overlay.style.setProperty('--night-dim', settings.dim ?? 0.5);
    if (on) render();
  }

  function wake() {
    if (!document.body.classList.contains('night')) {
      // Already awake: keep it awake while someone is using it during night hours.
      if (scheduled() || Date.now() < previewUntil) awakeUntil = Date.now() + WAKE_MS;
      return;
    }
    previewUntil = 0;
    awakeUntil = Date.now() + WAKE_MS;
    update();
  }

  function init() {
    overlay = document.createElement('div');
    overlay.id = 'night';
    overlay.innerHTML = '<div class="night-clock"><div class="night-time"></div><div class="night-date"></div></div>';
    document.body.appendChild(overlay);
    timeEl = overlay.querySelector('.night-time');
    dateEl = overlay.querySelector('.night-date');

    // The tap that wakes the dashboard only wakes it: it doesn't also press what's under the finger.
    document.addEventListener('pointerdown', (e) => {
      swallow = document.body.classList.contains('night');
      if (swallow) { e.preventDefault(); e.stopPropagation(); }
      wake();
    }, true);
    const block = (e) => { if (swallow) { e.preventDefault(); e.stopPropagation(); } };
    document.addEventListener('mousedown', block, true);
    document.addEventListener('touchstart', block, { capture: true, passive: false });
    document.addEventListener('click', (e) => { block(e); swallow = false; }, true);
    document.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && Date.now() > quietUntil) wake(); }, true);
    document.addEventListener('keydown', (e) => {
      if (!document.body.classList.contains('night')) { wake(); return; }
      e.preventDefault(); e.stopPropagation();
      wake();
    }, true);

    apply(window.App?.cfg?.display?.night);
    tick = setInterval(update, 15 * 1000);
  }

  function apply(n) {
    settings = { enabled: false, start: '22:00', end: '06:00', dim: 0.5, ...(n || {}) };
    if (overlay) update();
  }

  // Settings › "Try it": show the night view now; any tap or mouse move ends it.
  function preview() {
    previewUntil = Date.now() + 10 * 60 * 1000;
    quietUntil = Date.now() + 1500;
    awakeUntil = 0;
    update();
  }

  window.Night = { init, apply, preview, update, wake, inWindow, isOn: () => document.body.classList.contains('night') };
})();
