// Clock and date. Options: hour12 (true), showSeconds (false), showDate (true), timeZone (e.g. "America/Chicago").
Dashboard.register('clock', {
  title: '',
  mount(body, { options: o, onCleanup }) {
    const tick = () => {
      const now = new Date();
      const t = now.toLocaleTimeString([], {
        hour: 'numeric', minute: '2-digit', second: o.showSeconds ? '2-digit' : undefined,
        hour12: o.hour12 !== false, timeZone: o.timeZone,
      });
      const [time, ampm = ''] = t.split(' ');
      const date = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', timeZone: o.timeZone });
      body.innerHTML = `<div class="time">${time}<span class="ampm">${ampm}</span></div>${o.showDate !== false ? `<div class="date">${date}</div>` : ''}`;
    };
    tick();
    const t = setInterval(tick, 1000);
    onCleanup(() => clearInterval(t));
  },
});
