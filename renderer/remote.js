// Phone remote, page side: what the phone can see and do. The main process checks every request
// (paired phone, local network, known action) before it gets here. See src/remote.js.
window.Remote = (() => {
  const S = () => window.Settings;

  function state() {
    const { cfg } = window.App;
    const d = cfg.display || {};
    const presets = window.Themes.presets;
    const custom = !!(d.accent || d.accent2 || d.background) && !d.preset;
    return {
      widgets: cfg.widgets.map((w, index) => ({ index, type: w.type, name: S().widgetName(w), on: w.enabled !== false }))
        .filter((w) => window.Dashboard.widgets[w.type]),
      themes: Object.entries(presets).map(([key, t]) => ({ key, name: t.name, accent: t.accent, accent2: t.accent2, background: t.background })),
      theme: custom ? null : (d.preset || 'midnight'),
      scale: d.scale || 1,
      packs: Object.entries(window.Packs.list).map(([key, t]) => ({ key, name: t.name, accent: t.accent, accent2: t.accent2, background: t.background, dates: t.dates })),
      pack: d.pack || 'auto',
      packNow: window.Packs.resolve(d)?.name || null,
      night: { enabled: false, start: '22:00', end: '06:00', ...(d.night || {}), on: window.Night.isOn() },
    };
  }

  async function act(a) {
    const toast = (t) => window.LayoutEditor.toast(t);
    if (a.kind === 'widget') {
      const w = window.App.cfg.widgets[a.index];
      if (!w || (w.enabled !== false) === a.on) return;
      await S().toggleWidget(a.index, a.on);
    } else if (a.kind === 'theme') {
      const p = window.Themes.presets[a.preset];
      if (!p) return;
      S().pickPreset(a.preset);
      toast(`Theme: ${p.name}`);
    } else if (a.kind === 'pack') {
      if (!['auto', 'live', 'off'].includes(a.value) && !window.Packs.list[a.value]) return;
      S().setPack(a.value);
      toast(a.value === 'live' ? 'Live weather theme on' : a.value === 'off' ? 'Theme packs off' : a.value === 'auto' ? 'Theme packs by date' : `${window.Packs.list[a.value].name} theme pack`);
    } else if (a.kind === 'scale') {
      S().updateDisplay({ scale: a.value });
    } else if (a.kind === 'night') {
      S().updateNight({ enabled: a.enabled });
      toast(a.enabled ? 'Night mode on' : 'Night mode off');
    } else if (a.kind === 'nightNow') {
      window.Night.preview();
    } else if (a.kind === 'briefing') {
      await window.Briefing.speak();
    } else if (a.kind === 'karaoke') {
      window.Karaoke.toggle();
    } else if (a.kind === 'wake') {
      window.Night.wake();
    } else if (a.kind === 'reload') {
      setTimeout(() => location.reload(), 200);
    }
  }

  return { state, act };
})();
