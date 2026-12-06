// Voice control: say "Hey Dashboard" and then a command, like "Hey Dashboard, night mode".
// Speech recognition runs on this PC with Vosk, in a hidden listener window (renderer/voice-listener.*) that only
// sends back the words it heard. No audio is saved or sent anywhere. This file turns those words into actions.
// The microphone is only open while Voice control is on in Settings; turning it off closes it completely.
window.Voice = (() => {
  const WAKE_MS = 7000;
  let listening = false;
  let awakeUntil = 0;
  let pill = null;
  let pillTimer = null;
  let state = 'off';

  // ---- Commands ----
  // Spoken names for widgets. Each widget can be called any of these.
  const WIDGET_WORDS = {
    clock: ['clock'], weather: ['weather'], stocks: ['markets', 'stocks'], lofi: ['music', 'radio'], worldradio: ['world radio'],
    solarwinds: ['tickets'], flights: ['flights'], sky: ['sky'], sports: ['sports', 'scores'], radar: ['radar'], photos: ['photos', 'pictures'],
    crypto: ['crypto'], gas: ['gas prices'], spotify: ['spotify'], homeassistant: ['home'], calendar: ['calendar'], network: ['network'],
    server: ['server'], verse: ['verse', 'bible verse'], todo: ['chores', 'to do list', 'list'], f1: ['formula one', 'f one'],
    notepad: ['note pad', 'notes'],
  };
  const PRESET_WORDS = { midnight: 'midnight', aurora: 'aurora', sunset: 'sunset', ocean: 'ocean', ember: 'ember', grape: 'grape', mono: 'graphite', daylight: 'daylight' };
  const PACK_WORDS = { newyear: 'new year', christmas: 'christmas', valentines: 'valentine', stpatricks: 'saint patrick', july4: 'fourth of july', halloween: 'halloween', thanksgiving: 'thanksgiving', winter: 'winter', spring: 'spring', summer: 'summer', fall: 'fall' };

  // Every command as [phrase, action]. Vosk only listens for these phrases, which makes it far more accurate.
  function commands() {
    const c = [
      ['night mode', { kind: 'nightNow' }], ['go to sleep', { kind: 'nightNow' }], ['good night', { kind: 'nightNow' }],
      ['wake up', { kind: 'wake' }], ['good morning', { kind: 'wake' }],
      ['play music', { kind: 'music', act: 'play' }], ['play', { kind: 'music', act: 'play' }], ['resume', { kind: 'music', act: 'play' }],
      ['pause', { kind: 'music', act: 'pause' }], ['pause music', { kind: 'music', act: 'pause' }], ['stop music', { kind: 'music', act: 'pause' }], ['stop', { kind: 'music', act: 'pause' }],
      ['next song', { kind: 'music', act: 'next' }], ['skip', { kind: 'music', act: 'next' }], ['next', { kind: 'music', act: 'next' }],
      ['previous song', { kind: 'music', act: 'previous' }], ['go back', { kind: 'music', act: 'previous' }],
      ['bigger text', { kind: 'scale', by: 0.1 }], ['smaller text', { kind: 'scale', by: -0.1 }],
      ['open settings', { kind: 'settings', on: true }], ['close settings', { kind: 'settings', on: false }],
      ['reload', { kind: 'reload' }], ['refresh', { kind: 'reload' }],
      ["what's the weather", { kind: 'briefing' }], ['what is the weather', { kind: 'briefing' }], ["what's the weather like", { kind: 'briefing' }],
      ["how's the weather", { kind: 'briefing' }], ['how is the weather', { kind: 'briefing' }], ['weather briefing', { kind: 'briefing' }],
      ['weather report', { kind: 'briefing' }], ['give me the weather', { kind: 'briefing' }], ["today's forecast", { kind: 'briefing' }],
      ['forecast', { kind: 'briefing' }], ['stop talking', { kind: 'hush' }], ['be quiet', { kind: 'hush' }],
      ['karaoke', { kind: 'karaoke', on: true }], ['karaoke mode', { kind: 'karaoke', on: true }], ['karaoke time', { kind: 'karaoke', on: true }], ['start karaoke', { kind: 'karaoke', on: true }], ['start karaoke mode', { kind: 'karaoke', on: true }],
      ['show lyrics', { kind: 'karaoke', on: true }], ['show the lyrics', { kind: 'karaoke', on: true }],
      ['stop karaoke', { kind: 'karaoke', on: false }], ['close karaoke', { kind: 'karaoke', on: false }], ['karaoke off', { kind: 'karaoke', on: false }],
      ['hide lyrics', { kind: 'karaoke', on: false }], ['hide the lyrics', { kind: 'karaoke', on: false }],
      ['turn on the lamp', { kind: 'lamp', on: true }], ['turn the lamp on', { kind: 'lamp', on: true }], ['turn on lamp', { kind: 'lamp', on: true }], ['lamp on', { kind: 'lamp', on: true }],
      ['turn off the lamp', { kind: 'lamp', on: false }], ['turn the lamp off', { kind: 'lamp', on: false }], ['turn off lamp', { kind: 'lamp', on: false }], ['lamp off', { kind: 'lamp', on: false }],
      ['live weather', { kind: 'pack', value: 'live' }], ['live weather theme', { kind: 'pack', value: 'live' }],
      ['seasonal themes', { kind: 'pack', value: 'auto' }], ['theme packs on', { kind: 'pack', value: 'auto' }], ['theme packs off', { kind: 'pack', value: 'off' }],
    ];
    for (const [type, words] of Object.entries(WIDGET_WORDS)) {
      for (const w of words) {
        c.push([`show ${w}`, { kind: 'widget', type, on: true }], [`show the ${w}`, { kind: 'widget', type, on: true }],
          [`hide ${w}`, { kind: 'widget', type, on: false }], [`hide the ${w}`, { kind: 'widget', type, on: false }]);
      }
    }
    for (const [key, w] of Object.entries(PRESET_WORDS)) c.push([`${w} theme`, { kind: 'theme', preset: key }], [`theme ${w}`, { kind: 'theme', preset: key }]);
    for (const [key, w] of Object.entries(PACK_WORDS)) c.push([`${w} theme`, { kind: 'pack', value: key }]);
    return c;
  }
  const COMMANDS = commands();
  // Same clean-up for commands and for what was heard ("what's" -> "whats").
  const norm = (t) => String(t || '').toLowerCase().replace(/'/g, '').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  const BY_PHRASE = new Map(COMMANDS.map(([p, a]) => [norm(p), a]));

  // "hey dashboard night mode" -> { wake: true, action } ; "night mode" -> { action } ; "hey dashboard" -> { wake: true }
  function parse(text) {
    let t = ` ${norm(text)} `;
    let wake = false;
    let hey = false;
    const m = t.match(/ (hey |okay |ok )?dashboard /);
    if (m) { wake = true; hey = !!m[1]; t = t.slice(m.index + m[0].length - 1); }
    const phrase = t.trim();
    return { wake, hey, phrase, action: BY_PHRASE.get(phrase) || null };
  }

  // ---- Telling speech from music ----
  // The recognizer only knows our phrases, so music or TV gets squeezed into the closest one, often "dashboard".
  // Each word comes with how sure the recognizer is (0-1) and how long it lasted, so a wake word only counts
  // when it was clear and long enough to be spoken. While the dashboard itself is playing music the bar is higher.
  const MIN_WAKE_SEC = 0.3;
  function musicPlaying() {
    return !!document.querySelector('.widget.lofi.playing, .widget.worldradio.playing, .widget.spotify .spf.playing');
  }
  function check(r, words) {
    if (!Array.isArray(words) || !words.length) return true; // older listener without word details
    const loud = musicPlaying();
    if (r.wake) {
      const i = words.findIndex((w) => w.word === 'dashboard');
      const d = words[i];
      if (!d || d.end - d.start < MIN_WAKE_SEC) return false;
      // "Hey Dashboard" on its own (then a pause) is the easiest thing for music to fake, so it needs the most.
      const need = (r.action ? 0.9 : r.hey ? 0.93 : 0.97) + (loud ? 0.04 : 0);
      if (d.conf < Math.min(need, 0.99)) return false;
      if (r.hey && words[i - 1] && words[i - 1].conf < 0.6) return false;
      const rest = words.slice(i + 1);
      return !r.action || !rest.length || avg(rest) >= (loud ? 0.8 : 0.7);
    }
    return avg(words) >= (loud ? 0.85 : 0.75); // a command right after the wake word, without saying it again
  }
  const avg = (ws) => ws.reduce((n, w) => n + w.conf, 0) / ws.length;

  function grammar() {
    const phrases = new Set(['hey dashboard', 'dashboard', '[unk]']);
    for (const [p] of COMMANDS) { phrases.add(p); phrases.add(`hey dashboard ${p}`); }
    return JSON.stringify([...phrases]);
  }

  // ---- Doing things ----
  const S = () => window.Settings;
  function music(act) {
    const sp = document.querySelector('.widget.spotify .spf');
    if (sp && sp.offsetParent) {
      const playing = sp.classList.contains('playing');
      if ((act === 'play' && playing) || (act === 'pause' && !playing)) return true;
      const btn = sp.querySelector(`[data-act="${act === 'play' || act === 'pause' ? 'toggle' : act}"]`);
      if (btn) { btn.click(); return true; }
    }
    const lofi = document.querySelector('.widget.lofi');
    if (lofi) {
      const playing = lofi.classList.contains('playing');
      if ((act === 'play' && playing) || (act === 'pause' && !playing)) return true;
      const btn = lofi.querySelector(`[data-a="${act === 'play' || act === 'pause' ? 'toggle' : act === 'previous' ? 'prev' : 'next'}"]`);
      if (btn) { btn.click(); return true; }
    }
    const wr = document.querySelector('.widget.worldradio .wr-play');
    if (wr && (act === 'play' || act === 'pause')) { wr.click(); return true; }
    return false;
  }

  async function run(a) {
    const { cfg } = window.App;
    switch (a.kind) {
      case 'nightNow': window.Night.preview(); return 'Night mode';
      case 'wake': window.Night.wake(); return 'Awake';
      case 'music': return music(a.act) ? { play: 'Playing', pause: 'Paused', next: 'Next', previous: 'Previous' }[a.act] : 'No music widget';
      case 'scale': {
        const v = Math.min(1.7, Math.max(0.7, Math.round(((cfg.display.scale || 1) + a.by) * 20) / 20));
        S().updateDisplay({ scale: v });
        return `Text ${Math.round(v * 100)}%`;
      }
      case 'settings': if (a.on) window.Settings.open(); else document.querySelector('.settings .st-close')?.click(); return a.on ? 'Settings' : 'Closed';
      case 'reload': setTimeout(() => location.reload(), 600); return 'Reloading';
      case 'briefing': await window.Briefing.speak(); return 'Weather briefing';
      case 'hush': window.Briefing.stop(); return 'Quiet';
      case 'karaoke': if (a.on) window.Karaoke.show(); else window.Karaoke.hide(); return a.on ? 'Karaoke' : 'Karaoke off';
      case 'lamp': {
        // Lamps on the Home widget win when there are several, then the widget refreshes to show the change.
        const items = window.App.items.filter((it) => it.type === 'homeassistant');
        const shown = items.flatMap((it) => it.ctx?._ha?.d?.entities?.map((e) => e.id) || []);
        let r;
        try { r = await window.dashboard.haLamp(a.on, shown); } catch (e) { return String(e.message).replace(/^.*?Error: /, ''); }
        items.forEach((it) => it.ctx?.refresh?.());
        return `${r.names.join(', ')} ${a.on ? 'on' : 'off'}`;
      }
      case 'theme': S().pickPreset(a.preset); return `${window.Themes.presets[a.preset].name} theme`;
      case 'pack': S().setPack(a.value); return a.value === 'live' ? 'Live weather' : a.value === 'off' ? 'Theme packs off' : a.value === 'auto' ? 'Seasonal themes' : `${window.Packs.list[a.value].name} theme`;
      case 'widget': {
        const index = cfg.widgets.findIndex((w) => w.type === a.type);
        const name = index >= 0 ? S().widgetName(cfg.widgets[index]) : a.type;
        if (index < 0) return `No ${name} widget`;
        if ((cfg.widgets[index].enabled !== false) === a.on) return a.on ? `${name} is on` : `${name} is off`;
        await S().toggleWidget(index, a.on);
        return a.on ? `${name} on` : `${name} off`;
      }
      default: return '';
    }
  }

  // ---- Mic indicator ----
  const MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  function show(mode, text, ms) {
    if (!pill) {
      pill = document.createElement('div');
      pill.className = 'voice-pill';
      pill.innerHTML = `${MIC}<span></span>`;
      document.body.appendChild(pill);
    }
    state = mode;
    pill.dataset.mode = mode;
    pill.hidden = mode === 'off';
    pill.querySelector('span').textContent = text || '';
    pill.title = mode === 'idle' ? 'Voice control is listening for "Hey Dashboard". Nothing is recorded.' : '';
    clearTimeout(pillTimer);
    if (ms) pillTimer = setTimeout(() => show(Date.now() < awakeUntil ? 'awake' : 'idle', Date.now() < awakeUntil ? 'Listening…' : ''), ms);
  }

  async function heard(text, words) {
    const r = parse(text);
    const awake = Date.now() < awakeUntil;
    if (!r.wake && !awake) return; // not talking to the dashboard
    if (!r.wake && !r.action) return; // background noise while waiting for a command: keep waiting, don't restart the wait
    if (!check(r, words)) return; // most likely music or TV, not someone talking to it
    if (r.action) {
      awakeUntil = 0;
      let msg = '';
      try { msg = await run(r.action); } catch (e) { msg = String(e.message || e); }
      show('done', `“${r.phrase}” · ${msg}`, 3500);
    } else if (!r.phrase) {
      awakeUntil = Date.now() + WAKE_MS;
      show('awake', 'Listening…', WAKE_MS);
    } else if (r.phrase !== 'unk') {
      awakeUntil = Date.now() + WAKE_MS;
      show('awake', "Didn't catch that. Try again…", WAKE_MS);
    }
  }

  // ---- Listener status (from the hidden listener window) and on/off ----
  function onState(m) {
    if (m.state === 'listening') { listening = true; show('idle', ''); }
    else if (m.state === 'loading') show('loading', 'Starting voice control…');
    else if (m.state === 'error') {
      listening = false;
      show('error', m.message, 10000);
      window.LayoutEditor?.toast(`Voice control: ${m.message}`, true);
    } else { listening = false; awakeUntil = 0; show('off'); }
  }

  // Called with the main process's voice status (on/off and whether the model is downloaded).
  function apply(s) {
    if (!s.enabled) { listening = false; awakeUntil = 0; show('off'); }
    else if (s.model === 'downloading') show('loading', `Downloading speech model… ${s.progress}%`);
    else if (s.model === 'error') show('error', s.error, 10000);
  }

  function init() {
    window.dashboard.setVoiceGrammar(grammar());
    window.dashboard.onVoiceChanged(apply);
    window.dashboard.onVoiceState(onState);
    // Only finished phrases count. Half-heard ones used to light up "Listening…" whenever music sounded a bit
    // like "dashboard", without the dashboard actually waiting for a command.
    window.dashboard.onVoiceHeard((m) => { if (m.final) heard(m.text, m.words); });
    window.dashboard.voiceStatus().then(apply).catch(() => {});
  }

  return { init, apply, parse, check, run, heard, grammar, isOn: () => listening, _commands: COMMANDS };
})();
