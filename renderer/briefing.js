// Weather briefing: reads the current weather and today's forecast aloud, with a card on screen while it talks.
// Start it with "Hey Dashboard, what's the weather", the Try it button in Settings › Voice control, or the phone remote.
// Speech uses the voices installed on this computer (Windows or Mac voices, or speech-dispatcher on Linux; only ones that run locally); nothing is sent anywhere.
window.Briefing = (() => {
  const CODES = {
    0: ['clear', '☀️', '🌙'], 1: ['mostly clear', '🌤️', '🌙'], 2: ['partly cloudy', '⛅', '☁️'], 3: ['cloudy', '☁️'],
    45: ['foggy', '🌫️'], 48: ['foggy, with freezing fog', '🌫️'],
    51: ['drizzling lightly', '🌦️'], 53: ['drizzling', '🌦️'], 55: ['drizzling heavily', '🌧️'], 56: ['freezing drizzle', '🌧️'], 57: ['freezing drizzle', '🌧️'],
    61: ['raining lightly', '🌦️'], 63: ['raining', '🌧️'], 65: ['raining heavily', '🌧️'], 66: ['freezing rain', '🌧️'], 67: ['freezing rain', '🌧️'],
    71: ['snowing lightly', '🌨️'], 73: ['snowing', '🌨️'], 75: ['snowing heavily', '❄️'], 77: ['snow grains', '🌨️'],
    80: ['showers', '🌦️'], 81: ['showers', '🌧️'], 82: ['heavy showers', '⛈️'], 85: ['snow showers', '🌨️'], 86: ['heavy snow showers', '❄️'],
    95: ['thunderstorms', '⛈️'], 96: ['thunderstorms with hail', '⛈️'], 99: ['thunderstorms with hail', '⛈️'],
  };
  // Forecast words for a whole day ("Tomorrow: rain, high of 45").
  const DAY_WORDS = { 0: 'sunny', 1: 'mostly sunny', 2: 'partly cloudy', 3: 'cloudy', 45: 'foggy', 48: 'foggy', 51: 'light drizzle', 53: 'drizzle', 55: 'drizzle',
    56: 'freezing drizzle', 57: 'freezing drizzle', 61: 'light rain', 63: 'rain', 65: 'heavy rain', 66: 'freezing rain', 67: 'freezing rain', 71: 'light snow',
    73: 'snow', 75: 'heavy snow', 77: 'snow', 80: 'showers', 81: 'showers', 82: 'heavy showers', 85: 'snow showers', 86: 'snow showers', 95: 'thunderstorms', 96: 'thunderstorms', 99: 'thunderstorms' };
  const r = Math.round;
  let card = null;
  let hideTimer = null;

  // Only voices that run on this computer, never online ones.
  function voices() {
    return (window.speechSynthesis?.getVoices() || []).filter((v) => v.localService);
  }
  function pickVoice() {
    const all = voices();
    const want = window.App?.cfg?.voice?.speaker;
    return all.find((v) => v.name === want) || all.find((v) => /^en[-_]US/i.test(v.lang)) || all.find((v) => /^en/i.test(v.lang)) || all[0] || null;
  }

  function text(d, now = new Date()) {
    const c = d.current;
    const unit = d.units.temp === '°C' ? 'degrees Celsius' : 'degrees';
    const h = now.getHours();
    const hello = h < 5 ? 'Hello' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    const cond = (CODES[c.code] || ['clear'])[0];
    const parts = [`${hello}. Right now in ${(d.place || '').split(',')[0] || 'your area'}, it's ${r(c.temp)} ${unit} and ${cond}.`];
    if (Math.abs(r(c.feelsLike) - r(c.temp)) >= 3) parts.push(`It feels like ${r(c.feelsLike)}.`);
    const windy = d.units.wind === 'mph' ? c.wind >= 15 : c.wind >= 25;
    if (windy) parts.push(`It's windy, with winds around ${r(c.wind)} ${d.units.wind === 'mph' ? 'miles per hour' : 'kilometers per hour'}.`);
    const t = d.today;
    if (t) {
      const later = h >= 17 ? 'Tonight' : 'Today';
      let line = later === 'Tonight' ? `Tonight's low is ${r(t.low)}` : `Today's high is ${r(t.high)} and the low is ${r(t.low)}`;
      if (t.precip != null && t.precip >= 20) line += `, with a ${r(t.precip / 10) * 10} percent chance of ${/snow/.test(DAY_WORDS[t.code] || '') ? 'snow' : 'rain'}`;
      parts.push(`${line}.`);
    }
    const tm = d.daily?.[0];
    if (tm) parts.push(`Tomorrow, ${DAY_WORDS[tm.code] || 'mixed weather'}, with a high of ${r(tm.high)}${tm.precip != null && tm.precip >= 30 ? ` and a ${r(tm.precip / 10) * 10} percent chance of precipitation` : ''}.`);
    return parts.join(' ');
  }

  function showCard(d, words) {
    const { esc } = Dashboard;
    if (!card) {
      card = document.createElement('div');
      card.className = 'briefing';
      card.addEventListener('click', stop);
      document.body.appendChild(card);
    }
    const c = d.current;
    const icon = (CODES[c.code] || ['', '🌡️'])[c.isDay === false && CODES[c.code]?.[2] ? 2 : 1];
    card.innerHTML = `<div class="bf-icon">${icon}</div>
      <div class="bf-body"><div class="bf-head"><b>${r(c.temp)}${esc(d.units.temp)}</b> ${esc(d.place || '')}</div>
      <div class="bf-text">${esc(words)}</div></div>`;
    requestAnimationFrame(() => card.classList.add('on'));
  }
  function hide() {
    clearTimeout(hideTimer);
    if (card) card.classList.remove('on');
  }
  function stop() {
    window.speechSynthesis?.cancel();
    hide();
  }

  // Fetch the weather, show the card and read it aloud. Returns the text (for the voice indicator).
  async function speak() {
    const d = await window.dashboard.getData('weather', { days: 2 });
    const words = text(d);
    window.Night?.wake();
    showCard(d, words);
    clearTimeout(hideTimer);
    const synth = window.speechSynthesis;
    const voice = synth && pickVoice();
    if (!voice) { hideTimer = setTimeout(hide, 15000); return words; }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(words);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 1;
    u.onend = () => { hideTimer = setTimeout(hide, 2500); };
    u.onerror = () => { hideTimer = setTimeout(hide, 8000); };
    // Some Windows voices never fire onend; hide the card after a generous time anyway.
    hideTimer = setTimeout(hide, Math.max(12000, words.length * 90));
    synth.speak(u);
    return words;
  }

  // Voices load a moment after start-up in Chromium.
  window.speechSynthesis?.addEventListener?.('voiceschanged', () => {});

  return { speak, stop, text, voices };
})();
