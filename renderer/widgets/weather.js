// Current conditions and a short forecast from Open-Meteo (no API key).
// Options: location ("Chicago" or "Austin, TX"), or latitude + longitude; units ("imperial" | "metric"); days (4); label.
(() => {
  const CODES = {
    0: ['Clear', '☀️', '🌙'], 1: ['Mostly clear', '🌤️', '🌙'], 2: ['Partly cloudy', '⛅', '☁️'], 3: ['Overcast', '☁️'],
    45: ['Fog', '🌫️'], 48: ['Freezing fog', '🌫️'],
    51: ['Light drizzle', '🌦️'], 53: ['Drizzle', '🌦️'], 55: ['Heavy drizzle', '🌧️'], 56: ['Freezing drizzle', '🌧️'], 57: ['Freezing drizzle', '🌧️'],
    61: ['Light rain', '🌦️'], 63: ['Rain', '🌧️'], 65: ['Heavy rain', '🌧️'], 66: ['Freezing rain', '🌧️'], 67: ['Freezing rain', '🌧️'],
    71: ['Light snow', '🌨️'], 73: ['Snow', '🌨️'], 75: ['Heavy snow', '❄️'], 77: ['Snow grains', '🌨️'],
    80: ['Showers', '🌦️'], 81: ['Showers', '🌧️'], 82: ['Heavy showers', '⛈️'], 85: ['Snow showers', '🌨️'], 86: ['Snow showers', '❄️'],
    95: ['Thunderstorm', '⛈️'], 96: ['Thunderstorm, hail', '⛈️'], 99: ['Thunderstorm, hail', '⛈️'],
  };
  const info = (code, isDay = true) => {
    const c = CODES[code] || ['—', '❔'];
    return { text: c[0], icon: !isDay && c[2] ? c[2] : c[1] };
  };
  const r = Math.round;

  Dashboard.register('weather', {
    title: 'Weather',
    source: 'weather',
    refreshSeconds: 600,
    render(body, d, ctx) {
      const { esc } = Dashboard;
      const now = info(d.current.code, d.current.isDay);
      ctx.setSubtitle(d.place);
      body.innerHTML = `
        <div class="now">
          <div class="icon">${now.icon}</div>
          <div class="temp">${r(d.current.temp)}${d.units.temp}</div>
          <div>
            <div class="desc">${now.text}</div>
            <div class="details">Feels ${r(d.current.feelsLike)}° · ${r(d.current.humidity)}% humidity · ${r(d.current.wind)} ${d.units.wind}</div>
          </div>
        </div>
        <div class="days">${d.daily.map((day) => {
          const i = info(day.code);
          const name = new Date(`${day.date}T12:00`).toLocaleDateString([], { weekday: 'short' });
          return `<div class="day"><div class="d">${esc(name)}</div><div class="i">${i.icon}</div>
            <div class="hl">${r(day.high)}° <span class="muted">${r(day.low)}°</span></div>
            ${day.precip ? `<div class="p">${day.precip}% 💧</div>` : '<div class="p">&nbsp;</div>'}</div>`;
        }).join('')}</div>`;
    },
  });
})();
