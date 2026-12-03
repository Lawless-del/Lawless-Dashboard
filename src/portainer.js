// Server stats from Portainer: CPU, memory and containers on one Docker environment,
// plus Home Assistant's uptime (from its container, or Home Assistant itself).
// The Portainer address and access token are entered in Settings › Portainer and kept in
// config.json under secrets.portainer (on this PC only). The token is never sent to the page.

let configRef = null;
let haRef = null;

const cleanUrl = (u) => String(u || '').trim().replace(/\/+$/, '');

async function api(base, token, path, timeout = 15000) {
  let res;
  try {
    res = await fetch(`${base}${path}`, { headers: { 'X-API-Key': token }, signal: AbortSignal.timeout(timeout) });
  } catch (err) {
    const why = err.name === 'TimeoutError' ? 'timed out' : (err.cause?.code || err.cause?.message || err.message);
    throw new Error(`Can't reach Portainer at ${base} (${why})`);
  }
  if (res.status === 401 || res.status === 403) throw new Error('Portainer rejected the access token. Make a new one and save it in Settings.');
  if (!res.ok) throw new Error(`Portainer error ${res.status}`);
  return res.json();
}

function creds() {
  const s = configRef.load().secrets?.portainer || {};
  return s.url && s.token ? { url: s.url, token: s.token, environment: s.environment || 'local' } : null;
}

async function findEndpoint(c) {
  const list = await api(c.url, c.token, '/api/endpoints');
  const want = String(c.environment || '').toLowerCase();
  return list.find((e) => String(e.Name).toLowerCase() === want || String(e.Id) === want) || (list.length === 1 ? list[0] : null);
}

// Settings: check the address, token and environment, then save them.
async function save(url, token, environment) {
  const base = cleanUrl(url);
  if (!/^https?:\/\/[^\s/]+/i.test(base)) throw new Error('Enter the address like https://portainer.example.com');
  const tok = String(token || '').trim() || creds()?.token;
  if (!tok) throw new Error('Paste a Portainer access token');
  const env = String(environment || '').trim() || 'local';
  const ep = await findEndpoint({ url: base, token: tok, environment: env });
  if (!ep) {
    const names = (await api(base, tok, '/api/endpoints')).map((e) => e.Name).join(', ');
    throw new Error(`No environment named "${env}". Found: ${names || 'none'}`);
  }
  configRef.saveSecrets('portainer', { url: base, token: tok, environment: ep.Name });
  return status();
}

function clear() {
  configRef.saveSecrets('portainer', { url: null, token: null, environment: null });
  return status();
}

function status() {
  const s = configRef.load().secrets?.portainer || {};
  return { connected: !!(s.url && s.token), url: s.url || '', environment: s.environment || '' };
}

// CPU % (of the whole host) and memory in use for one container, from a Docker stats sample.
function usage(s) {
  const cpuDelta = (s.cpu_stats?.cpu_usage?.total_usage || 0) - (s.precpu_stats?.cpu_usage?.total_usage || 0);
  const sysDelta = (s.cpu_stats?.system_cpu_usage || 0) - (s.precpu_stats?.system_cpu_usage || 0);
  const cpu = sysDelta > 0 && cpuDelta > 0 ? (cpuDelta / sysDelta) * 100 : 0; // already relative to all cores
  const m = s.memory_stats || {};
  const mem = Math.max(0, (m.usage || 0) - (m.stats?.inactive_file ?? m.stats?.total_inactive_file ?? m.stats?.cache ?? 0));
  return { cpu, mem };
}

async function limited(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]).catch(() => null); }
  }));
  return out;
}

let cache = { at: 0, data: null };

async function server() {
  const c = creds();
  if (!c) return { notConfigured: true };
  if (cache.data && Date.now() - cache.at < 25e3) return cache.data;
  const ep = await findEndpoint(c);
  if (!ep) throw new Error(`Portainer has no environment named "${c.environment}"`);
  const base = `/api/endpoints/${ep.Id}/docker`;
  const [info, containers] = await Promise.all([
    api(c.url, c.token, `${base}/info`),
    api(c.url, c.token, `${base}/containers/json?all=1`),
  ]);
  const running = containers.filter((x) => x.State === 'running');
  // Docker waits about a second per stats sample, so ask for several at once.
  const stats = await limited(running.slice(0, 40), 10, (x) => api(c.url, c.token, `${base}/containers/${x.Id}/stats?stream=false`, 20000));
  const use = new Map(running.slice(0, 40).map((x, i) => [x.Id, stats[i] ? usage(stats[i]) : null]));

  let cpu = [...use.values()].reduce((s, u) => s + (u?.cpu || 0), 0);
  let memUsed = [...use.values()].reduce((s, u) => s + (u?.mem || 0), 0);
  let source = 'containers';

  // Home Assistant's System Monitor sensors (if set up) give the whole machine's numbers.
  const haHost = await haRef?.hostStats?.().catch(() => null);
  if (haHost?.cpu != null) { cpu = haHost.cpu; source = 'host'; }
  if (haHost?.memPercent != null && info.MemTotal) { memUsed = (haHost.memPercent / 100) * info.MemTotal; source = 'host'; }

  // Home Assistant uptime: when its container started, else what Home Assistant reports.
  const haBox = containers.find((x) => /home-?assistant/i.test(`${x.Names?.join(' ')} ${x.Image}`));
  let ha = null;
  if (haBox) {
    const detail = await api(c.url, c.token, `${base}/containers/${haBox.Id}/json`).catch(() => null);
    ha = { state: haBox.State, since: detail?.State?.StartedAt ? Date.parse(detail.State.StartedAt) : null, status: haBox.Status };
  }
  const haInfo = await haRef?.info?.().catch(() => null);
  if (haInfo) ha = { ...(ha || { state: 'running' }), version: haInfo.version, since: ha?.since || haInfo.since || null };

  const name = (x) => (x.Names?.[0] || x.Id.slice(0, 12)).replace(/^\//, '');
  const list = containers.map((x) => {
    const u = use.get(x.Id);
    const health = /\((healthy|unhealthy|health: starting)\)/.exec(x.Status || '')?.[1] || null;
    return { name: name(x), state: x.State, health, status: x.Status, cpu: u ? Math.round(u.cpu * 10) / 10 : null, mem: u?.mem ?? null };
  }).sort((a, b) => (b.state === 'running') - (a.state === 'running') || (b.cpu || 0) - (a.cpu || 0) || a.name.localeCompare(b.name));

  const data = {
    host: info.Name || ep.Name,
    environment: ep.Name,
    os: info.OperatingSystem || '',
    cores: info.NCPU || null,
    cpu: Math.min(100, Math.round(cpu * 10) / 10),
    memUsed,
    memTotal: info.MemTotal || null,
    source,
    counts: {
      running: running.length,
      stopped: containers.filter((x) => x.State === 'exited' || x.State === 'dead' || x.State === 'created').length,
      unhealthy: list.filter((x) => x.health === 'unhealthy').length,
      total: containers.length,
    },
    containers: list,
    ha,
  };
  cache = { at: Date.now(), data };
  return data;
}

function init(config, homeassistant) { configRef = config; haRef = homeassistant; }

module.exports = { init, save, clear, status, server };
