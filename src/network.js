// Network health: ping, internet speed (Cloudflare's speed test servers), and devices on the home network.
// No keys or accounts. The speed test runs in the background every so often; devices are found by
// pinging the local network (like a quick "who's home" scan) and reading the PC's ARP table.

const net = require('net');
const os = require('os');
const dns = require('dns').promises;
const { execFile } = require('child_process');

const WIN = process.platform === 'win32';
const run = (cmd, args, ms = 4000) => new Promise((resolve) => {
  execFile(cmd, args, { timeout: ms, windowsHide: true }, (err, stdout) => resolve(err && !stdout ? '' : String(stdout || '')));
});

// ---- Ping: time to open a connection to well-known servers (works without admin rights) ----
function connectTime(host, port = 443, timeout = 2500) {
  return new Promise((resolve) => {
    const t0 = process.hrtime.bigint();
    const sock = net.connect({ host, port, timeout });
    const done = (ok) => { sock.destroy(); resolve(ok ? Number(process.hrtime.bigint() - t0) / 1e6 : null); };
    sock.once('connect', () => done(true));
    sock.once('timeout', () => done(false));
    sock.once('error', () => done(false));
  });
}

async function ping() {
  const samples = [];
  for (let i = 0; i < 4; i++) {
    const r = await Promise.all([connectTime('1.1.1.1'), connectTime('8.8.8.8')]);
    samples.push(...r.filter((v) => v != null));
  }
  if (!samples.length) return { online: false, ms: null, jitter: null };
  samples.sort((a, b) => a - b);
  const ms = samples[Math.floor(samples.length / 2)];
  const jitter = samples.slice(1).reduce((s, v, i) => s + Math.abs(v - samples[i]), 0) / Math.max(1, samples.length - 1);
  return { online: true, ms: Math.round(ms), jitter: Math.round(jitter) };
}

// ---- Speed test ----
const speed = { down: null, up: null, at: null, running: false, error: null, history: [] };

async function timedDownload(bytes) {
  const t0 = performance.now();
  const res = await fetch(`https://speed.cloudflare.com/__down?bytes=${bytes}`, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`speed test server error ${res.status}`);
  let got = 0;
  for await (const chunk of res.body) got += chunk.length;
  return (got * 8) / ((performance.now() - t0) / 1000) / 1e6; // Mbps
}

async function timedUpload(bytes) {
  const body = new Uint8Array(bytes);
  const t0 = performance.now();
  const res = await fetch('https://speed.cloudflare.com/__up', { method: 'POST', body, signal: AbortSignal.timeout(60000) });
  await res.arrayBuffer();
  if (!res.ok) throw new Error(`speed test server error ${res.status}`);
  return (bytes * 8) / ((performance.now() - t0) / 1000) / 1e6;
}

async function runSpeedTest() {
  if (speed.running) return;
  speed.running = true;
  try {
    await timedDownload(1e6); // warm up the connection
    // Bigger download on fast connections so the result isn't dominated by start-up time.
    let down = await timedDownload(10e6);
    if (down > 150) down = Math.max(down, await timedDownload(50e6));
    const up = await timedUpload(5e6);
    Object.assign(speed, { down: Math.round(down * 10) / 10, up: Math.round(up * 10) / 10, at: Date.now(), error: null });
    speed.history = [...speed.history, { at: speed.at, down: speed.down, up: speed.up }].slice(-24);
  } catch (err) {
    speed.error = `Speed test failed: ${err.cause?.code || err.message}`;
    speed.at = Date.now();
  } finally {
    speed.running = false;
  }
}

// ---- Devices on the local network ----
const scan = { at: 0, running: false, devices: [], subnet: '' };

function localSubnet() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      if (!/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)) continue;
      const base = a.address.split('.').slice(0, 3).join('.');
      return { base, self: a.address, mac: a.mac };
    }
  }
  return null;
}

const MAC = process.platform === 'darwin';
function pingHost(ip) {
  // The wait is in milliseconds on Windows and macOS, in seconds on Linux.
  const args = WIN ? ['-n', '1', '-w', '500', ip] : MAC ? ['-c', '1', '-W', '500', ip] : ['-c', '1', '-W', '1', ip];
  // Windows prints "TTL=" for a reply; Linux and macOS print "1 received" / "1 packets received".
  return run('ping', args, 2500).then((out) => (WIN ? /TTL=/i.test(out) : /\b1 (packets )?received/.test(out)));
}

// ARP table: ip -> mac. Windows and macOS have "arp -a"; newer Linux often only has "ip neigh" (or /proc/net/arp).
async function arpText() {
  if (WIN || MAC) return run('arp', ['-a'], 5000);
  const out = await run('ip', ['neigh'], 5000);
  if (out) return out;
  try { return require('fs').readFileSync('/proc/net/arp', 'utf8'); } catch { return ''; }
}

async function arpTable() {
  const out = await arpText();
  const map = new Map();
  for (const line of out.split(/\r?\n/)) {
    const ip = /(\d+\.\d+\.\d+\.\d+)/.exec(line)?.[1];
    // macOS leaves out leading zeros (a:b:c:1:2:3), so allow 1 or 2 digits and pad them.
    let mac = /\b([0-9a-f]{1,2}[:-]){5}[0-9a-f]{1,2}\b/i.exec(line)?.[0];
    if (!ip || !mac) continue;
    mac = mac.toLowerCase().split(/[:-]/).map((b) => b.padStart(2, '0')).join(':');
    if (/^ff:ff:ff/.test(mac) || /^01:00:5e/.test(mac) || mac === '00:00:00:00:00:00') continue;
    if (WIN && /static/i.test(line)) continue;
    if (/FAILED|INCOMPLETE/.test(line)) continue;
    map.set(ip, mac);
  }
  return map;
}

async function scanDevices(watched) {
  if (scan.running) return;
  const sub = localSubnet();
  if (!sub) { scan.at = Date.now(); scan.devices = []; return; }
  scan.running = true;
  try {
    const ips = Array.from({ length: 254 }, (_, i) => `${sub.base}.${i + 1}`);
    const alive = new Set();
    let next = 0;
    await Promise.all(Array.from({ length: 32 }, async () => {
      while (next < ips.length) {
        const ip = ips[next++];
        if (await pingHost(ip)) alive.add(ip);
      }
    }));
    // Phones and smart plugs often ignore ping but still show up in the ARP table after the sweep.
    const arp = await arpTable();
    for (const ip of arp.keys()) if (ip.startsWith(`${sub.base}.`) && !ip.endsWith('.255')) alive.add(ip);
    alive.add(sub.self);
    // A VPN or virtual adapter can answer for every address with one MAC ("proxy ARP").
    // Those aren't real devices, so drop any MAC that shows up on more than 3 addresses.
    const perMac = new Map();
    for (const ip of alive) { const m = arp.get(ip); if (m) perMac.set(m, (perMac.get(m) || 0) + 1); }
    for (const ip of [...alive]) { const m = arp.get(ip); if (m && perMac.get(m) > 3 && ip !== sub.self) alive.delete(ip); }
    const names = new Map((watched || []).map((w) => [w.ip, w.name]));
    const devices = await Promise.all([...alive].map(async (ip) => {
      let name = names.get(ip) || (ip === sub.self ? os.hostname() : '');
      if (!name) {
        name = await Promise.race([dns.reverse(ip).then((n) => n[0] || '').catch(() => ''), new Promise((r) => setTimeout(() => r(''), 1500))]);
        name = name.replace(/\.(local|lan|home|localdomain)\.?$/i, '');
      }
      return { ip, mac: arp.get(ip) || (ip === sub.self ? sub.mac : ''), name, self: ip === sub.self };
    }));
    devices.sort((a, b) => Number(a.ip.split('.')[3]) - Number(b.ip.split('.')[3]));
    Object.assign(scan, { devices, subnet: `${sub.base}.0/24`, at: Date.now() });
  } finally {
    scan.running = false;
  }
}

// opts: speedEveryMinutes (60; 0 turns the speed test off), scanEveryMinutes (5), devices ([{ name, ip }] to watch)
async function network(opts) {
  const now = Date.now();
  const every = opts.speedEveryMinutes === 0 ? 0 : Math.max(15, Number(opts.speedEveryMinutes) || 60);
  if (opts.runSpeedTest || (every && !speed.running && (!speed.at || now - speed.at > every * 60e3))) runSpeedTest();
  const scanEvery = Math.max(2, Number(opts.scanEveryMinutes) || 5);
  if (!scan.running && now - scan.at > scanEvery * 60e3) scanDevices(opts.devices);

  const p = await ping();
  const seen = new Set(scan.devices.map((d) => d.ip));
  const watched = await Promise.all((opts.devices || []).filter((d) => d.ip).map(async (d) => ({
    name: d.name || d.ip, ip: d.ip, up: seen.has(d.ip) || await pingHost(d.ip),
  })));
  return {
    ping: p,
    speed: { ...speed, history: speed.history.map((h) => h.down) },
    scan: { count: scan.devices.length, devices: scan.devices, subnet: scan.subnet, at: scan.at || null, running: scan.running },
    watched,
  };
}

module.exports = { network, runSpeedTest };
