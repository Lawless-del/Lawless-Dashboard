// Spotify now playing, with play/pause and skip (skip and pause need Spotify Premium).
// Set up in Settings › Spotify: paste your Client ID and press Connect. No config editing needed.
Dashboard.register('spotify', {
  title: 'Spotify',
  source: 'spotify',
  refreshSeconds: 5,
  defaultSize: [2, 1],
  defaults: {},
  mount(body, ctx) {
    body.innerHTML = `<div class="sp-bg"></div>
      <div class="spf">
        <div class="spf-art"><div class="spf-ph"></div></div>
        <div class="spf-meta">
          <div class="spf-title"></div><div class="spf-artist"></div><div class="spf-album"></div>
          <div class="spf-prog"><span class="spf-t0"></span><div class="spf-bar"><i></i></div><span class="spf-t1"></span></div>
          <div class="spf-ctl">
            <button data-act="previous" title="Previous"><svg viewBox="0 0 24 24"><path d="M6 5h2v14H6zM20 5v14L9 12z" fill="currentColor"/></svg></button>
            <button data-act="toggle" class="main" title="Play / pause"><svg viewBox="0 0 24 24"><path class="ic-play" d="M8 5v14l11-7z" fill="currentColor"/><path class="ic-pause" d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg></button>
            <button data-act="next" title="Next"><svg viewBox="0 0 24 24"><path d="M16 5h2v14h-2zM4 5v14l11-7z" fill="currentColor"/></svg></button>
            <button data-act="karaoke" class="ky-btn" title="Karaoke: show the lyrics (K)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 7h9M4 11h9M4 15h5"/><path d="M17 17V6l3.5-1" /><circle cx="15.2" cy="17" r="1.9"/></svg></button>
            <span class="spf-dev"></span>
          </div>
        </div>
      </div>
      <div data-status></div>`;
    const st = { d: null, tick: 0 };
    ctx._spotify = st;
    const fmt = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    // Moves the progress bar every second between refreshes.
    st.paint = () => {
      const d = st.d;
      if (!d || d.idle || d.notConfigured) return;
      const pos = Math.min(d.duration, d.progress + (d.playing ? Date.now() - d.at : 0));
      body.querySelector('.spf-bar i').style.width = `${d.duration ? (pos / d.duration) * 100 : 0}%`;
      body.querySelector('.spf-t0').textContent = fmt(pos);
      body.querySelector('.spf-t1').textContent = fmt(d.duration);
    };
    st.tick = setInterval(st.paint, 1000);
    body.querySelector('.spf-ctl').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (b?.dataset.act === 'karaoke') { window.Karaoke.show(); return; }
      if (!b || !st.d) return;
      const action = b.dataset.act === 'toggle' ? (st.d.playing ? 'pause' : 'play') : b.dataset.act;
      try {
        const d = await window.dashboard.getData('spotify', { action });
        Dashboard.widgets.spotify.render(body, d, ctx);
        setTimeout(() => ctx.refresh && ctx.refresh(), 700); // Spotify takes a moment to switch tracks
      } catch (err) {
        window.LayoutEditor.toast(String(err.message).replace(/^.*?Error: /, ''), true);
      }
    });
    ctx.onCleanup(() => clearInterval(st.tick));
  },
  render(body, d, ctx) {
    const { esc } = Dashboard;
    const st = ctx._spotify;
    st.d = d;
    const status = body.querySelector('[data-status]');
    const main = body.querySelector('.spf');
    if (d.notConfigured) {
      main.hidden = true;
      ctx.setSubtitle('');
      status.innerHTML = `<div class="status">${d.notConfigured === 'clientId'
        ? 'Spotify isn\'t set up yet.<br>Open Settings (S) › Spotify and paste your Client ID.'
        : 'Almost there. Open Settings (S) › Spotify and press Connect.'}</div>`;
      return;
    }
    if (d.idle) {
      main.hidden = true;
      ctx.setSubtitle(d.device || '');
      status.innerHTML = '<div class="status">Nothing playing on Spotify.<br><span class="muted">Start something on your phone or PC and it shows up here.</span></div>';
      body.querySelector('.sp-bg').style.backgroundImage = '';
      return;
    }
    status.innerHTML = '';
    main.hidden = false;
    ctx.setSubtitle(d.playing ? 'Now playing' : 'Paused');
    body.querySelector('.spf-title').textContent = d.title || '';
    body.querySelector('.spf-artist').textContent = d.artist || '';
    body.querySelector('.spf-album').textContent = d.album || '';
    body.querySelector('.spf-dev').textContent = d.device ? `on ${d.device}` : '';
    body.querySelector('.spf').classList.toggle('playing', !!d.playing);
    const art = body.querySelector('.spf-art');
    if (d.art && art.dataset.src !== d.art) {
      art.dataset.src = d.art;
      art.innerHTML = `<img src="${esc(d.art)}" alt="">`;
      body.querySelector('.sp-bg').style.backgroundImage = `url("${d.art.replace(/"/g, '')}")`;
    } else if (!d.art) { art.innerHTML = '<div class="spf-ph"></div>'; delete art.dataset.src; }
    st.paint();
  },
});
