// Karaoke mode: the words of whatever is playing on Spotify, lit up line by line as they're sung.
// Lyrics come from LRCLIB (src/lyrics.js). Open it full screen with K, the lyrics button on the Spotify widget,
// "Hey Dashboard, karaoke mode", or the phone remote. Esc, K, a click or "Hey Dashboard, stop karaoke" closes it.
// The Lyrics widget (widgets/lyrics.js) shows the same thing in a tile, using Karaoke.view().
window.Karaoke = (() => {
  const D = window.Dashboard;
  // Spotify reports where the song was a moment ago, so look slightly ahead and the line lights as it's sung.
  const LEAD = 0.35;
  const POLL_MS = 4000;

  // Seconds into the song right now, from the last Spotify reading.
  function position(d) {
    if (!d || !d.duration) return 0;
    const ms = d.progress + (d.playing ? Date.now() - d.at : 0);
    return Math.min(d.duration, Math.max(0, ms)) / 1000 + (d.playing ? LEAD : 0);
  }
  // Index of the line being sung at t seconds (-1 before the first one).
  function lineAt(lines, t) {
    let lo = 0;
    let hi = lines.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lines[mid].t <= t) { found = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return found;
  }
  // A long intro gets a "♪" line of its own, so the first words don't sit lit before they're sung.
  function withIntro(lines) {
    if (!lines.length || lines[0].t < 3 || !lines[0].text) return lines;
    return [{ t: 0, text: '' }, ...lines];
  }

  // A scrolling lyrics view inside `box`. big: the full-screen look, with the karaoke color wipe.
  // update(d) takes the 'lyrics' data source's answer; frame() moves things along (call it on the animation clock).
  function view(box, { big = false } = {}) {
    box.classList.add('ky-view');
    if (big) box.classList.add('big');
    box.innerHTML = '<div class="ky-lines"></div><div class="ky-msg" hidden></div>';
    const list = box.querySelector('.ky-lines');
    const msg = box.querySelector('.ky-msg');
    const st = { d: null, key: '', lines: null, plain: null, els: [], at: -2, y: null };

    function say(html) {
      list.innerHTML = '';
      st.els = []; st.lines = null; st.plain = null; st.at = -2;
      msg.innerHTML = html;
      msg.hidden = false;
    }
    function build(lines, plain) {
      msg.hidden = true;
      st.lines = lines; st.plain = plain; st.at = -2; st.y = null;
      const text = lines ? lines.map((l) => l.text) : plain;
      list.innerHTML = text.map((t) => `<p class="ky-line${t ? '' : ' gap'}">${t ? D.esc(t) : '♪'}</p>`).join('')
        + (plain ? '<div class="ky-note">These lyrics aren\'t timed, so they scroll along with the song.</div>' : '');
      st.els = [...list.children].filter((e) => e.classList.contains('ky-line'));
      list.style.transition = 'none';
      requestAnimationFrame(() => { list.style.transition = ''; });
    }

    function update(d) {
      st.d = d;
      if (d.notConfigured) { st.key = ''; say('Spotify isn\'t connected yet.<br><span>Open Settings (S) › Spotify to connect it.</span>'); return; }
      if (d.idle || !d.title) { st.key = ''; say('Nothing playing on Spotify.<br><span>Start a song and the words show up here.</span>'); return; }
      if (d.episode) { st.key = ''; say('This is a podcast, so there are no lyrics to show.'); return; }
      const ly = d.lyrics || {};
      const key = `${d.id}|${d.title}|${ly.found}|${!!ly.synced}|${!!ly.instrumental}|${ly.error || ''}`;
      if (key === st.key) return;
      st.key = key;
      if (ly.synced?.some((l) => l.text)) build(withIntro(ly.synced), null);
      else if (ly.instrumental) say('<b>♪</b><br>Instrumental');
      else if (ly.plain?.length) build(null, ly.plain);
      else if (ly.error) say(`Couldn't load the lyrics.<br><span>${D.esc(ly.error)}</span>`);
      else say('No lyrics found for this song.<br><span>The lyrics library doesn\'t have it yet.</span>');
    }

    function frame() {
      const d = st.d;
      if (!d || !st.els.length) return;
      const t = position(d);
      let y;
      if (st.lines) {
        const i = lineAt(st.lines, t);
        if (i !== st.at) {
          st.els.forEach((el, n) => {
            el.classList.toggle('now', n === i);
            el.classList.toggle('past', n < i);
            if (n !== i) el.style.removeProperty('--p');
          });
          st.at = i;
        }
        const el = st.els[Math.max(0, i)];
        if (big && i >= 0) {
          // The color sweeps across the line over the time it takes to sing it (at most 6 s, so held notes still finish).
          const start = st.lines[i].t;
          const end = Math.min(st.lines[i + 1]?.t ?? start + 4, start + 6);
          el.style.setProperty('--p', `${Math.min(100, Math.max(0, ((t - start) / Math.max(0.5, end - start - 0.3)) * 100)).toFixed(1)}%`);
        }
        y = box.clientHeight * (big ? 0.42 : 0.4) - (el.offsetTop + el.offsetHeight / 2);
      } else {
        // Untimed lyrics: scroll evenly through the song, with a little time before the words start.
        const frac = d.duration ? Math.min(1, Math.max(0, (t - 8) / (d.duration / 1000 - 20))) : 0;
        y = box.clientHeight * 0.3 - frac * Math.max(0, list.scrollHeight - box.clientHeight * 0.5);
      }
      y = Math.round(y);
      if (y !== st.y) { st.y = y; list.style.transform = `translate3d(0, ${y}px, 0)`; }
    }

    return { update, frame, get data() { return st.d; } };
  }

  // ---- Full screen ----
  let el = null;
  let v = null;
  let open = false;
  let poll = 0;
  let stopTick = null;

  async function load() {
    try {
      const d = await window.dashboard.getData('lyrics', {});
      if (!open) return;
      v.update(d);
      paintHead(d);
    } catch (err) {
      if (!open) return;
      el.querySelector('.ky-sub').textContent = String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    }
  }
  function paintHead(d) {
    const { esc } = D;
    const art = el.querySelector('.ky-art');
    const src = d.title && !d.idle ? d.art : null;
    if (art.dataset.src !== (src || '')) {
      art.dataset.src = src || '';
      art.innerHTML = src ? `<img src="${esc(src)}" alt="">` : '';
      el.querySelector('.ky-bg').style.backgroundImage = src ? `url("${src.replace(/"/g, '')}")` : '';
    }
    el.querySelector('.ky-title').textContent = d.idle || !d.title ? 'Karaoke' : d.title;
    el.querySelector('.ky-sub').textContent = d.idle || !d.title ? '' : [d.artist, d.playing ? '' : 'Paused'].filter(Boolean).join(' · ');
  }
  function bar() {
    const d = v.data;
    const i = el.querySelector('.ky-bar i');
    i.style.width = d && d.duration && !d.idle ? `${((position(d) - (d.playing ? LEAD : 0)) * 100000 / d.duration).toFixed(2)}%` : '0';
  }

  function show() {
    if (open) return;
    open = true;
    window.Night?.wake();
    if (!el) {
      el = document.createElement('div');
      el.className = 'karaoke';
      el.innerHTML = `<div class="ky-bg"></div>
        <header class="ky-head"><div class="ky-art"></div><div><div class="ky-title">Karaoke</div><div class="ky-sub"></div></div>
          <button class="ky-close" title="Close (Esc)">✕</button></header>
        <div class="ky-main"></div>
        <div class="ky-bar"><i></i></div>
        <div class="ky-credit">Lyrics from LRCLIB</div>`;
      el.addEventListener('click', (e) => { if (e.target.closest('.ky-close') || !e.target.closest('.ky-head')) hide(); });
      document.body.appendChild(el);
      v = view(el.querySelector('.ky-main'), { big: true });
    }
    el.querySelector('.ky-main .ky-msg').hidden = false;
    el.querySelector('.ky-main .ky-msg').innerHTML = '<div class="spinner"></div>';
    el.querySelector('.ky-main .ky-lines').innerHTML = '';
    document.body.classList.add('karaoke-on');
    window.Night?.update();
    requestAnimationFrame(() => el.classList.add('on'));
    load();
    poll = setInterval(load, POLL_MS);
    let n = 0;
    stopTick = D.tick(() => { v.frame(); if (!(n++ % 5)) bar(); }, 30);
  }
  function hide() {
    if (!open) return;
    open = false;
    clearInterval(poll);
    if (stopTick) stopTick();
    stopTick = null;
    el.classList.remove('on');
    document.body.classList.remove('karaoke-on');
    window.Night?.wake(); // a minute of dashboard before night mode comes back
    // Start fresh next time, so the last song's words don't flash up.
    setTimeout(() => { if (!open) v.update({ idle: true }); }, 400);
  }
  const toggle = () => (open ? hide() : show());

  document.addEventListener('keydown', (e) => {
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (document.body.classList.contains('night')) return;
    if (e.key === 'k' || e.key === 'K') toggle();
    else if (e.key === 'Escape' && open) hide();
  });

  return { show, hide, toggle, isOpen: () => open, view, position, lineAt };
})();
