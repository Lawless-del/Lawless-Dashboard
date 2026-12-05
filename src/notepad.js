// Notepad: a drawing you can scribble on from the phone remote or the screen itself, shown live in the
// Notepad widget. Saved in notepad.json next to config.json (on this PC only).
//
// A page is a list of strokes. Each stroke has a color, a size and points; points are whole numbers from
// 0 to 1000 across the page's width and down its height. The page takes the shape of the widget on the
// TV when it's blank, so what you draw on the phone lands in the same spot on the screen.
const fs = require('fs');
const path = require('path');

const COLORS = ['ink', 'yellow', 'orange', 'red', 'pink', 'purple', 'blue', 'green', 'erase'];
const SIZES = [1, 2, 3, 4];
const MAX_STROKES = 2000;
const MAX_STROKE_POINTS = 5000; // per stroke (x,y pairs)
const MAX_POINTS = 150000; // whole page
const MAX_BATCH = 600; // numbers per request (300 points)
const DEFAULT_ASPECT = 16 / 10;

let configRef = null;
let onChange = () => {};
let page = null; // { rev, aspect, strokes: [{ id, color, size, pts: [x, y, x, y, ...] }] }
let saveTimer = null;
let total = 0;

function file() { return path.join(path.dirname(configRef.path()), 'notepad.json'); }

const cleanAspect = (a) => (Number.isFinite(a) && a >= 0.25 && a <= 6 ? Math.round(a * 1000) / 1000 : null);
const isStroke = (s) => s && typeof s.id === 'string' && COLORS.includes(s.color) && SIZES.includes(s.size)
  && Array.isArray(s.pts) && s.pts.length % 2 === 0 && s.pts.every((n) => Number.isInteger(n) && n >= 0 && n <= 1000);

function load() {
  if (page) return page;
  try {
    const d = JSON.parse(fs.readFileSync(file(), 'utf8'));
    page = { rev: 1, aspect: cleanAspect(d.aspect) || DEFAULT_ASPECT, strokes: (Array.isArray(d.strokes) ? d.strokes : []).filter(isStroke) };
  } catch {
    page = { rev: 1, aspect: DEFAULT_ASPECT, strokes: [] };
  }
  total = page.strokes.reduce((n, s) => n + s.pts.length / 2, 0);
  return page;
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 1000);
}
function flush() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (!page || !configRef) return;
  try {
    const tmp = `${file()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ aspect: page.aspect, strokes: page.strokes }));
    fs.renameSync(tmp, file());
  } catch (e) { console.error('[notepad] save failed:', e.message); }
}

function get() {
  const p = load();
  return { rev: p.rev, aspect: p.aspect, strokes: p.strokes };
}

// One change:
//   { op: 'draw', id, color, size, pts: [x, y, ...] }  adds points to a stroke (starting it if it's new)
//   { op: 'undo' }    takes away the last stroke
//   { op: 'clear' }   wipes the page
//   { op: 'aspect', aspect }  the widget's shape (only used while the page is blank)
function change(c) {
  const p = load();
  const op = c?.op;
  if (op === 'draw') {
    const id = String(c.id || '');
    if (!/^[a-z0-9]{6,24}$/i.test(id)) throw new Error('Bad stroke');
    const pts = Array.isArray(c.pts) ? c.pts : [];
    if (!pts.length || pts.length % 2 || pts.length > MAX_BATCH) throw new Error('Bad stroke');
    if (!pts.every((n) => Number.isInteger(n) && n >= 0 && n <= 1000)) throw new Error('Bad stroke');
    let s = p.strokes.find((x) => x.id === id);
    if (!s) {
      if (!COLORS.includes(c.color) || !SIZES.includes(c.size)) throw new Error('Bad stroke');
      if (p.strokes.length >= MAX_STROKES) throw new Error('The notepad is full. Clear it to keep drawing.');
      s = { id, color: c.color, size: c.size, pts: [] };
      p.strokes.push(s);
    }
    if (total + pts.length / 2 > MAX_POINTS || s.pts.length / 2 + pts.length / 2 > MAX_STROKE_POINTS) {
      throw new Error('The notepad is full. Clear it to keep drawing.');
    }
    s.pts.push(...pts);
    total += pts.length / 2;
    p.rev += 1;
    onChange({ type: 'draw', rev: p.rev, id, color: s.color, size: s.size, pts });
  } else if (op === 'undo') {
    if (!p.strokes.length) return { rev: p.rev };
    const s = p.strokes.pop();
    total -= s.pts.length / 2;
    p.rev += 1;
    onChange({ type: 'page', ...get() });
  } else if (op === 'clear') {
    p.strokes = [];
    total = 0;
    p.rev += 1;
    onChange({ type: 'page', ...get() });
  } else if (op === 'aspect') {
    const a = cleanAspect(Number(c.aspect));
    if (!a) throw new Error('Bad shape');
    if (p.strokes.length || Math.abs(a - p.aspect) < 0.01) return { rev: p.rev };
    p.aspect = a;
    p.rev += 1;
    onChange({ type: 'page', ...get() });
  } else {
    throw new Error('Unknown change');
  }
  save();
  return { rev: p.rev };
}

function init(config, notify) {
  configRef = config;
  onChange = notify || (() => {});
}

module.exports = { init, get, change, flush, COLORS, SIZES };
