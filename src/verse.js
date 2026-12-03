// Verse of the day. The day's verse comes from OurManna (NIV), with labs.bible.org (NET) as a backup.
// For KJV, WEB or ASV, the same reference is looked up on bible-api.com. No keys needed.

const UA = { 'User-Agent': 'Mozilla/5.0 HomeDashboard/0.1', Accept: 'application/json' };
let cache = { key: '', value: null };

async function getJson(url) {
  let res;
  try {
    res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(12000) });
  } catch (err) {
    throw new Error(`Can't reach ${new URL(url).host} (${err.cause?.code || err.message})`);
  }
  if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
  return res.json();
}

const tidy = (t) => String(t || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

async function daily() {
  try {
    const j = await getJson('https://beta.ourmanna.com/api/v1/get?format=json&order=daily');
    const d = j.verse?.details;
    if (d?.text && d?.reference) return { text: tidy(d.text), reference: d.reference.trim(), version: d.version || 'NIV' };
  } catch { /* try the backup */ }
  const list = await getJson('https://labs.bible.org/api/?passage=votd&type=json');
  if (!Array.isArray(list) || !list.length) throw new Error("Couldn't get today's verse");
  const first = list[0], last = list[list.length - 1];
  const ref = `${first.bookname} ${first.chapter}:${first.verse}${list.length > 1 ? `-${last.verse}` : ''}`;
  return { text: tidy(list.map((v) => v.text).join(' ')), reference: ref, version: 'NET' };
}

const TRANSLATIONS = { kjv: 'KJV', web: 'WEB', asv: 'ASV', bbe: 'BBE' };

// opts.version: "default" (NIV) or kjv / web / asv / bbe
async function verse(opts) {
  const want = String(opts.version || 'default').toLowerCase();
  const key = `${new Date().toDateString()}|${want}`;
  if (cache.key === key) return cache.value;
  const v = await daily();
  if (TRANSLATIONS[want]) {
    try {
      const j = await getJson(`https://bible-api.com/${encodeURIComponent(v.reference)}?translation=${want}`);
      if (j.text) { v.text = tidy(j.text); v.version = TRANSLATIONS[want]; }
    } catch { /* keep the default translation */ }
  }
  cache = { key, value: v };
  return v;
}

module.exports = { verse };
