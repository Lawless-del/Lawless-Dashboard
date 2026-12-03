// Photo frame: a slideshow of the pictures in a folder on this PC, with a slow pan and zoom.
// Pick the folder in Settings › Widgets › Photo Frame. Options: folder, seconds (per photo, default 12), shuffle (true).
Dashboard.register('photos', {
  title: '',
  source: 'photos',
  refreshSeconds: 600, // looks for new pictures every 10 minutes
  defaultSize: [2, 2],
  defaults: { seconds: 12, shuffle: true },
  mount(body, ctx) {
    body.innerHTML = '<div class="ph-stage"></div><div class="ph-cap"></div><div data-status></div>';
    const stage = body.querySelector('.ph-stage');
    const cap = body.querySelector('.ph-cap');
    const st = { list: [], order: [], pos: -1, timer: 0, key: '' };
    ctx._photos = st;
    const FADE = 2000;
    const seconds = () => Math.min(600, Math.max(4, Number(ctx.options.seconds) || 12));

    const shuffle = (n) => {
      const a = [...Array(n).keys()];
      if (ctx.options.shuffle === false) return a;
      for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
      return a;
    };

    async function next() {
      clearTimeout(st.timer);
      if (!st.list.length) return;
      // Try a few pictures in case one can't be opened.
      for (let tries = 0; tries < 5; tries++) {
        st.pos += 1;
        if (st.pos >= st.order.length) { st.order = shuffle(st.list.length); st.pos = 0; }
        const photo = st.list[st.order[st.pos]];
        const img = new Image();
        img.src = photo.url;
        try { await img.decode(); } catch { continue; }
        if (!stage.isConnected) return;
        show(photo, img);
        break;
      }
      st.timer = setTimeout(next, seconds() * 1000);
    }

    function show(photo, img) {
      const slide = document.createElement('div');
      slide.className = 'ph-slide';
      const boxRatio = stage.clientWidth / Math.max(1, stage.clientHeight);
      const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
      // Fill the frame unless that would crop away too much (portrait photo on a wide frame, and so on).
      const fit = Math.max(ratio / boxRatio, boxRatio / ratio) > 1.45 ? 'contain' : 'cover';
      if (fit === 'contain') {
        const back = document.createElement('div');
        back.className = 'ph-back';
        back.style.backgroundImage = `url("${photo.url}")`;
        slide.appendChild(back);
      }
      img.className = `ph-img ${fit}`;
      img.alt = '';
      slide.appendChild(img);
      stage.appendChild(slide);

      // Ken Burns: drift and zoom slowly in a random direction for the whole time on screen.
      const life = seconds() * 1000 + FADE;
      const zoomIn = Math.random() < 0.6;
      const s0 = zoomIn ? 1.02 : 1.14, s1 = zoomIn ? 1.14 : 1.02;
      const a = Math.random() * Math.PI * 2, r = fit === 'cover' ? 3.5 : 1.5;
      const dx = Math.cos(a) * r, dy = Math.sin(a) * r;
      img.animate([
        { transform: `scale(${s0}) translate(${-dx}%, ${-dy}%)` },
        { transform: `scale(${s1}) translate(${dx}%, ${dy}%)` },
      ], { duration: life, easing: 'linear', fill: 'forwards' });
      slide.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE, easing: 'ease-in-out', fill: 'forwards' });

      const old = [...stage.children].filter((c) => c !== slide);
      setTimeout(() => old.forEach((o) => o.remove()), FADE + 50);
      cap.textContent = photo.album ? photo.album.split(/[\\/]/).pop() : '';
      cap.classList.toggle('on', !!photo.album);
    }

    st.start = () => { st.pos = -1; st.order = shuffle(st.list.length); next(); };
    ctx.onCleanup(() => clearTimeout(st.timer));
  },
  render(body, d, ctx) {
    const st = ctx._photos;
    const status = body.querySelector('[data-status]');
    if (d.notConfigured || !d.photos.length) {
      clearTimeout(st.timer);
      body.querySelector('.ph-stage').innerHTML = '';
      status.innerHTML = `<div class="status">${d.notConfigured
        ? 'Choose a photo folder in Settings (S) › Widgets › Photo Frame.'
        : `No pictures found in ${Dashboard.esc(d.folderName)}.`}</div>`;
      st.list = [];
      return;
    }
    status.innerHTML = '';
    const key = d.photos.map((p) => p.url).join('|');
    if (key === st.key) return;
    const first = !st.list.length;
    st.key = key;
    st.list = d.photos;
    if (first) st.start(); else st.order = st.order.filter((i) => i < st.list.length);
  },
});
