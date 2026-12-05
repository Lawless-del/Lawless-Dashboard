// Lyrics: the words of what's playing on Spotify, lit up line by line as they're sung (from LRCLIB).
// Needs Spotify connected in Settings › Spotify. Tap it, or press K, for full-screen karaoke mode.
Dashboard.register('lyrics', {
  title: 'Lyrics',
  icon: 'lyrics',
  source: 'lyrics',
  refreshSeconds: 4,
  defaultSize: [2, 2],
  defaults: {},
  mount(body, ctx) {
    body.innerHTML = '<div class="ly-box"></div><div data-status></div>';
    const v = window.Karaoke.view(body.querySelector('.ly-box'));
    ctx._lyrics = v;
    body.addEventListener('click', () => { if (!document.body.classList.contains('editing')) window.Karaoke.show(); });
    ctx.onCleanup(Dashboard.tick(() => v.frame(), 10));
  },
  render(body, d, ctx) {
    ctx._lyrics.update(d);
    ctx.setSubtitle(d.title && !d.idle ? [d.title, d.artist].filter(Boolean).join(' · ') : '');
  },
});
