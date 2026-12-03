// Options for individual widgets, shown in Settings › Widgets under the widget's gear button:
// sports teams, crypto coins, gas price state, photo folder and radar zoom.
// Each editor draws into `box` and saves with save({ option: value }).
window.WidgetOptions = (() => {
  const D = window.Dashboard;
  const esc = (v) => D.esc(v);
  const clean = (e) => String(e?.message || e).replace(/^.*?Error: /, '');

  async function save(index, patch) {
    const { cfg, items, remountWidget } = window.App;
    const w = cfg.widgets[index];
    w.options = w.options || {};
    for (const [k, v] of Object.entries(patch)) { if (v == null) delete w.options[k]; else w.options[k] = v; }
    await window.dashboard.saveConfig({ widgets: [{ index, options: patch }] });
    if (items.some((it) => it.index === index)) remountWidget(index);
  }

  const LEAGUES = [['nfl', 'NFL'], ['nba', 'NBA'], ['mlb', 'MLB'], ['nhl', 'NHL'], ['wnba', 'WNBA'], ['mls', 'MLS'],
    ['epl', 'Premier League'], ['ncaaf', 'College Football'], ['ncaam', "Men's College Basketball"], ['ncaaw', "Women's College Basketball"]];

  const STATES = ['AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME',
    'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC',
    'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY'];

  const editors = {
    sports(box, w, index) {
      const teams = w.options?.teams || [];
      box.innerHTML = `
        <div class="wo-chips">${teams.length ? teams.map((t, i) => `<span class="wo-chip">${t.logo ? `<img src="${esc(t.logo)}" alt="">` : ''}${esc(t.name)}
          <small>${esc((LEAGUES.find((l) => l[0] === t.league) || [, t.league])[1])}</small><button data-rm="${i}" title="Remove">✕</button></span>`).join('')
          : '<span class="st-note">No teams yet. Pick a league and a team below.</span>'}</div>
        <div class="wo-add">
          <select class="wo-league"><option value="">League…</option>${LEAGUES.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('')}</select>
          <select class="wo-team" disabled><option>Team…</option></select>
          <button class="wo-go" disabled>Add</button>
        </div>`;
      const league = box.querySelector('.wo-league'), team = box.querySelector('.wo-team'), go = box.querySelector('.wo-go');
      let list = [];
      league.onchange = async () => {
        team.disabled = go.disabled = true;
        if (!league.value) return;
        team.innerHTML = '<option>Loading teams…</option>';
        try {
          list = await window.dashboard.sportsTeams(league.value);
          team.innerHTML = list.map((t, i) => `<option value="${i}">${esc(t.name)}</option>`).join('');
          team.disabled = go.disabled = false;
        } catch (e) { team.innerHTML = `<option>${esc(clean(e))}</option>`; }
      };
      go.onclick = async () => {
        const t = list[Number(team.value)];
        if (!t || teams.some((x) => x.league === league.value && x.id === t.id)) return;
        await save(index, { teams: [...teams, { league: league.value, id: t.id, name: t.name, abbr: t.abbr, logo: t.logo }] });
        editors.sports(box, window.App.cfg.widgets[index], index);
      };
      box.querySelectorAll('[data-rm]').forEach((b) => b.onclick = async () => {
        await save(index, { teams: teams.filter((_, i) => i !== Number(b.dataset.rm)) });
        editors.sports(box, window.App.cfg.widgets[index], index);
      });
    },

    crypto(box, w, index) {
      const coins = (w.options?.coins || ['bitcoin', 'ethereum', 'solana']).map((c) => (typeof c === 'string' ? { id: c, name: c } : c));
      const cur = (w.options?.currency || 'usd').toLowerCase();
      const info = w.options?.coinInfo || [];
      coins.forEach((c) => Object.assign(c, info.find((x) => x.id === c.id) || {}));
      box.innerHTML = `
        <div class="wo-chips">${coins.map((c, i) => `<span class="wo-chip">${c.thumb ? `<img src="${esc(c.thumb)}" alt="">` : ''}${esc(c.symbol || c.name)}<button data-rm="${i}" title="Remove">✕</button></span>`).join('')}</div>
        <div class="wo-add"><input class="wo-q" placeholder="Add a coin, e.g. Dogecoin" spellcheck="false"><button class="wo-go">Search</button></div>
        <div class="wo-results"></div>
        <div class="st-row"><span class="st-name">Currency</span>
          <select class="wo-cur">${['usd', 'eur', 'gbp', 'cad', 'aud', 'jpy'].map((c) => `<option value="${c}" ${c === cur ? 'selected' : ''}>${c.toUpperCase()}</option>`).join('')}</select></div>`;
      // Coins are saved as CoinGecko ids; the chip details are kept alongside for Settings.
      const store = (list) => save(index, { coins: list.map((c) => c.id), coinInfo: list.map(({ id, name, symbol, thumb }) => ({ id, name, symbol, thumb })) });
      const q = box.querySelector('.wo-q'), out = box.querySelector('.wo-results');
      const search = async () => {
        if (!q.value.trim()) return;
        out.innerHTML = '<div class="st-note">Searching…</div>';
        try {
          const r = await window.dashboard.searchCoins(q.value);
          out.innerHTML = r.length ? r.map((c, i) => `<button class="st-loc-hit wo-hit" data-ci="${i}"><b>${c.thumb ? `<img src="${esc(c.thumb)}" alt=""> ` : ''}${esc(c.name)}</b><span>${esc(c.symbol)}${c.rank ? ` · #${c.rank}` : ''}</span></button>`).join('')
            : '<div class="st-note">No coins found.</div>';
          out.querySelectorAll('[data-ci]').forEach((b) => b.onclick = async () => {
            const c = r[Number(b.dataset.ci)];
            if (!coins.some((x) => x.id === c.id)) await store([...coins, c]);
            editors.crypto(box, window.App.cfg.widgets[index], index);
          });
        } catch (e) { out.innerHTML = `<div class="st-note bad">${esc(clean(e))}</div>`; }
      };
      box.querySelector('.wo-go').onclick = search;
      q.onkeydown = (e) => { if (e.key === 'Enter') search(); };
      box.querySelector('.wo-cur').onchange = (e) => save(index, { currency: e.target.value });
      box.querySelectorAll('[data-rm]').forEach((b) => b.onclick = async () => {
        await store(coins.filter((_, i) => i !== Number(b.dataset.rm)));
        editors.crypto(box, window.App.cfg.widgets[index], index);
      });
    },

    gas(box, w, index) {
      const loc = window.App.cfg.location?.name || 'not set';
      const cur = w.options?.state || '';
      box.innerHTML = `<div class="st-row"><span class="st-name">State</span>
        <select class="wo-state"><option value="">From location (${esc(loc)})</option>${STATES.map((s) => `<option ${s === cur ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
        <div class="st-note">State averages from AAA, updated daily.</div>`;
      box.querySelector('.wo-state').onchange = (e) => save(index, { state: e.target.value || null });
    },

    photos(box, w, index) {
      const o = w.options || {};
      const secs = Number(o.seconds) || 12;
      box.innerHTML = `
        <div class="wo-folder"><span class="wo-path">${o.folder ? esc(o.folder) : '<span class="muted">No folder chosen</span>'}</span><button class="wo-pick">Choose folder…</button></div>
        <div class="st-row"><span class="st-name">Each photo</span><span class="wo-secs muted">${secs} s</span></div>
        <input type="range" class="st-range wo-range" min="5" max="60" step="1" value="${secs}">
        <label class="st-row"><span class="st-name">Shuffle</span><input type="checkbox" class="st-switch wo-shuffle" ${o.shuffle === false ? '' : 'checked'}></label>
        <div class="st-note">Pictures in subfolders are included too.</div>`;
      box.querySelector('.wo-pick').onclick = async () => {
        const folder = await window.dashboard.pickFolder();
        if (!folder) return;
        await save(index, { folder });
        editors.photos(box, window.App.cfg.widgets[index], index);
      };
      const range = box.querySelector('.wo-range');
      range.oninput = () => { box.querySelector('.wo-secs').textContent = `${range.value} s`; };
      range.onchange = () => save(index, { seconds: Number(range.value) });
      box.querySelector('.wo-shuffle').onchange = (e) => save(index, { shuffle: e.target.checked ? null : false });
    },

    async homeassistant(box, w, index) {
      const picked = w.options?.entities || [];
      box.innerHTML = '<div class="st-note">Loading your entities…</div>';
      let all;
      try { all = await window.dashboard.haEntities(); } catch (e) { box.innerHTML = `<div class="st-note bad">${esc(clean(e))}</div>`; return; }
      const name = (id) => all.find((x) => x.id === id)?.name || id;
      box.innerHTML = `
        <div class="wo-chips">${picked.length ? picked.map((id, i) => `<span class="wo-chip">${esc(name(id))}<button data-rm="${i}" title="Remove">✕</button></span>`).join('')
          : '<span class="st-note">Showing lights, thermostats, locks and doors automatically. Pick entities to choose exactly what shows.</span>'}</div>
        <div class="wo-add"><input class="wo-q" placeholder="Filter, e.g. kitchen, thermostat, door" spellcheck="false"></div>
        <div class="wo-results wo-ents"></div>`;
      const q = box.querySelector('.wo-q'), out = box.querySelector('.wo-ents');
      const list = () => {
        const f = q.value.trim().toLowerCase();
        const hits = all.filter((x) => !picked.includes(x.id) && (!f || x.name.toLowerCase().includes(f) || x.id.includes(f))).slice(0, 30);
        out.innerHTML = hits.map((x) => `<button class="st-loc-hit wo-hit" data-eid="${esc(x.id)}"><b>${esc(x.name)}</b><span>${esc(x.domain.replace(/_/g, ' '))} · ${esc(x.state)}</span></button>`).join('')
          || '<div class="st-note">Nothing matches.</div>';
      };
      q.oninput = list;
      list();
      out.onclick = async (e) => {
        const b = e.target.closest('[data-eid]');
        if (!b) return;
        await save(index, { entities: [...picked, b.dataset.eid] });
        editors.homeassistant(box, window.App.cfg.widgets[index], index);
      };
      box.querySelectorAll('[data-rm]').forEach((b) => b.onclick = async () => {
        const next = picked.filter((_, i) => i !== Number(b.dataset.rm));
        await save(index, { entities: next.length ? next : null });
        editors.homeassistant(box, window.App.cfg.widgets[index], index);
      });
    },

    radar(box, w, index) {
      const z = Number(w.options?.zoom) || 7;
      box.innerHTML = `<div class="st-row"><span class="st-name">Map area</span>
        <span class="st-seg">${[[5, 'Region'], [6, 'Wide'], [7, 'Local']].map(([n, l]) => `<button data-z="${n}" class="${n === z ? 'on' : ''}">${l}</button>`).join('')}</span></div>
        <div class="st-note">Centered on your location in Settings.</div>`;
      box.querySelectorAll('[data-z]').forEach((b) => b.onclick = async () => {
        await save(index, { zoom: Number(b.dataset.z) === 7 ? null : Number(b.dataset.z) });
        editors.radar(box, window.App.cfg.widgets[index], index);
      });
    },
  };

  return {
    has: (type) => !!editors[type],
    render(box, index) {
      const w = window.App.cfg.widgets[index];
      if (w && editors[w.type]) editors[w.type](box, w, index);
    },
  };
})();
