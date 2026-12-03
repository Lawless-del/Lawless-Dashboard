// Calendar: today's (and the next few days') events from Google Calendar or any other iCal feed,
// plus countdowns to holidays and your own dates.
// Calendar addresses are private links, so they're added in Settings › Calendar and kept in
// config.json under secrets.calendar (on this PC only). The page only ever sees event details.

const ICAL = require('ical.js');

let configRef = null;
const feedCache = new Map(); // url -> { at, text }

function calendars() {
  return (configRef.load().secrets?.calendar?.feeds || []).filter((f) => f && f.url);
}

async function fetchFeed(url) {
  const hit = feedCache.get(url);
  if (hit && Date.now() - hit.at < 5 * 60e3) return hit.text;
  // Google shows the address as webcal:// sometimes.
  const real = url.replace(/^webcal:\/\//i, 'https://');
  let res;
  try {
    res = await fetch(real, { headers: { 'User-Agent': 'Mozilla/5.0 HomeDashboard/0.1' }, signal: AbortSignal.timeout(15000) });
  } catch (err) {
    throw new Error(`Can't reach ${new URL(real).host} (${err.cause?.code || err.message})`);
  }
  if (res.status === 404) throw new Error('Calendar link not found. Copy the secret iCal address again.');
  if (!res.ok) throw new Error(`Calendar error ${res.status} from ${new URL(real).host}`);
  const text = await res.text();
  if (!/BEGIN:VCALENDAR/.test(text)) throw new Error("That link didn't return a calendar (use the address that ends in .ics)");
  feedCache.set(url, { at: Date.now(), text });
  return text;
}

// All events that overlap [from, to), with repeating events expanded.
function eventsBetween(text, from, to) {
  const comp = new ICAL.Component(ICAL.parse(text));
  for (const tz of comp.getAllSubcomponents('vtimezone')) {
    try { ICAL.TimezoneService.register(tz); } catch { /* already known */ }
  }
  const all = comp.getAllSubcomponents('vevent').map((v) => new ICAL.Event(v));
  // Changed single occurrences of a repeating event (they have a RECURRENCE-ID).
  const exceptions = all.filter((e) => e.isRecurrenceException());
  const byUid = new Map();
  for (const e of all) if (!e.isRecurrenceException()) byUid.set(e.uid, e);
  for (const ex of exceptions) { const master = byUid.get(ex.uid); if (master) { try { master.relateException(ex); } catch { /* ignore */ } } }

  const out = [];
  const push = (summary, location, start, end, allDay, color) => {
    if (end <= from || start >= to) return;
    out.push({ title: summary || '(No title)', location: location || '', start: start.getTime(), end: end.getTime(), allDay });
  };
  for (const e of byUid.values()) {
    const status = e.component.getFirstPropertyValue('status');
    if (status && String(status).toUpperCase() === 'CANCELLED') continue;
    const allDay = e.startDate?.isDate;
    if (!e.isRecurring()) {
      if (!e.startDate) continue;
      const start = e.startDate.toJSDate();
      const end = e.endDate ? e.endDate.toJSDate() : new Date(start.getTime() + (allDay ? 864e5 : 0));
      push(e.summary, e.location, start, end, allDay);
      continue;
    }
    const it = e.iterator();
    const durMs = (e.endDate ? e.endDate.toJSDate() - e.startDate.toJSDate() : (allDay ? 864e5 : 0));
    let next;
    let guard = 0;
    while ((next = it.next()) && guard++ < 5000) {
      const start = next.toJSDate();
      if (start >= to) break;
      if (start.getTime() + durMs < from.getTime()) continue;
      const d = e.getOccurrenceDetails(next);
      const st = d.item.component.getFirstPropertyValue('status');
      if (st && String(st).toUpperCase() === 'CANCELLED') continue;
      push(d.item.summary, d.item.location, d.startDate.toJSDate(), d.endDate.toJSDate(), allDay);
    }
  }
  return out;
}

// ---- Holidays (US) ----
function nthWeekday(year, month, weekday, n) { // n = 1..5, or -1 for the last
  if (n > 0) {
    const first = new Date(year, month, 1);
    return new Date(year, month, 1 + ((weekday - first.getDay() + 7) % 7) + (n - 1) * 7);
  }
  const last = new Date(year, month + 1, 0);
  return new Date(year, month, last.getDate() - ((last.getDay() - weekday + 7) % 7));
}
function easter(year) { // Anonymous Gregorian algorithm
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}
function holidays(year) {
  return [
    ["New Year's Day", new Date(year, 0, 1), '🎆'],
    ['Valentine\'s Day', new Date(year, 1, 14), '❤️'],
    ["St. Patrick's Day", new Date(year, 2, 17), '☘️'],
    ['Easter', easter(year), '🐣'],
    ["Mother's Day", nthWeekday(year, 4, 0, 2), '💐'],
    ['Memorial Day', nthWeekday(year, 4, 1, -1), '🇺🇸'],
    ["Father's Day", nthWeekday(year, 5, 0, 3), '👔'],
    ['Independence Day', new Date(year, 6, 4), '🎇'],
    ['Labor Day', nthWeekday(year, 8, 1, 1), '🛠️'],
    ['Halloween', new Date(year, 9, 31), '🎃'],
    ['Thanksgiving', nthWeekday(year, 10, 4, 4), '🦃'],
    ['Christmas', new Date(year, 11, 25), '🎄'],
  ].map(([name, date, emoji]) => ({ name, date: date.getTime(), emoji, holiday: true }));
}

const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };

// opts: days (how many days of events, default 3), holidays (true), countdowns ([{ name, date: "2027-03-14", emoji }]), maxCountdowns (4)
async function calendar(opts) {
  const feeds = calendars();
  const today = startOfDay(new Date());
  const days = Math.min(14, Math.max(1, Number(opts.days) || 3));
  const to = new Date(today.getTime() + days * 864e5);
  const results = await Promise.all(feeds.map(async (f, i) => {
    try {
      const text = await fetchFeed(f.url);
      return { events: eventsBetween(text, today, to).map((e) => ({ ...e, calendar: f.name || `Calendar ${i + 1}`, color: f.color || null })) };
    } catch (err) {
      return { error: `${f.name || `Calendar ${i + 1}`}: ${err.message}` };
    }
  }));
  const events = results.flatMap((r) => r.events || [])
    .filter((e) => !(e.allDay === false && e.end < Date.now() - 30 * 60e3 && e.start < Date.now())) // drop meetings that ended a while ago
    .sort((a, b) => (a.start - b.start) || (b.allDay - a.allDay));

  // Countdowns: your own dates plus holidays, soonest first, today included.
  const now = today.getTime();
  const own = (opts.countdowns || []).map((c) => {
    const [y, m, d] = String(c.date || '').split('-').map(Number);
    return y && m && d ? { name: c.name || 'Event', date: new Date(y, m - 1, d).getTime(), emoji: c.emoji || '📅' } : null;
  }).filter(Boolean);
  const year = today.getFullYear();
  const hol = opts.holidays === false ? [] : [...holidays(year), ...holidays(year + 1)];
  const countdowns = [...own, ...hol].filter((c) => c.date >= now)
    .sort((a, b) => a.date - b.date)
    .filter((c, i, arr) => !c.holiday || arr.findIndex((x) => x.name === c.name) === i)
    .slice(0, Math.max(1, Number(opts.maxCountdowns) || 4))
    .map((c) => ({ ...c, days: Math.round((c.date - now) / 864e5) }));

  return {
    connected: feeds.length > 0,
    days,
    events,
    errors: results.map((r) => r.error).filter(Boolean),
    countdowns,
  };
}

// ---- Settings ----
function status() {
  return calendars().map((f, i) => ({ index: i, name: f.name || `Calendar ${i + 1}`, color: f.color || null, host: (() => { try { return new URL(f.url.replace(/^webcal:/i, 'https:')).host; } catch { return ''; } })() }));
}

async function addFeed(name, url, color) {
  const clean = String(url || '').trim();
  if (!/^(https?|webcal):\/\//i.test(clean)) throw new Error('Paste the calendar address that starts with https:// and ends in .ics');
  const text = await fetchFeed(clean);
  const cal = new ICAL.Component(ICAL.parse(text));
  const title = String(name || '').trim() || cal.getFirstPropertyValue('x-wr-calname') || 'Calendar';
  const feeds = [...calendars(), { name: title.slice(0, 60), url: clean, color: /^#[0-9a-f]{6}$/i.test(color || '') ? color : null }];
  configRef.saveSecrets('calendar', { feeds });
  return status();
}

function removeFeed(index) {
  const feeds = calendars().filter((_, i) => i !== Number(index));
  configRef.saveSecrets('calendar', { feeds });
  feedCache.clear();
  return status();
}

function init(config) { configRef = config; }

module.exports = { init, calendar, status, addFeed, removeFeed, eventsBetween, holidays };
