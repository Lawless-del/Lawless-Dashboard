// Lofi radio player. Free internet radio streams (no account or keys), or your own music folder.
// Options: stations [{ name, description, url, nowPlayingUrl }], localFolder, volume (0-1), autoplay (true).
// Keys: Space play/pause, Left/Right change station, Up/Down volume. You can also click the buttons.
Dashboard.register('lofi', {
  title: 'Lofi Radio',
  source: 'lofi',
  refreshSeconds: 20,

  mount(body, ctx) {
    const { esc } = Dashboard;
    const o = ctx.options;
    const audio = new Audio();
    audio.preload = 'none';
    audio.volume = Math.min(1, Math.max(0, Number(localStorage.getItem('lofi.volume') ?? o.volume ?? 0.5)));

    const s = {
      audio,
      localTracks: [],
      trackIndex: 0,
      channel: Number(localStorage.getItem('lofi.channel') || 0),
      wantPlaying: o.autoplay !== false,
      started: false,
      retryTimer: null,
    };
    body._lofi = s;

    body.innerHTML = `
      <div class="np">
        <div class="eq"><span></span><span></span><span></span><span></span><span></span></div>
        <div class="meta">
          <div class="channel"></div>
          <div class="title">Tuning in…</div>
          <div class="artist"></div>
        </div>
      </div>
      <div class="controls">
        <button data-a="prev" title="Previous station"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" stroke="none"><path d="M18 6.5v11a1 1 0 0 1-1.55.83L9 13.2V17a1 1 0 0 1-2 0V7a1 1 0 0 1 2 0v3.8l7.45-5.13A1 1 0 0 1 18 6.5z"/></svg></button>
        <button data-a="toggle" title="Play / pause"><span class="i-play"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" stroke="none"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg></span><span class="i-pause"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" stroke="none"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg></span></button>
        <button data-a="next" title="Next station"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" stroke="none"><path d="M6 6.5v11a1 1 0 0 0 1.55.83L15 13.2V17a1 1 0 0 0 2 0V7a1 1 0 0 0-2 0v3.8L7.55 5.67A1 1 0 0 0 6 6.5z"/></svg></button>
        <span class="vol"></span>
        <span class="hint">Space play/pause · ← → station · ↑ ↓ volume</span>
      </div>`;
    const $ = (sel) => body.querySelector(sel);

    // Channels: your music folder first (if set and it has files), then the radio stations.
    const channels = () => [
      ...(s.localTracks.length ? [{ name: 'My music', description: `${s.localTracks.length} tracks`, local: true }] : []),
      ...(o.stations || []),
    ];
    const current = () => {
      const list = channels();
      if (!list.length) return null;
      s.channel = ((s.channel % list.length) + list.length) % list.length;
      return list[s.channel];
    };

    const showVolume = () => { $('.vol').textContent = `Vol ${Math.round(audio.volume * 100)}%`; };
    const setText = (title, artist) => { $('.title').textContent = title; $('.artist').textContent = artist || ''; };
    const showState = () => ctx.el.classList.toggle('playing', !audio.paused);

    const load = () => {
      const ch = current();
      if (!ch) { setText('No stations set', 'Add stations to the lofi widget in config.json'); return; }
      $('.channel').innerHTML = `${esc(ch.name)}${ch.description ? ` <span class="muted">· ${esc(ch.description)}</span>` : ''}`;
      ctx.setSubtitle(ch.local ? 'Local files' : 'Internet radio');
      // Station metadata is fetched by the main process using the index among stations.
      o.stationIndex = ch.local ? -1 : s.channel - (channels()[0]?.local ? 1 : 0);
      if (ch.local) {
        const t = s.localTracks[s.trackIndex % s.localTracks.length];
        audio.src = t.url;
        setText(t.name, `Track ${(s.trackIndex % s.localTracks.length) + 1} of ${s.localTracks.length}`);
      } else {
        audio.src = ch.url;
        setText('Tuning in…', '');
        ctx.refresh && ctx.refresh();
      }
      if (s.wantPlaying) audio.play().catch(() => {});
      showState();
    };

    const change = (step) => {
      s.channel += step;
      localStorage.setItem('lofi.channel', s.channel);
      load();
    };
    const toggle = () => {
      s.wantPlaying = audio.paused;
      if (audio.paused) {
        // Reconnect live streams so play resumes "live" instead of from a stale buffer.
        if (!current()?.local) audio.src = current()?.url || '';
        audio.play().catch(() => {});
      } else audio.pause();
    };
    const volume = (step) => {
      audio.volume = Math.min(1, Math.max(0, Math.round((audio.volume + step) * 20) / 20));
      localStorage.setItem('lofi.volume', audio.volume);
      showVolume();
    };

    audio.addEventListener('playing', showState);
    audio.addEventListener('pause', showState);
    audio.addEventListener('ended', () => {
      if (current()?.local) { s.trackIndex += 1; load(); }
    });
    audio.addEventListener('error', () => {
      if (!audio.src || audio.src === location.href) return;
      setText("Can't play this station right now", 'Retrying in 15 seconds… (→ for next station)');
      clearTimeout(s.retryTimer);
      s.retryTimer = setTimeout(() => s.wantPlaying && load(), 15000);
    });

    body.querySelectorAll('button').forEach((b) => {
      b.onclick = () => ({ prev: () => change(-1), next: () => change(1), toggle })[b.dataset.a]();
    });
    // Only one player plays at a time: pause when another widget starts audio.
    audio.addEventListener('play', () => window.dispatchEvent(new CustomEvent('dashboard:audio-play', { detail: audio })));

    const onKey = (e) => {
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.key === ' ') { e.preventDefault(); toggle(); }
      else if (e.key === 'ArrowRight') change(1);
      else if (e.key === 'ArrowLeft') change(-1);
      else if (e.key === 'ArrowUp') volume(0.05);
      else if (e.key === 'ArrowDown') volume(-0.05);
    };
    document.addEventListener('keydown', onKey);
    const onOtherPlay = (e) => { if (e.detail !== audio) { s.wantPlaying = false; audio.pause(); } };
    window.addEventListener('dashboard:audio-play', onOtherPlay);
    ctx.onCleanup(() => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('dashboard:audio-play', onOtherPlay);
      clearTimeout(s.retryTimer);
      clearTimeout(startTimer);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    });

    s.load = load;
    showVolume();
    // If the first data request fails (offline), start the radio anyway.
    const startTimer = setTimeout(() => { if (!s.started) { s.started = true; load(); } }, 8000);
  },

  render(body, data) {
    const s = body._lofi;
    if (!s) return;
    if (!s.started) {
      // First data: we now know whether there's a local music folder, so start playing.
      s.started = true;
      s.localTracks = data.localTracks || [];
      s.load();
      return;
    }
    const np = data.nowPlaying;
    if (np && s.audio.src && !s.audio.src.startsWith('file:')) {
      body.querySelector('.title').textContent = np.title;
      body.querySelector('.artist').textContent = [np.artist, np.album].filter(Boolean).join(' · ');
    }
  },
});
