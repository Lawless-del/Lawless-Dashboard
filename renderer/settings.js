// Settings menu: location, which screen to show on, widgets on/off, color theme, text size and grid.
// Open it with the gear button (move the mouse to show it) or press S. Changes save to config.json.
window.Settings = (() => {
  const D = window.Dashboard;
  let panel, open = false, saveTimer = null, pendingDisplay = {};
  let openOpts = null; // index of the widget whose options are showing

  const NAMES = { clock: 'Clock', weather: 'Weather', stocks: 'Markets', lofi: 'Lofi Radio', worldradio: 'World Radio', solarwinds: 'Ticket Queue', flights: 'Flight Radar', sky: 'Space & Sky',
    sports: 'Sports', radar: 'Weather Radar', crypto: 'Crypto', gas: 'Gas Prices', photos: 'Photo Frame', spotify: 'Spotify', homeassistant: 'Home',
    calendar: 'Calendar', network: 'Network', server: 'Server', verse: 'Verse of the Day', todo: 'Chores & To-do', f1: 'Formula 1', lyrics: 'Lyrics', notepad: 'Notepad' };
  const widgetName = (w) => w.title || w.options?.title || D.widgets[w.type]?.title || NAMES[w.type] || w.type;

  function saveDisplay(changes) {
    Object.assign(pendingDisplay, changes);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const display = pendingDisplay;
      pendingDisplay = {};
      try { await window.dashboard.saveConfig({ display }); } catch (e) { window.LayoutEditor.toast(`Couldn't save: ${e.message}`, true); }
    }, 400);
  }

  function updateDisplay(changes) {
    const { cfg, applyDisplay } = window.App;
    for (const [k, v] of Object.entries(changes)) {
      if (v == null) delete cfg.display[k]; else cfg.display[k] = v;
    }
    applyDisplay(cfg.display);
    saveDisplay(changes);
    render();
  }

  async function toggleWidget(index, on) {
    const { cfg, items, mountWidget, unmountWidget } = window.App;
    const w = cfg.widgets[index];
    if (on) {
      const spot = window.LayoutEditor.findFreeSpot(D.toFine(w.position));
      if (!spot) {
        window.LayoutEditor.toast(`No free space for ${widgetName(w)}. Turn something off or shrink a widget first.`, true);
        render();
        return;
      }
      w.position = D.toCoarse(spot);
      delete w.enabled;
      mountWidget(index, { animate: false });
      await window.dashboard.saveConfig({ widgets: [{ index, enabled: true, position: w.position }] });
      window.LayoutEditor.toast(`${widgetName(w)} on`);
    } else {
      w.enabled = false;
      unmountWidget(index);
      await window.dashboard.saveConfig({ widgets: [{ index, enabled: false }] });
      window.LayoutEditor.toast(`${widgetName(w)} off`);
    }
    render();
    return items;
  }

  // Widget types that exist in renderer/widgets but aren't in config.json yet.
  function availableTypes() {
    const used = new Set(window.App.cfg.widgets.map((w) => w.type));
    return Object.keys(D.widgets).filter((t) => !used.has(t));
  }

  async function addWidget(type) {
    const { cfg, mountWidget } = window.App;
    const def = D.widgets[type];
    const [colSpan, rowSpan] = def.defaultSize || [2, 1];
    const spot = window.LayoutEditor.findFreeSpot(D.toFine({ col: 1, row: 1, colSpan, rowSpan }));
    if (!spot) {
      window.LayoutEditor.toast('No free space. Turn a widget off, shrink one, or add a row under Display.', true);
      render();
      return;
    }
    // Without a location in Settings, new place-based widgets use the weather widget's place.
    const weather = cfg.location ? {} : cfg.widgets.find((w) => w.type === 'weather')?.options || {};
    const options = JSON.parse(JSON.stringify(def.defaults || {}));
    for (const k of ['location', 'latitude', 'longitude', 'units']) if (weather[k] != null && options[k] == null) options[k] = weather[k];
    try {
      const position = D.toCoarse(spot);
      const { added } = await window.dashboard.saveConfig({ add: { type, options, position } });
      cfg.widgets[added] = { type, position, options };
      mountWidget(added, { animate: false });
      window.LayoutEditor.toast(`${NAMES[type] || def.title || type} added`);
      if (window.WidgetOptions.has(type)) openOpts = added; // show its options right away
    } catch (e) {
      window.LayoutEditor.toast(`Couldn't add widget: ${e.message}`, true);
    }
    render();
  }

  function setGrid(dc, dr) {
    const { cfg } = window.App;
    const { cols, rows } = window.LayoutEditor.size();
    const c = Math.min(12, Math.max(1, cols + dc));
    const r = Math.min(8, Math.max(1, rows + dr));
    if (c === cols && r === rows) return;
    if (!window.LayoutEditor.setGrid(c, r)) {
      window.LayoutEditor.toast('A widget is in the way. Move or shrink it first.', true);
      return;
    }
    cfg.grid = { ...(cfg.grid || {}), columns: c, rows: r };
    window.dashboard.saveConfig({ grid: { columns: c, rows: r } });
    render();
  }

  // ---- Location (shared by weather, flight radar and space & sky) ----
  const currentLocationName = () => {
    const { cfg } = window.App;
    if (cfg.location?.name) return cfg.location.name;
    const w = cfg.widgets.find((x) => x.type === 'weather' && x.options?.location);
    return w ? w.options.location : 'Not set';
  };
  const currentUnits = () => {
    const { cfg } = window.App;
    return cfg.units || cfg.widgets.find((x) => x.type === 'weather')?.options?.units || 'imperial';
  };

  async function searchLocation() {
    const input = panel.querySelector('.st-loc-q');
    const out = panel.querySelector('.st-loc-results');
    const q = input.value.trim();
    if (!q) return;
    out.innerHTML = '<div class="st-note">Searching…</div>';
    try {
      const results = await window.dashboard.searchPlaces(q);
      out.innerHTML = results.length
        ? results.map((r, i) => `<button class="st-loc-hit" data-i="${i}"><b>${D.esc(r.name)}</b><span>${D.esc(r.detail)}</span></button>`).join('')
        : '<div class="st-note">No places found. Try "City, State" or "City, Country".</div>';
      out._results = results;
    } catch (e) {
      out.innerHTML = `<div class="st-note bad">${D.esc(String(e.message).replace(/^.*?Error: /, ''))}</div>`;
    }
  }

  async function setLocation(place) {
    const { cfg, refreshLocationWidgets } = window.App;
    const units = currentUnits();
    cfg.location = { name: place.name, latitude: place.latitude, longitude: place.longitude };
    cfg.units = units;
    await window.dashboard.saveConfig({ location: cfg.location, units });
    refreshLocationWidgets();
    panel.querySelector('.st-loc-results').innerHTML = '';
    panel.querySelector('.st-loc-q').value = '';
    window.LayoutEditor.toast(`Location set to ${place.name}`);
    render();
  }

  async function setUnits(units) {
    const { cfg, refreshLocationWidgets } = window.App;
    cfg.units = units;
    await window.dashboard.saveConfig({ units });
    refreshLocationWidgets();
    render();
  }

  // ---- Monitors ----
  async function renderDisplays() {
    const box = panel.querySelector('.st-displays');
    let list = [];
    try { list = await window.dashboard.listDisplays(); } catch { /* ignore */ }
    if (list.length <= 1) {
      box.innerHTML = '<div class="st-note">Only one screen is connected. Plug in your TV and it shows up here.</div>';
      panel.querySelector('.st-identify').hidden = true;
      return;
    }
    panel.querySelector('.st-identify').hidden = false;
    box.innerHTML = list.map((d) => `
      <button class="st-display${d.current ? ' on' : ''}" data-display="${d.id}">
        <span class="st-dnum">${d.number}</span>
        <span class="st-dmeta"><b>${D.esc(d.label || `Screen ${d.number}`)}</b><span>${d.width} × ${d.height}${d.primary ? ' · main' : ''}</span></span>
        ${d.current ? '<span class="st-dnow">Showing here</span>' : ''}
      </button>`).join('');
  }

  // ---- Spotify sign-in (the Client ID and token stay in config.json on this PC) ----
  async function renderSpotify(note) {
    const box = panel.querySelector('.st-spotify');
    let s;
    try { s = await window.dashboard.spotifyStatus(); } catch (e) { box.innerHTML = `<div class="st-note bad">${D.esc(e.message)}</div>`; return; }
    const msg = note ? `<div class="st-note ${note.bad ? 'bad' : ''}">${D.esc(note.text)}</div>` : '';
    if (!s.clientId) {
      box.innerHTML = `
        <ol class="st-steps">
          <li>Go to <a href="https://developer.spotify.com/dashboard" target="_blank">developer.spotify.com/dashboard</a> and create an app.</li>
          <li>Add this Redirect URI: <span class="st-copy"><code>${D.esc(s.redirectUri)}</code><button class="st-copy-btn ghost" data-copy="${D.esc(s.redirectUri)}">Copy</button></span></li>
          <li>Tick <b>Web API</b>, save, and paste the app's <b>Client ID</b> here.</li>
        </ol>
        <div class="st-loc-search"><input class="st-sp-id" placeholder="Client ID" spellcheck="false" autocomplete="off"><button class="st-sp-save">Save</button></div>${msg}`;
      return;
    }
    box.innerHTML = `
      <div class="st-row"><span class="st-name">Client ID <span class="muted">${D.esc(s.clientId)}</span></span><button class="st-sp-clear ghost">Change</button></div>
      ${s.connected
    ? `<div class="st-row"><span class="st-name"><span class="st-ok">●</span> Connected${s.user ? ` as ${D.esc(s.user)}` : ''}</span><button class="st-sp-disc ghost">Disconnect</button></div>`
    : '<button class="st-sp-connect">Connect to Spotify</button><div class="st-note">Your browser opens to sign in. Come back here when it says connected.</div>'}
      ${msg}
      <div class="st-note">Turn on the Spotify widget above to show what's playing. Skip and pause need Spotify Premium.</div>`;
  }

  // ---- Home Assistant (address + long-lived token; the token stays in config.json on this PC) ----
  async function renderHA(note) {
    const box = panel.querySelector('.st-ha');
    let s;
    try { s = await window.dashboard.haStatus(); } catch (e) { box.innerHTML = `<div class="st-note bad">${D.esc(e.message)}</div>`; return; }
    const msg = note ? `<div class="st-note ${note.bad ? 'bad' : ''}">${D.esc(note.text)}</div>` : '';
    if (s.connected) {
      box.innerHTML = `
        <div class="st-row"><span class="st-name"><span class="st-ok ha">●</span> Connected${s.name ? ` to ${D.esc(s.name)}` : ''}<br><span class="muted st-small">${D.esc(s.url)}</span></span>
          <button class="st-ha-clear ghost">Disconnect</button></div>${msg}
        <div class="st-note">Turn on the Home widget above, then use its Options to pick what to show.</div>`;
      return;
    }
    box.innerHTML = `
      <div class="st-ha-form">
        <input class="st-ha-url" placeholder="http://homeassistant.local:8123" spellcheck="false" autocomplete="off">
        <input class="st-ha-token" type="password" placeholder="Long-lived access token" spellcheck="false" autocomplete="off">
        <button class="st-ha-save">Connect</button>
      </div>${msg}
      <div class="st-note">Make a token in Home Assistant under your profile › Security › Long-lived access tokens. It's saved only on this PC.</div>`;
  }

  // ---- Calendar links (private iCal addresses; kept in config.json on this PC) ----
  async function renderCal(note) {
    const box = panel.querySelector('.st-cal');
    let list = [];
    try { list = await window.dashboard.calendarStatus(); } catch { /* ignore */ }
    const msg = note ? `<div class="st-note ${note.bad ? 'bad' : ''}">${D.esc(note.text)}</div>` : '';
    box.innerHTML = `
      ${list.map((c) => `<div class="st-row"><span class="st-cal-dot" style="${c.color ? `background:${D.esc(c.color)}` : ''}"></span>
        <span class="st-name">${D.esc(c.name)}<br><span class="muted st-small">${D.esc(c.host)}</span></span>
        <button class="st-cal-rm ghost" data-cal="${c.index}">Remove</button></div>`).join('')}
      <div class="st-ha-form">
        <input class="st-cal-url" placeholder="Secret address in iCal format (…/basic.ics)" spellcheck="false" autocomplete="off">
        <div class="st-cal-row"><input class="st-cal-name" placeholder="Name (optional)" spellcheck="false"><input type="color" class="st-cal-color" value="#6ee7ff" title="Color"><button class="st-cal-add">Add calendar</button></div>
      </div>${msg}
      <div class="st-note">In Google Calendar on the web: Settings › your calendar › Integrate calendar › copy <b>Secret address in iCal format</b>. Add one for each calendar you want. The address stays on this PC.</div>`;
  }

  // ---- Portainer (address + access token; the token stays in config.json on this PC) ----
  async function renderPT(note) {
    const box = panel.querySelector('.st-pt');
    let s;
    try { s = await window.dashboard.portainerStatus(); } catch (e) { box.innerHTML = `<div class="st-note bad">${D.esc(e.message)}</div>`; return; }
    const msg = note ? `<div class="st-note ${note.bad ? 'bad' : ''}">${D.esc(note.text)}</div>` : '';
    if (s.connected) {
      box.innerHTML = `
        <div class="st-row"><span class="st-name"><span class="st-ok pt">●</span> Connected · ${D.esc(s.environment)}<br><span class="muted st-small">${D.esc(s.url)}</span></span>
          <button class="st-pt-clear ghost">Disconnect</button></div>${msg}
        <div class="st-note">Turn on the Server widget above to see CPU, memory and containers.</div>`;
      return;
    }
    box.innerHTML = `
      <div class="st-ha-form st-pt-form">
        <input class="st-pt-url" placeholder="https://portainer.lawless.media" spellcheck="false" autocomplete="off">
        <input class="st-pt-token" type="password" placeholder="Access token" spellcheck="false" autocomplete="off">
        <div class="st-cal-row"><input class="st-pt-env" placeholder="Environment (local)" spellcheck="false"><button class="st-pt-save">Connect</button></div>
      </div>${msg}
      <div class="st-note">Make a token in Portainer under My account › Access tokens. It's saved only on this PC.</div>`;
  }

  // ---- Updates ----
  const UPD_TEXT = {
    idle: () => 'Checks for updates when the app starts and every 6 hours.',
    checking: () => 'Checking for updates…',
    current: (u) => `You're on the newest version${u.checkedAt ? ` (checked ${new Date(u.checkedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })})` : ''}.`,
    available: (u) => `Version ${u.latest} is available. This copy can't update itself (only the Windows portable .exe and the Linux AppImage can); download it from the releases page.`,
    downloading: (u) => `Downloading version ${u.latest}… ${u.progress || 0}%`,
    ready: (u) => `Version ${u.latest} is downloaded. It installs between 3 and 5 AM, or press Update now.`,
    restarting: (u) => `Installing ${u.latest} and restarting…`,
    error: (u) => u.error || 'Update check failed',
  };
  async function renderUpdates(u) {
    const box = panel.querySelector('.st-upd');
    if (!box) return;
    try { u = u || await window.dashboard.updateStatus(); } catch { return; }
    const text = (UPD_TEXT[u.status] || UPD_TEXT.idle)(u);
    box.innerHTML = `
      <div class="st-row"><span class="st-name">Version <b>${D.esc(u.current)}</b></span>
        <button class="st-upd-check ghost" ${u.status === 'checking' || u.status === 'downloading' ? 'disabled' : ''}>${u.status === 'ready' ? 'Update now' : 'Check now'}</button></div>
      <div class="st-note ${u.status === 'error' ? 'bad' : ''}">${D.esc(text)}${u.status === 'available' && u.url ? ` <a href="${D.esc(u.url)}" target="_blank">Open releases</a>` : ''}</div>
      <label class="st-row"><span class="st-name">Update automatically</span><input type="checkbox" class="st-switch st-upd-auto" ${u.enabled ? 'checked' : ''}></label>`;
  }

  // Phone remote: on/off, the address to open on a phone, pairing PIN + QR, and paired phones.
  let remoteQr = '';
  let pairTimer = null;
  async function renderRemote(r) {
    const box = panel.querySelector('.st-rm');
    if (!box) return;
    try { r = r || await window.dashboard.remoteStatus(); } catch { return; }
    if (!r.pairing) remoteQr = '';
    clearInterval(pairTimer);
    const when = (t) => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });
    let body = '';
    if (r.enabled && r.running) {
      const url = r.urls[0] || `http://localhost:${r.port}/`;
      body += `<div class="st-note">On your phone, connected to the same Wi-Fi, open <b class="st-rm-url">${D.esc(url)}</b></div>`;
      if (r.pairing) {
        body += `<div class="st-rm-pair">
          ${remoteQr ? `<img class="st-rm-qr" src="${remoteQr}" alt="QR code">` : ''}
          <div><div class="muted">Scan the code, or enter this PIN on the phone</div>
            <div class="st-rm-pin">${D.esc(r.pairing.pin.replace(/(\d{3})(\d{3})/, '$1 $2'))}</div>
            <div class="muted st-rm-left"></div>
            <button class="st-rm-stop ghost">Cancel</button></div></div>`;
      } else {
        body += '<div class="st-row"><span class="st-name">Add a phone</span><button class="st-rm-pair-btn">Pair a phone</button></div>';
      }
      if (r.devices.length) {
        body += r.devices.map((d) => `<div class="st-row"><span class="st-name">${D.esc(d.name)} <span class="muted">· paired ${when(d.added)}</span></span><button class="st-rm-forget ghost" data-dev="${D.esc(d.id)}">Remove</button></div>`).join('');
      }
    } else if (r.enabled && r.error) {
      body += `<div class="st-note bad">${D.esc(r.error)}</div>`;
    } else if (r.enabled) {
      body += '<div class="st-note">Starting…</div>';
    } else {
      body += '<div class="st-note">Change widgets, theme, text size and night mode from your phone\'s browser. Only works on your home network, and each phone has to be paired here first.</div>';
    }
    box.innerHTML = `<label class="st-row"><span class="st-name">Phone remote</span><input type="checkbox" class="st-switch st-rm-on" ${r.enabled ? 'checked' : ''}></label>${body}`;
    if (r.pairing) {
      const left = box.querySelector('.st-rm-left');
      const tick = () => {
        const s = Math.max(0, Math.round((r.pairing.until - Date.now()) / 1000));
        left.textContent = `Open for ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      };
      tick();
      pairTimer = setInterval(tick, 1000);
    }
  }

  // Voice control: on/off, model download progress, and what you can say.
  async function renderVoice(v) {
    const box = panel.querySelector('.st-vc');
    if (!box) return;
    try { v = v || await window.dashboard.voiceStatus(); } catch { return; }
    let note;
    if (!v.enabled) note = 'Say “Hey Dashboard” and a command. Speech is recognized on this PC; nothing is recorded or sent anywhere. The first time, it downloads a 40 MB speech model.';
    else if (v.model === 'downloading') note = `Downloading the speech model… ${v.progress}%`;
    else if (v.model === 'error') note = `<span class="bad">${D.esc(v.error)}</span> <button class="st-vc-retry ghost">Try again</button>`;
    else note = 'Listening for “Hey Dashboard”. The mic icon in the corner shows when it\'s on. Try: <i>night mode</i>, <i>wake up</i>, <i>show weather</i>, <i>hide markets</i>, <i>ocean theme</i>, <i>christmas theme</i>, <i>live weather</i>, <i>play music</i>, <i>next song</i>, <i>pause</i>, <i>bigger text</i>, <i>open settings</i>, <i>turn on the lamp</i>.';
    const speakers = window.Briefing.voices();
    const cur = window.App.cfg.voice?.speaker || '';
    box.innerHTML = `<label class="st-row"><span class="st-name">Voice control</span><input type="checkbox" class="st-switch st-vc-on" ${v.enabled ? 'checked' : ''}></label>
      <div class="st-note">${note}</div>
      <div class="st-row"><span class="st-name">Weather briefing</span><button class="st-vc-brief ghost">Try it</button></div>
      ${speakers.length ? `<div class="st-row"><span class="st-name">Speaking voice</span><select class="st-vc-speaker"><option value="">Automatic</option>${speakers.map((x) => `<option value="${D.esc(x.name)}" ${x.name === cur ? 'selected' : ''}>${D.esc(x.name.replace(/^Microsoft /, '').replace(/ - .*$/, ''))}</option>`).join('')}</select></div>` : `<div class="st-note">No voices found on this computer, so the briefing shows on screen only.${navigator.userAgent.includes('Linux') ? ' On Linux, install speech-dispatcher and espeak-ng to hear it.' : ''}</div>`}
      <div class="st-note">Say “Hey Dashboard, what's the weather” to hear the current weather and today's forecast. It uses the voices built into this computer, so nothing is sent anywhere.</div>
      <div class="st-vc-lamp"></div>`;
    renderLamp(box.querySelector('.st-vc-lamp'));
  }

  // Which Home Assistant light or switch "turn on the lamp" / "turn off the lamp" uses.
  async function renderLamp(box) {
    let ha;
    try { ha = await window.dashboard.haStatus(); } catch { return; }
    if (!ha.connected) { box.innerHTML = '<div class="st-note">Connect Home Assistant (above) to turn your lamp on and off by voice.</div>'; return; }
    let list = [];
    try { list = (await window.dashboard.haEntities()).filter((e) => e.domain === 'light' || e.domain === 'switch'); } catch { /* shown as Automatic only */ }
    const cur = window.App.cfg.voice?.lamp || '';
    if (cur && !list.some((e) => e.id === cur)) list.unshift({ id: cur, name: cur });
    box.innerHTML = `<div class="st-row"><span class="st-name">Lamp</span><select class="st-vc-lamp-pick"><option value="">Automatic (anything named “lamp”)</option>${list.map((e) => `<option value="${D.esc(e.id)}" ${e.id === cur ? 'selected' : ''}>${D.esc(e.name)}</option>`).join('')}</select></div>
      <div class="st-note">Say “Hey Dashboard, turn on the lamp” or “turn off the lamp”.</div>`;
  }

  async function panelAction(fn, okText, rerender, refreshType) {
    try {
      await fn();
      if (okText) window.LayoutEditor.toast(okText);
      rerender();
      window.App.items.filter((it) => it.type === refreshType).forEach((it) => it.ctx?.refresh?.());
    } catch (e) {
      rerender({ text: String(e.message).replace(/^.*?Error: /, ''), bad: true });
    }
  }

  async function haAction(fn, okText) {
    try {
      await fn();
      if (okText) window.LayoutEditor.toast(okText);
      renderHA();
      render();
      window.App.items.filter((it) => it.type === 'homeassistant').forEach((it) => it.ctx?.refresh?.());
    } catch (e) {
      renderHA({ text: String(e.message).replace(/^.*?Error: /, ''), bad: true });
    }
  }

  async function spotifyAction(fn, okText) {
    try {
      await fn();
      if (okText) window.LayoutEditor.toast(okText);
      renderSpotify();
      window.App.items.filter((it) => it.type === 'spotify').forEach((it) => it.ctx?.refresh?.());
    } catch (e) {
      renderSpotify({ text: String(e.message).replace(/^.*?Error: /, ''), bad: true });
    }
  }

  function render() {
    if (!panel) return;
    const { cfg, items } = window.App;
    const disp = cfg.display;
    const presets = window.Themes.presets;
    const custom = !!(disp.accent || disp.accent2);
    const activePreset = custom ? null : (disp.preset || 'midnight');
    const style = getComputedStyle(document.documentElement);
    const curAccent = disp.accent || presets[activePreset]?.accent || style.getPropertyValue('--accent').trim();
    const curAccent2 = disp.accent2 || presets[activePreset]?.accent2 || style.getPropertyValue('--accent-2').trim();
    const scalePct = Math.round((disp.scale || 1) * 100);

    panel.querySelector('.st-widgets').innerHTML = cfg.widgets.map((w, i) => {
      const on = items.some((it) => it.index === i);
      const hasOpts = window.WidgetOptions.has(w.type);
      return `<div class="st-wrow${openOpts === i ? ' open' : ''}"><label class="st-row">
        <span class="st-ico">${D.icons[D.widgets[w.type]?.icon || w.type] || ''}</span>
        <span class="st-name">${D.esc(widgetName(w))}</span>
        ${hasOpts ? `<button class="st-opt-btn" data-opts="${i}" title="Options">Options</button>` : ''}
        <input type="checkbox" class="st-switch" data-widget="${i}" ${on ? 'checked' : ''}>
      </label>${hasOpts && openOpts === i ? `<div class="st-opts" data-opts-box="${i}"></div>` : ''}</div>`;
    }).join('') + availableTypes().map((type) => `<label class="st-row">
        <span class="st-ico">${D.icons[D.widgets[type]?.icon || type] || ''}</span>
        <span class="st-name">${D.esc(NAMES[type] || D.widgets[type]?.title || type)} <span class="st-new">New</span></span>
        <input type="checkbox" class="st-switch" data-add="${D.esc(type)}">
      </label>`).join('');
    const optsBox = panel.querySelector('[data-opts-box]');
    if (optsBox) window.WidgetOptions.render(optsBox, Number(optsBox.dataset.optsBox));
    const { cols, rows } = window.LayoutEditor.size();
    panel.querySelector('.st-cols').textContent = cols;
    panel.querySelector('.st-rows').textContent = rows;
    panel.querySelector('.st-loc-name').textContent = currentLocationName();
    const units = currentUnits();
    panel.querySelectorAll('[data-units]').forEach((b) => b.classList.toggle('on', b.dataset.units === units));
    const snap = window.LayoutEditor.snap();
    panel.querySelectorAll('[data-snap]').forEach((b) => b.classList.toggle('on', Number(b.dataset.snap) === snap));

    panel.querySelector('.st-themes').innerHTML = Object.entries(presets).map(([key, t]) => `
      <button class="st-theme${key === activePreset ? ' on' : ''}" data-preset="${key}" title="${D.esc(t.name)}"
        style="--sw-a:${t.accent};--sw-b:${t.accent2};--sw-bg:${t.background}">
        <span class="sw"></span><span class="nm">${D.esc(t.name)}</span>
      </button>`).join('');

    renderPacks(disp);
    panel.querySelector('[data-k="accent"]').value = toHex(curAccent);
    panel.querySelector('[data-k="accent2"]').value = toHex(curAccent2);
    panel.querySelector('.st-custom').classList.toggle('on', custom);
    panel.querySelector('[data-k="scale"]').value = scalePct;
    panel.querySelector('.st-scale-val').textContent = `${scalePct}%`;
    panel.querySelector('[data-k="animatedBackground"]').checked = disp.animatedBackground !== false;
    const perf = disp.performance === 'low' || disp.performance === 'auto' ? disp.performance : 'full';
    panel.querySelectorAll('[data-perf]').forEach((b) => b.classList.toggle('on', b.dataset.perf === perf));
    window.dashboard.gpuStatus?.().then((g) => { panel.querySelector('.st-gpu').hidden = !g || g.compositing; }).catch(() => {});
    const touch = disp.touchMode === true ? 'on' : disp.touchMode === false ? 'off' : 'auto';
    panel.querySelectorAll('[data-touch]').forEach((b) => b.classList.toggle('on', b.dataset.touch === touch));
    const night = nightSettings();
    panel.querySelector('.st-night-on').checked = night.enabled;
    panel.querySelector('.st-night').classList.toggle('off', !night.enabled);
    panel.querySelector('.st-night-start').value = night.start;
    panel.querySelector('.st-night-end').value = night.end;
    panel.querySelector('.st-night-dim').value = Math.round(night.dim * 100);
    panel.querySelector('.st-night-val').textContent = `${Math.round(night.dim * 100)}%`;
  }

  // Theme packs: By date (holidays and seasons), Live weather (conditions + time of day), Off, or one kept on.
  function renderPacks(disp) {
    const P = window.Packs;
    const mode = disp.pack || 'auto';
    panel.querySelectorAll('[data-packmode]').forEach((b) => b.classList.toggle('on', b.dataset.packmode === mode));
    const look = P.resolve(disp);
    let now;
    if (mode === 'live') {
      const info = P.liveInfo();
      now = info.error ? `Live weather: ${info.error}. Showing the time of day only.`
        : `Now: ${look.name}${info.place ? ` in ${info.place}` : ''}. Changes with the weather and the time of day, with rain, lightning, snow, fog and clouds.`;
    } else if (mode === 'off') now = 'Off. Your theme above is used all year.';
    else if (look) now = `Now: ${look.name} (${look.dates}). ${mode === 'auto' ? 'Switches by date; your theme comes back between holidays and seasons.' : 'Kept on. Tap it again to go back to By date.'}`;
    else now = 'No pack for today, so your theme above is used.';
    panel.querySelector('.st-pack-now').textContent = now;
    panel.querySelector('.st-packs').innerHTML = Object.entries(P.list).map(([key, t]) => `
      <button class="st-theme${mode === key || (mode === 'auto' && look?.key === key) ? ' on' : ''}" data-pack="${key}" title="${D.esc(`${t.name} · ${t.dates}`)}"
        style="--sw-a:${t.accent};--sw-b:${t.accent2};--sw-bg:${t.background}">
        <span class="sw"></span><span class="nm">${D.esc(t.name)}</span>
      </button>`).join('');
  }
  function setPack(value) {
    updateDisplay({ pack: value === 'auto' ? null : value });
  }
  // Picking a regular theme while a pack is showing turns packs off, so the theme you picked actually shows.
  function pickPreset(key) {
    const p = window.Themes.presets[key];
    if (!p) return;
    const packOn = !!window.Packs.resolve(window.App.cfg.display);
    updateDisplay({ preset: key, accent: null, accent2: null, background: null, theme: p.theme || null, ...(packOn ? { pack: 'off' } : {}) });
    if (packOn) window.LayoutEditor.toast(`${p.name} theme. Theme packs are off; turn them back on under Theme packs.`);
  }

  function fmtTime(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  function nightSettings() {
    return { enabled: false, start: '22:00', end: '06:00', dim: 0.5, ...(window.App.cfg.display.night || {}) };
  }
  function updateNight(changes) {
    const next = { ...nightSettings(), ...changes };
    if (!/^\d\d:\d\d$/.test(next.start) || !/^\d\d:\d\d$/.test(next.end)) return;
    updateDisplay({ night: next });
  }

  function toHex(c) {
    if (/^#[0-9a-f]{6}$/i.test(c)) return c;
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.fillStyle = c || '#000';
    return ctx.fillStyle.startsWith('#') ? ctx.fillStyle : '#6ee7ff';
  }

  function setOpen(on) {
    open = on;
    if (on && window.LayoutEditor.isEditing()) window.LayoutEditor.setEditing(false);
    document.body.classList.toggle('settings-open', on);
    if (on) window.dashboard.isFullscreen().then((f) => { const x = panel.querySelector('.st-full'); if (x) x.checked = f; });
    if (on) { render(); renderDisplays(); renderSpotify(); renderHA(); renderCal(); renderPT(); renderUpdates(); renderRemote(); renderVoice(); }
    if (!on && remoteQr) { remoteQr = ''; window.dashboard.remoteStopPair(); }
  }

  function init() {
    panel = document.createElement('aside');
    panel.className = 'settings';
    panel.innerHTML = `
      <header><h3>Settings</h3><button class="st-close" title="Close (Esc)">✕</button></header>
      <div class="st-scroll">
        <section><h4>Location</h4>
          <div class="st-loc-now"><span class="st-pin">📍</span><span class="st-loc-name"></span>
            <span class="st-seg st-units"><button data-units="imperial">°F</button><button data-units="metric">°C</button></span></div>
          <div class="st-loc-search"><input class="st-loc-q" placeholder="Search a city, e.g. Vincennes, IN" spellcheck="false"><button class="st-loc-go">Search</button></div>
          <div class="st-loc-results"></div>
          <div class="st-note">Used by Weather, Weather Radar, Gas Prices, Flight Radar and Space &amp; Sky.</div>
        </section>
        <section><h4>Screen</h4><div class="st-displays"></div>
          <button class="st-identify ghost" hidden>Identify screens</button>
        </section>
        <section><h4>Widgets</h4><div class="st-widgets"></div></section>
        <section><h4>Spotify</h4><div class="st-spotify"></div></section>
        <section><h4>Home Assistant</h4><div class="st-ha"></div></section>
        <section><h4>Calendar</h4><div class="st-cal"></div></section>
        <section><h4>Portainer</h4><div class="st-pt"></div></section>
        <section><h4>Phone remote</h4><div class="st-rm"></div></section>
        <section><h4>Voice control</h4><div class="st-vc"></div></section>
        <section><h4>Updates</h4><div class="st-upd"></div></section>
        <section><h4>Theme</h4><div class="st-themes"></div>
          <div class="st-custom">
            <label>Accent <input type="color" data-k="accent"></label>
            <label>Second accent <input type="color" data-k="accent2"></label>
            <button class="st-reset" title="Go back to the theme's own colors">Reset</button>
          </div>
          <div class="st-row st-pack-row"><span class="st-name">Theme packs</span>
            <span class="st-seg">${[['auto', 'By date'], ['live', 'Live weather'], ['off', 'Off']].map(([k, l]) => `<button data-packmode="${k}">${l}</button>`).join('')}</span></div>
          <div class="st-note st-pack-now"></div>
          <div class="st-themes st-packs"></div>
        </section>
        <section><h4>Display</h4>
          <label class="st-row"><span class="st-name">Text size</span><span class="st-scale-val muted"></span></label>
          <input type="range" min="70" max="170" step="5" data-k="scale" class="st-range">
          <div class="st-row"><span class="st-name">Grid columns</span>
            <span class="st-step"><button data-grid="-1,0">−</button><b class="st-cols"></b><button data-grid="1,0">+</button></span></div>
          <div class="st-row"><span class="st-name">Grid rows</span>
            <span class="st-step"><button data-grid="0,-1">−</button><b class="st-rows"></b><button data-grid="0,1">+</button></span></div>
          <div class="st-row"><span class="st-name">Snap to</span>
            <span class="st-seg">${[[1, 'Whole'], [2, '½'], [4, '¼'], [8, '⅛']].map(([n, l]) => `<button data-snap="${n}">${l}</button>`).join('')}</span></div>
          <label class="st-row"><span class="st-name">Moving background</span><input type="checkbox" class="st-switch" data-k="animatedBackground"></label>
          <div class="st-row"><span class="st-name">Low power mode</span>
            <span class="st-seg">${[['full', 'Off'], ['auto', 'On battery'], ['low', 'On']].map(([k, l]) => `<button data-perf="${k}">${l}</button>`).join('')}</span></div>
          <div class="muted st-note">Keeps the background still, draws theme effects at half the rate, and drops glass effects, so laptops and tablets run cooler.</div>
          <div class="st-note st-gpu" hidden>Graphics acceleration is off on this PC (an old or blocked graphics driver, or Remote Desktop), so the CPU draws every frame and motion can be choppy. Low power mode helps; updating the graphics driver helps more.</div>
          <div class="st-row"><span class="st-name">Touch screen mode</span>
            <span class="st-seg">${[['auto', 'Auto'], ['on', 'On'], ['off', 'Off']].map(([k, l]) => `<button data-touch="${k}">${l}</button>`).join('')}</span></div>
          <label class="st-row"><span class="st-name">Night mode</span><input type="checkbox" class="st-switch st-night-on"></label>
          <div class="st-night">
            <div class="st-row"><span class="st-name">Dim from</span>
              <span class="st-times"><input type="time" class="st-night-start"> to <input type="time" class="st-night-end"></span></div>
            <label class="st-row"><span class="st-name">Brightness</span><span class="st-night-val muted"></span></label>
            <input type="range" min="15" max="100" step="5" class="st-range st-night-dim">
            <div class="st-row"><span class="muted st-note">Shows only a dimmed clock. Tap or move the mouse to see everything for a minute.</span>
              <button class="st-night-try ghost">Try it</button></div>
          </div>
          <label class="st-row"><span class="st-name">Full screen</span><input type="checkbox" class="st-switch st-full"></label>
          <div class="st-row"><span class="st-name">Close the dashboard</span><button class="st-quit ghost">Exit</button></div>
        </section>
      </div>
      <footer>
        <button class="st-arrange">Arrange widgets</button>
        <button class="st-file ghost">Open config file</button>
      </footer>`;
    document.body.appendChild(panel);
    const scrim = document.createElement('div');
    scrim.className = 'settings-scrim';
    scrim.onclick = () => setOpen(false);
    document.body.appendChild(scrim);

    panel.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.widget != null) toggleWidget(Number(t.dataset.widget), t.checked);
      else if (t.dataset.add) addWidget(t.dataset.add);
      else if (t.classList.contains('st-full')) window.dashboard.setFullscreen(t.checked);
      else if (t.classList.contains('st-night-on')) {
        updateNight({ enabled: t.checked });
        const n = nightSettings();
        window.LayoutEditor.toast(t.checked ? `Night mode on, ${fmtTime(n.start)} to ${fmtTime(n.end)}` : 'Night mode off');
      } else if (t.classList.contains('st-night-start')) updateNight({ start: t.value });
      else if (t.classList.contains('st-night-end')) updateNight({ end: t.value });
      else if (t.classList.contains('st-night-dim')) updateNight({ dim: Number(t.value) / 100 });
      else if (t.classList.contains('st-vc-speaker')) {
        window.App.cfg.voice = { ...(window.App.cfg.voice || {}), speaker: t.value || undefined };
        window.dashboard.saveConfig({ voice: { speaker: t.value || null } });
      } else if (t.classList.contains('st-vc-lamp-pick')) {
        window.App.cfg.voice = { ...(window.App.cfg.voice || {}), lamp: t.value || undefined };
        window.dashboard.saveConfig({ voice: { lamp: t.value || null } });
      } else if (t.classList.contains('st-vc-on')) {
        window.dashboard.setVoice(t.checked).then((v) => {
          renderVoice(v);
          window.LayoutEditor.toast(t.checked ? (v.model === 'ready' ? 'Voice control on. Say “Hey Dashboard”…' : 'Voice control on. Downloading the speech model…') : 'Voice control off. The microphone is closed.');
        });
      } else if (t.classList.contains('st-rm-on')) {
        window.dashboard.setRemote(t.checked).then((r) => {
          renderRemote(r);
          window.LayoutEditor.toast(t.checked ? 'Phone remote on. If your computer asks, allow incoming connections (private networks only on Windows).' : 'Phone remote off');
        });
      } else if (t.classList.contains('st-upd-auto')) window.dashboard.setAutoUpdate(t.checked).then((u) => renderUpdates(u));
      else if (t.dataset.k === 'animatedBackground') updateDisplay({ animatedBackground: t.checked ? null : false });
    });
    panel.addEventListener('input', (e) => {
      const t = e.target;
      if (t.classList.contains('st-night-dim')) { panel.querySelector('.st-night-val').textContent = `${t.value}%`; return; }
      if (t.dataset.k === 'scale') {
        const v = Number(t.value) / 100;
        window.App.cfg.display.scale = v;
        window.App.applyDisplay(window.App.cfg.display);
        panel.querySelector('.st-scale-val').textContent = `${t.value}%`;
        saveDisplay({ scale: v });
      } else if (t.dataset.k === 'accent' || t.dataset.k === 'accent2') {
        const { cfg, applyDisplay } = window.App;
        cfg.display[t.dataset.k] = t.value;
        applyDisplay(cfg.display);
        panel.querySelector('.st-custom').classList.add('on');
        panel.querySelectorAll('.st-theme').forEach((b) => b.classList.remove('on'));
        saveDisplay({ [t.dataset.k]: t.value });
      }
    });
    panel.addEventListener('click', (e) => {
      const preset = e.target.closest('[data-preset]');
      const packMode = e.target.closest('[data-packmode]');
      const packBtn = e.target.closest('[data-pack]');
      if (packMode) { setPack(packMode.dataset.packmode); return; }
      if (packBtn) {
        const k = packBtn.dataset.pack;
        setPack(window.App.cfg.display.pack === k ? 'auto' : k);
        return;
      }
      const gridBtn = e.target.closest('[data-grid]');
      const snapBtn = e.target.closest('[data-snap]');
      const hit = e.target.closest('.st-loc-hit:not(.wo-hit)');
      const disp = e.target.closest('[data-display]');
      const unitsBtn = e.target.closest('[data-units]');
      const optsBtn = e.target.closest('[data-opts]');
      if (optsBtn) {
        e.preventDefault(); // don't flip the on/off switch in the same row
        const i = Number(optsBtn.dataset.opts);
        openOpts = openOpts === i ? null : i;
        render();
        return;
      }
      if (e.target.closest('.st-copy-btn')) {
        navigator.clipboard.writeText(e.target.closest('.st-copy-btn').dataset.copy).then(() => window.LayoutEditor.toast('Copied'));
        return;
      }
      if (e.target.closest('.st-sp-save')) {
        const id = panel.querySelector('.st-sp-id').value.trim();
        if (id) spotifyAction(() => window.dashboard.spotifySetClientId(id), 'Client ID saved');
        return;
      }
      if (e.target.closest('.st-ha-save')) {
        const url = panel.querySelector('.st-ha-url').value.trim();
        const token = panel.querySelector('.st-ha-token').value.trim();
        e.target.closest('.st-ha-save').textContent = 'Checking…';
        haAction(() => window.dashboard.haSave(url, token), 'Home Assistant connected');
        return;
      }
      const perfBtn = e.target.closest('[data-perf]');
      if (perfBtn) {
        const v = perfBtn.dataset.perf;
        updateDisplay({ performance: v === 'full' ? null : v });
        window.LayoutEditor.toast(v === 'low' ? 'Low power mode on' : v === 'auto' ? 'Low power mode when running on battery' : 'Low power mode off');
        return;
      }
      const touchBtn = e.target.closest('[data-touch]');
      if (touchBtn) {
        const v = touchBtn.dataset.touch;
        updateDisplay({ touchMode: v === 'on' ? true : v === 'off' ? false : null });
        window.LayoutEditor.toast(v === 'on' ? 'Touch screen mode on' : v === 'off' ? 'Touch screen mode off' : 'Touch screen mode: automatic');
        return;
      }
      if (e.target.closest('.st-night-try')) { setOpen(false); window.Night.preview(); return; }
      if (e.target.closest('.st-quit')) {
        const b = e.target.closest('.st-quit');
        if (b.dataset.sure) window.dashboard.quit();
        else { b.dataset.sure = '1'; b.textContent = 'Tap again to exit'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Exit'; }, 4000); }
        return;
      }
      if (e.target.closest('.st-vc-brief')) { setOpen(false); window.Briefing.speak().catch((err) => window.LayoutEditor.toast(String(err.message).replace(/^.*?Error: /, ''), true)); return; }
      if (e.target.closest('.st-vc-retry')) { window.dashboard.voiceRetry().then((v) => renderVoice(v)); return; }
      if (e.target.closest('.st-rm-pair-btn')) {
        window.dashboard.remotePair().then((r) => { remoteQr = r.qr; renderRemote(r); }).catch((err) => window.LayoutEditor.toast(err.message, true));
        return;
      }
      if (e.target.closest('.st-rm-stop')) { remoteQr = ''; window.dashboard.remoteStopPair().then((r) => renderRemote(r)); return; }
      if (e.target.closest('.st-rm-forget')) {
        window.dashboard.remoteForget(e.target.closest('.st-rm-forget').dataset.dev).then((r) => { renderRemote(r); window.LayoutEditor.toast('Phone removed'); });
        return;
      }
      if (e.target.closest('.st-upd-check')) { window.dashboard.checkForUpdates().then((u) => renderUpdates(u)); return; }
      if (e.target.closest('.st-cal-add')) {
        const url = panel.querySelector('.st-cal-url').value.trim();
        if (!url) return;
        e.target.closest('.st-cal-add').textContent = 'Checking…';
        panelAction(() => window.dashboard.calendarAdd(panel.querySelector('.st-cal-name').value, url, panel.querySelector('.st-cal-color').value), 'Calendar added', renderCal, 'calendar');
        return;
      }
      if (e.target.closest('.st-cal-rm')) { panelAction(() => window.dashboard.calendarRemove(Number(e.target.closest('.st-cal-rm').dataset.cal)), 'Calendar removed', renderCal, 'calendar'); return; }
      if (e.target.closest('.st-pt-save')) {
        e.target.closest('.st-pt-save').textContent = 'Checking…';
        panelAction(() => window.dashboard.portainerSave(panel.querySelector('.st-pt-url').value, panel.querySelector('.st-pt-token').value, panel.querySelector('.st-pt-env').value), 'Portainer connected', renderPT, 'server');
        return;
      }
      if (e.target.closest('.st-pt-clear')) { panelAction(() => window.dashboard.portainerClear(), 'Portainer disconnected', renderPT, 'server'); return; }
      if (e.target.closest('.st-ha-clear')) { haAction(() => window.dashboard.haClear(), 'Home Assistant disconnected'); return; }
      if (e.target.closest('.st-sp-clear')) { spotifyAction(() => window.dashboard.spotifySetClientId('')); return; }
      if (e.target.closest('.st-sp-disc')) { spotifyAction(() => window.dashboard.spotifyDisconnect(), 'Spotify disconnected'); return; }
      if (e.target.closest('.st-sp-connect')) {
        e.target.closest('.st-sp-connect').textContent = 'Waiting for Spotify sign-in…';
        spotifyAction(() => window.dashboard.spotifyConnect(), 'Spotify connected');
        return;
      }
      if (hit) {
        setLocation(panel.querySelector('.st-loc-results')._results[Number(hit.dataset.i)]);
      } else if (e.target.closest('.st-loc-go')) {
        searchLocation();
      } else if (unitsBtn) {
        setUnits(unitsBtn.dataset.units);
      } else if (disp) {
        window.dashboard.moveToDisplay(Number(disp.dataset.display))
          .then(() => setTimeout(renderDisplays, 900))
          .catch((err) => window.LayoutEditor.toast(String(err.message).replace(/^.*?Error: /, ''), true));
      } else if (e.target.closest('.st-identify')) {
        window.dashboard.identifyDisplays();
      } else if (snapBtn) {
        const n = Number(snapBtn.dataset.snap);
        window.LayoutEditor.setSnap(n);
        window.App.cfg.grid = { ...(window.App.cfg.grid || {}), snap: n };
        window.dashboard.saveConfig({ grid: { snap: n } });
        render();
      } else if (gridBtn) {
        const [dc, dr] = gridBtn.dataset.grid.split(',').map(Number);
        setGrid(dc, dr);
      } else if (preset) {
        pickPreset(preset.dataset.preset);
      } else if (e.target.closest('.st-reset')) {
        updateDisplay({ accent: null, accent2: null });
      } else if (e.target.closest('.st-close')) setOpen(false);
      else if (e.target.closest('.st-arrange')) { setOpen(false); window.LayoutEditor.setEditing(true); }
      else if (e.target.closest('.st-file')) window.dashboard.openConfigFile();
    });

    panel.querySelector('.st-loc-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') searchLocation(); });
    panel.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      if (e.target.classList.contains('st-sp-id')) panel.querySelector('.st-sp-save').click();
      else if (e.target.closest('.st-pt-form')) panel.querySelector('.st-pt-save').click();
      else if (e.target.closest('.st-ha-form') && panel.querySelector('.st-ha .st-ha-save') && e.target.closest('.st-ha')) panel.querySelector('.st-ha-save').click();
    });
    window.dashboard.onDisplaysChanged(() => { if (open) renderDisplays(); });
    // Update progress: a small pill on screen while downloading or installing, and live text in Settings.
    const pill = document.createElement('div');
    pill.className = 'upd-pill';
    pill.hidden = true;
    document.body.appendChild(pill);
    window.dashboard.onUpdateChanged((u) => {
      if (open) renderUpdates(u);
      const show = u.status === 'downloading' || u.status === 'restarting';
      pill.hidden = !show;
      if (show) pill.innerHTML = `<span class="spinner"></span>${u.status === 'restarting' ? `Installing ${D.esc(u.latest)}…` : `Updating to ${D.esc(u.latest)} · ${u.progress || 0}%`}`;
    });

    // A phone just paired (or pairing timed out): refresh the section.
    window.dashboard.onVoiceChanged((v) => { if (open) renderVoice(v); });
    let phones = null;
    window.dashboard.remoteStatus().then((r) => { phones = r.devices.length; }).catch(() => {});
    window.dashboard.onRemoteChanged((r) => {
      if (phones != null && r.devices.length > phones) window.LayoutEditor.toast(`${r.devices[r.devices.length - 1].name} paired`);
      phones = r.devices.length;
      if (open) renderRemote(r);
    });

    document.getElementById('settings-toggle').onclick = () => setOpen(!open);
    document.addEventListener('keydown', (e) => {
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'checkbox' && e.target.type !== 'range') return;
      if (e.key === 's' || e.key === 'S') setOpen(!open);
      else if (e.key === 'Escape' && open) setOpen(false);
    });
  }

  return { init, isOpen: () => open, open: () => setOpen(true), toggleWidget, updateDisplay, updateNight, widgetName, pickPreset, setPack };
})();
