// Chores and to-do lists.
// Local lists live in todo-lists.json next to config.json (on this PC only). Chores can repeat daily or
// weekly: a checked chore comes back unchecked the next day (or the next Sunday).
// When Home Assistant is connected, its to-do lists (Shopping List, Local To-do, Google Tasks...) show up too,
// and changes go straight to Home Assistant.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let configRef = null;
let ha = null;
let onChange = () => {};

const MAX_TEXT = 200;
const MAX_ITEMS = 300;
const MAX_LISTS = 20;
const REPEATS = ['daily', 'weekly'];

const newId = () => crypto.randomBytes(5).toString('hex');
const cleanText = (t) => String(t ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);

// ---- Local lists ----
function file() { return path.join(path.dirname(configRef.path()), 'todo-lists.json'); }

function readLocal() {
  try {
    const d = JSON.parse(fs.readFileSync(file(), 'utf8'));
    if (Array.isArray(d.lists)) return d;
  } catch { /* first run or damaged file */ }
  const fresh = {
    lists: [
      { id: newId(), name: 'Chores', items: [] },
      { id: newId(), name: 'To-do', items: [] },
    ],
  };
  // Keep a damaged file instead of overwriting it, then start fresh (ids must stay the same between reads).
  if (fs.existsSync(file())) { try { fs.renameSync(file(), `${file()}.bad`); } catch { /* ignore */ } }
  writeLocal(fresh);
  return fresh;
}
function writeLocal(d) {
  const tmp = `${file()}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(d, null, 2)}\n`);
  fs.renameSync(tmp, file());
}

// Start of today, or of this week (Sunday), in local time.
function periodStart(repeat, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (repeat === 'weekly') d.setDate(d.getDate() - d.getDay());
  return d.getTime();
}
function isDone(item, now) {
  if (!item.done) return false;
  if (!REPEATS.includes(item.repeat)) return true;
  return (item.doneAt || 0) >= periodStart(item.repeat, now);
}

function localList(d, id) {
  const l = d.lists.find((x) => x.id === id);
  if (!l) throw new Error('That list no longer exists');
  return l;
}

// ---- Home Assistant lists ----
function haConnected() { return !!ha && ha.status().connected; }

async function haLists() {
  if (!haConnected()) return [];
  const states = await ha.api('/api/states');
  return states.filter((e) => e.entity_id.startsWith('todo.'))
    .map((e) => ({ id: `ha:${e.entity_id}`, name: e.attributes?.friendly_name || e.entity_id, source: 'ha' }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
const haEntity = (id) => {
  const e = id.slice(3);
  if (!/^todo\.[a-z0-9_]+$/.test(e)) throw new Error('Unknown list');
  return e;
};
async function haService(service, body) {
  return ha.api(`/api/services/todo/${service}`, { method: 'POST', body });
}
async function haItems(entity) {
  let r;
  try {
    r = await ha.api('/api/services/todo/get_items?return_response', { method: 'POST', body: { entity_id: entity } });
  } catch (e) {
    if (/error 400/.test(e.message)) throw new Error('Home Assistant is too old to share to-do lists (needs 2024.8 or newer)');
    throw e;
  }
  const items = r.service_response?.[entity]?.items || [];
  return items.map((i) => ({ id: i.uid, text: i.summary || '', done: i.status === 'completed', due: i.due || null }));
}

// ---- Public API ----
async function lists() {
  const d = readLocal();
  const local = d.lists.map((l) => ({ id: l.id, name: l.name, source: 'local' }));
  let remote = [];
  let haError = '';
  try { remote = await haLists(); } catch (e) { haError = e.message; }
  return { lists: [...local, ...remote], haConnected: haConnected(), haError };
}

async function get(id) {
  id = String(id || '');
  if (id.startsWith('ha:')) {
    const entity = haEntity(id);
    const all = await haLists();
    const meta = all.find((l) => l.id === id);
    if (!meta) throw new Error('That Home Assistant list no longer exists');
    return { ...meta, items: await haItems(entity) };
  }
  const d = readLocal();
  const l = id ? d.lists.find((x) => x.id === id) : d.lists[0];
  if (!l) throw new Error('That list no longer exists');
  const now = new Date();
  return {
    id: l.id, name: l.name, source: 'local',
    items: l.items.map((i) => ({ id: i.id, text: i.text, done: isDone(i, now), repeat: i.repeat || null })),
  };
}

// One change: { op: add | update | remove | clearDone | createList | renameList | deleteList, ... }
async function change(c) {
  const op = c.op;
  const listId = String(c.list || '');
  if (listId.startsWith('ha:')) {
    const entity = haEntity(listId);
    if (op === 'add') {
      const text = cleanText(c.text);
      if (!text) throw new Error('Type something to add');
      await haService('add_item', { entity_id: entity, item: text });
    } else if (op === 'update') {
      const body = { entity_id: entity, item: String(c.item) };
      if (c.text != null) { const t = cleanText(c.text); if (!t) throw new Error('Type something'); body.rename = t; }
      if (typeof c.done === 'boolean') body.status = c.done ? 'completed' : 'needs_action';
      await haService('update_item', body);
    } else if (op === 'remove') {
      await haService('remove_item', { entity_id: entity, item: String(c.item) });
    } else if (op === 'clearDone') {
      await haService('remove_completed_items', { entity_id: entity });
    } else {
      throw new Error("Home Assistant lists are managed in Home Assistant");
    }
    onChange(listId);
    return get(listId);
  }

  const d = readLocal();
  let result = listId;
  if (op === 'createList') {
    if (d.lists.length >= MAX_LISTS) throw new Error('That\'s a lot of lists. Delete one first.');
    const name = cleanText(c.name).slice(0, 40);
    if (!name) throw new Error('Name the list');
    const l = { id: newId(), name, items: [] };
    d.lists.push(l);
    result = l.id;
  } else if (op === 'renameList') {
    const name = cleanText(c.name).slice(0, 40);
    if (!name) throw new Error('Name the list');
    localList(d, listId).name = name;
  } else if (op === 'deleteList') {
    if (d.lists.length <= 1) throw new Error('Keep at least one list');
    localList(d, listId);
    d.lists = d.lists.filter((x) => x.id !== listId);
    result = d.lists[0].id;
  } else {
    const l = localList(d, listId);
    const item = () => {
      const i = l.items.find((x) => x.id === c.item);
      if (!i) throw new Error('That item is gone');
      return i;
    };
    if (op === 'add') {
      const text = cleanText(c.text);
      if (!text) throw new Error('Type something to add');
      if (l.items.length >= MAX_ITEMS) throw new Error('This list is full');
      l.items.push({ id: newId(), text, done: false, ...(REPEATS.includes(c.repeat) ? { repeat: c.repeat } : {}) });
    } else if (op === 'update') {
      const i = item();
      if (c.text != null) { const t = cleanText(c.text); if (!t) throw new Error('Type something'); i.text = t; }
      if (typeof c.done === 'boolean') {
        i.done = c.done;
        if (c.done) i.doneAt = Date.now(); else delete i.doneAt;
      }
      if (c.repeat !== undefined) {
        if (REPEATS.includes(c.repeat)) i.repeat = c.repeat; else delete i.repeat;
      }
    } else if (op === 'remove') {
      item();
      l.items = l.items.filter((x) => x.id !== c.item);
    } else if (op === 'clearDone') {
      // Repeating chores stay; they come back by themselves.
      const now = new Date();
      l.items = l.items.filter((x) => REPEATS.includes(x.repeat) || !isDone(x, now));
    } else if (op === 'move') {
      const from = l.items.findIndex((x) => x.id === c.item);
      const to = Math.max(0, Math.min(l.items.length - 1, Number(c.to)));
      if (from < 0 || !Number.isInteger(to)) throw new Error('That item is gone');
      l.items.splice(to, 0, l.items.splice(from, 1)[0]);
    } else {
      throw new Error('Unknown change');
    }
  }
  writeLocal(d);
  onChange(result);
  return get(result);
}

function init(config, homeassistant, notify) {
  configRef = config;
  ha = homeassistant;
  onChange = notify || (() => {});
}

module.exports = { init, lists, get, change, _test: { periodStart, isDone } };
