// World radio: browse and play live stations from any country, using the free Radio Browser directory.
// Options: country (ISO code like "US", "JP", "BR"; blank = worldwide), genre (e.g. "jazz", "lofi"),
// volume (0-1), autoplay (false: resume the last station on start).
// Pick a country or genre, then click a station. ☆ saves it to Favorites.
Dashboard.register('worldradio', {
  title: 'World Radio',

  mount(body, ctx) {
    const { esc } = Dashboard;
    const o = ctx.options;
    const get = (opts) => window.dashboard.getData('worldradio', opts);
    const store = {
      get: (k, d) => { try { return JSON.parse(localStorage.getItem(`worldradio.${k}`)) ?? d; } catch { return d; } },
      set: (k, v) => localStorage.setItem(`worldradio.${k}`, JSON.stringify(v)),
    };

    const audio = new Audio();
    audio.preload = 'none';
    audio.volume = store.get('volume', o.volume ?? 0.5);
    let current = store.get('last', null);
    let favorites = store.get('favorites', []);
    let stations = [];

    body.innerHTML = `
      <div class="wr-now">
        <img class="wr-logo" alt="" hidden>
        <div class="wr-meta">
          <div class="wr-name muted">Pick a station below</div>
          <div class="wr-where muted"></div>
        </div>
        <button class="wr-play" title="Play / pause"><span class="i-play"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" stroke="none"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg></span><span class="i-pause"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" stroke="none"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg></span></button>
        <button class="wr-fav" title="Save to favorites">☆</button>
      </div>
      <div class="wr-filters">
        <select class="wr-country"><option value="">🌍 Worldwide</option><option value="*fav">★ Favorites</option></select>
        <input class="wr-genre" placeholder="Genre or name (jazz, lofi, BBC…)" spellcheck="false">
        <button class="wr-go">Search</button>
      </div>
      <div class="wr-list"><div class="status">Loading stations…</div></div>`;
    const $ = (sel) => body.querySelector(sel);
    const countrySel = $('.wr-country');
    const genre = $('.wr-genre');
    const list = $('.wr-list');
    genre.value = store.get('genre', o.genre || '');

    const flag = (cc) => (cc && cc.length === 2 ? String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '🌍');
    const isFav = (st) => st && favorites.some((f) => f.id === st.id);

    const showNow = () => {
      ctx.el.classList.toggle('playing', !audio.paused);
      $('.wr-fav').textContent = isFav(current) ? '★' : '☆';
      if (!current) return;
      $('.wr-name').textContent = current.name;
      $('.wr-name').classList.remove('muted');
      $('.wr-where').textContent = [flag(current.countryCode), current.state, current.country, current.tags?.join(', ')].filter(Boolean).join(' · ');
      const logo = $('.wr-logo');
      logo.hidden = !current.favicon;
      if (current.favicon) logo.src = current.favicon;
      ctx.setSubtitle(audio.paused ? '' : 'Live');
    };
    $('.wr-logo').onerror = function () { this.hidden = true; };

    const play = (st) => {
      current = st;
      store.set('last', st);
      audio.src = st.url;
      audio.play().catch(() => {});
      get({ action: 'click', id: st.id }).catch(() => {});
      showNow();
      renderList();
    };

    const renderList = () => {
      if (!stations.length) {
        list.innerHTML = `<div class="status">${countrySel.value === '*fav' ? 'No favorites yet. Tap ☆ on a playing station.' : 'No stations found.'}</div>`;
        return;
      }
      list.innerHTML = stations.map((st, i) => `
        <div class="wr-row${current && current.id === st.id ? ' on' : ''}" data-i="${i}">
          <span class="wr-flag">${flag(st.countryCode)}</span>
          <span class="wr-sname">${esc(st.name)}</span>
          <span class="wr-tags">${esc(st.tags.join(', '))}</span>
        </div>`).join('');
    };
    list.onclick = (e) => {
      const row = e.target.closest('.wr-row');
      if (row) play(stations[Number(row.dataset.i)]);
    };

    const search = async () => {
      const cc = countrySel.value;
      store.set('country', cc);
      store.set('genre', genre.value.trim());
      if (cc === '*fav') { stations = favorites.slice(); renderList(); return; }
      list.innerHTML = '<div class="status">Searching…</div>';
      const term = genre.value.trim();
      try {
        // Try the text as a genre first, then as a station name.
        stations = await get({ action: 'search', countryCode: cc, tag: term });
        if (!stations.length && term) stations = await get({ action: 'search', countryCode: cc, name: term });
        renderList();
      } catch (err) {
        list.innerHTML = `<div class="status error">${esc(String(err.message).replace(/^.*?Error: /, ''))}</div>`;
      }
    };

    $('.wr-go').onclick = search;
    genre.onkeydown = (e) => { if (e.key === 'Enter') search(); };
    countrySel.onchange = search;
    $('.wr-play').onclick = () => {
      if (!current) return;
      if (audio.paused) { audio.src = current.url; audio.play().catch(() => {}); } else audio.pause();
    };
    $('.wr-fav').onclick = () => {
      if (!current) return;
      favorites = isFav(current) ? favorites.filter((f) => f.id !== current.id) : [...favorites, current];
      store.set('favorites', favorites);
      showNow();
      if (countrySel.value === '*fav') { stations = favorites.slice(); renderList(); }
    };

    audio.addEventListener('playing', showNow);
    audio.addEventListener('pause', showNow);
    audio.addEventListener('error', () => {
      if (!current || !audio.src || audio.src === location.href) return;
      $('.wr-where').textContent = "This station isn't responding. Try another one.";
      showNow();
    });
    // Only one player plays at a time.
    const onOtherPlay = (e) => { if (e.detail !== audio) audio.pause(); };
    window.addEventListener('dashboard:audio-play', onOtherPlay);
    ctx.onCleanup(() => {
      window.removeEventListener('dashboard:audio-play', onOtherPlay);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    });
    audio.addEventListener('play', () => window.dispatchEvent(new CustomEvent('dashboard:audio-play', { detail: audio })));

    // Fill the country list, then load stations.
    (async () => {
      try {
        const countries = await get({ action: 'countries' });
        countrySel.insertAdjacentHTML('beforeend', countries
          .map((c) => `<option value="${esc(c.code)}">${flag(c.code)} ${esc(c.name)}</option>`).join(''));
      } catch { /* worldwide search still works */ }
      countrySel.value = store.get('country', (o.country || '').toUpperCase());
      if (countrySel.selectedIndex < 0) countrySel.value = '';
      await search();
      if (current) {
        showNow();
        if (o.autoplay) { audio.src = current.url; audio.play().catch(() => {}); }
      }
    })();
  },
});
