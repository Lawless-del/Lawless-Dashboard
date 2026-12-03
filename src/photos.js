// Photo frame: lists the pictures in a folder and serves them to the page through a
// private "ldphoto:" address, so the page can show them without full access to the disk.

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const IMAGE = /\.(jpe?g|png|webp|gif|avif|bmp)$/i;
const MAX_FILES = 5000;
const allowed = new Set(); // folders the photo widgets point at

// Every picture in the folder and its subfolders (3 levels deep), skipping hidden files.
function listPhotos(folder) {
  if (!folder) return { notConfigured: true, photos: [] };
  const root = path.resolve(folder);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error(`Folder not found: ${folder}`);
  allowed.add(root.toLowerCase());
  const photos = [];
  const walk = (dir, depth) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (photos.length >= MAX_FILES || e.name.startsWith('.')) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory() && depth < 3) walk(full, depth + 1);
      else if (e.isFile() && IMAGE.test(e.name)) photos.push(full);
    }
  };
  walk(root, 0);
  return {
    folder: root,
    folderName: path.basename(root),
    photos: photos.map((p) => ({
      url: `ldphoto://img/${encodeURIComponent(p)}`,
      name: path.basename(p).replace(IMAGE, ''),
      album: path.relative(root, path.dirname(p)) || '',
    })),
  };
}

// Answers ldphoto://img/<path>, only for pictures inside a folder a photo widget uses.
function handler(net) {
  return (request) => {
    try {
      const file = path.resolve(decodeURIComponent(new URL(request.url).pathname.replace(/^\//, '')));
      const inside = [...allowed].some((root) => file.toLowerCase().startsWith(root.endsWith(path.sep) ? root : root + path.sep));
      if (!inside || !IMAGE.test(file)) return new Response('Not allowed', { status: 403 });
      return net.fetch(pathToFileURL(file).href);
    } catch {
      return new Response('Bad request', { status: 400 });
    }
  };
}

module.exports = { listPhotos, handler };
