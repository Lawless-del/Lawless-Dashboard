// Today's events (and the next few days) from Google Calendar or any iCal link, plus countdowns.
// Add calendars in Settings › Calendar. Countdowns and how many days to show are under Widgets › Calendar › Options.
// Options: days (3), holidays (true), countdowns ([{ name, date: "2027-03-14", emoji }]), maxCountdowns (4)
Dashboard.register('calendar', {
  title: 'Calendar',
  source: 'calendar',
  refreshSeconds: 300,
  defaultSize: [2, 2],
  defaults: { days: 3, countdowns: [] },
  render(body, d, ctx) {
    const { esc } = Dashboard;
    const now = new Date();
    ctx.setSubtitle(now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }));
    const time = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(':00', '');
    const dayKey = (ms) => new Date(ms).toDateString();
    const label = (ms) => {
      const diff = Math.round((new Date(ms).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
      if (diff <= 0) return 'Today';
      if (diff === 1) return 'Tomorrow';
      return new Date(ms).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
    };

    // Group events by day; all-day and multi-day events show on each day they cover (from today on).
    const groups = new Map();
    const start = new Date().setHours(0, 0, 0, 0);
    for (let i = 0; i < d.days; i++) groups.set(dayKey(start + i * 864e5), []);
    for (const e of d.events) {
      for (const k of groups.keys()) {
        const dayStart = new Date(k).getTime(), dayEnd = dayStart + 864e5;
        if (e.start < dayEnd && e.end > dayStart && (e.allDay || dayKey(e.start) === k || e.start < dayStart)) groups.get(k).push(e);
      }
    }

    const evHtml = (e) => {
      const live = !e.allDay && e.start <= Date.now() && e.end > Date.now();
      const when = e.allDay ? 'All day' : `${time(e.start)}${e.end > e.start ? ` – ${time(e.end)}` : ''}`;
      return `<div class="cal-ev${live ? ' now' : ''}${!e.allDay && e.end < Date.now() ? ' past' : ''}" style="${e.color ? `--cal:${esc(e.color)}` : ''}">
        <span class="cal-bar"></span>
        <span class="cal-when">${esc(when)}</span>
        <span class="cal-title">${esc(e.title)}${e.location ? `<small>${esc(e.location)}</small>` : ''}</span>
        ${live ? '<span class="cal-live">Now</span>' : ''}
      </div>`;
    };
    const dayHtml = [...groups.entries()].map(([k, list], i) => (i > 0 && !list.length ? '' : `
      <div class="cal-day"><div class="cal-dh">${esc(label(new Date(k).getTime()))}</div>
        ${list.length ? list.map(evHtml).join('') : `<div class="cal-empty">${d.connected ? 'Nothing scheduled' : 'Add a calendar in Settings (S) › Calendar'}</div>`}
      </div>`)).join('');

    const cds = d.countdowns.map((c) => `
      <div class="cal-cd${c.holiday ? '' : ' mine'}">
        <span class="cal-emoji">${esc(c.emoji || '📅')}</span>
        <span class="cal-cdn">${esc(c.name)}<small>${esc(new Date(c.date).toLocaleDateString([], { month: 'short', day: 'numeric' }))}</small></span>
        <span class="cal-days">${c.days === 0 ? '<b>Today</b>' : `<b>${c.days}</b>${c.days === 1 ? 'day' : 'days'}`}</span>
      </div>`).join('');

    body.innerHTML = `
      ${d.errors.length ? `<div class="cal-err">${esc(d.errors[0])}</div>` : ''}
      <div class="cal-main"><div class="as-view"><div class="as-track"><div>${dayHtml}</div></div></div></div>
      ${cds ? `<div class="cal-cds">${cds}</div>` : ''}`;
    Dashboard.autoScroll(body.querySelector('.cal-main'), ctx);
  },
});
