// Chores and to-do lists. Tap an item to check it off. Lists live on this PC (todo-lists.json), and
// Home Assistant to-do lists show up too when it's connected. Add and edit items here, or from the phone remote.
// Options: list (which list to show), hideDone (hide checked items). Set under Settings › Widgets › Options.
Dashboard.register('todo', {
  title: 'Chores & To-do',
  defaultSize: [2, 2],
  defaults: {},
  mount(body, ctx) {
    const { esc } = Dashboard;
    const st = { lists: [], list: null, adding: false, busy: false };
    body.innerHTML = `<div class="td">
      <div class="td-tabs"></div>
      <ul class="td-items"></ul>
      <div class="td-add"></div>
    </div><div data-status></div>`;
    const tabs = body.querySelector('.td-tabs');
    const ul = body.querySelector('.td-items');
    const addBox = body.querySelector('.td-add');
    const status = body.querySelector('[data-status]');
    const toast = (m) => window.LayoutEditor.toast(String(m).replace(/^.*?Error: /, ''), true);

    function currentId() {
      const want = ctx.options.list;
      return st.lists.some((l) => l.id === want) ? want : st.lists[0]?.id;
    }

    async function load() {
      try {
        const r = await window.dashboard.todoLists();
        st.lists = r.lists;
        const id = currentId();
        st.list = id ? await window.dashboard.todoGet(id) : null;
        status.innerHTML = '';
      } catch (e) {
        status.innerHTML = `<div class="status error">${esc(String(e.message).replace(/^.*?Error: /, ''))}</div>`;
      }
      draw();
    }

    function draw() {
      const l = st.list;
      tabs.hidden = st.lists.length < 2;
      tabs.innerHTML = st.lists.map((x) => `<button class="td-tab${x.id === l?.id ? ' on' : ''}" data-list="${esc(x.id)}">${esc(x.name)}${x.source === 'ha' ? ' <small>HA</small>' : ''}</button>`).join('');
      if (!l) { ul.innerHTML = ''; ctx.setSubtitle(''); return; }
      const items = [...l.items.filter((i) => !i.done), ...(ctx.options.hideDone ? [] : l.items.filter((i) => i.done))];
      const left = l.items.filter((i) => !i.done).length;
      ctx.setSubtitle(l.items.length ? (left ? `${left} left` : 'All done ✓') : '');
      ul.innerHTML = items.length ? items.map((i) => `
        <li class="td-item${i.done ? ' done' : ''}" data-item="${esc(i.id)}">
          <span class="td-box"></span>
          <span class="td-text">${esc(i.text)}</span>
          ${i.repeat ? `<span class="td-rep" title="Repeats ${i.repeat}">↻ ${i.repeat === 'daily' ? 'Daily' : 'Weekly'}</span>` : ''}
        </li>`).join('')
        : `<li class="td-empty">${l.items.length ? 'All done ✓' : 'Nothing here yet. Add something below, or from the phone remote.'}</li>`;
      addBox.innerHTML = st.adding
        ? '<form class="td-form"><input class="td-input" maxlength="200" placeholder="Add an item" enterkeyhint="done"><button type="submit">Add</button></form>'
        : `<button class="td-plus">+ Add</button>${l.items.some((i) => i.done && !i.repeat) ? '<button class="td-clear">Clear checked</button>' : ''}`;
      if (st.adding) addBox.querySelector('.td-input').focus();
    }

    async function change(c) {
      try {
        st.list = await window.dashboard.todoChange({ list: st.list.id, ...c });
      } catch (e) {
        toast(e.message);
        await load();
        return;
      }
      draw();
    }

    body.addEventListener('click', async (e) => {
      if (document.body.classList.contains('editing')) return;
      const tab = e.target.closest('[data-list]');
      if (tab) {
        ctx.options.list = tab.dataset.list;
        const idx = window.App.items.find((it) => it.ctx === ctx)?.index;
        if (idx != null) {
          const w = window.App.cfg.widgets[idx];
          w.options = { ...(w.options || {}), list: tab.dataset.list };
          window.dashboard.saveConfig({ widgets: [{ index: idx, options: { list: tab.dataset.list } }] });
        }
        load();
        return;
      }
      const row = e.target.closest('.td-item');
      if (row && st.list) {
        const item = st.list.items.find((i) => i.id === row.dataset.item);
        if (!item) return;
        item.done = !item.done; // show it right away
        draw();
        change({ op: 'update', item: item.id, done: item.done });
        return;
      }
      if (e.target.closest('.td-plus')) { st.adding = true; draw(); return; }
      if (e.target.closest('.td-clear')) change({ op: 'clearDone' });
    });
    addBox.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = addBox.querySelector('.td-input');
      const text = input.value.trim();
      if (!text) { st.adding = false; draw(); return; }
      input.value = '';
      change({ op: 'add', text }).then(() => { st.adding = true; draw(); });
    });
    addBox.addEventListener('keydown', (e) => { if (e.key === 'Escape') { st.adding = false; draw(); } e.stopPropagation(); });
    addBox.addEventListener('focusout', () => setTimeout(() => {
      if (st.adding && !addBox.contains(document.activeElement) && !addBox.querySelector('.td-input')?.value) { st.adding = false; draw(); }
    }, 150));

    // Changes from the phone remote or another list widget; and a refresh for Home Assistant lists and repeating chores.
    const onChanged = () => { if (!st.adding) load(); };
    window.addEventListener('todo-changed', onChanged);
    const timer = setInterval(onChanged, 60 * 1000);
    ctx.onCleanup(() => { clearInterval(timer); window.removeEventListener('todo-changed', onChanged); });
    load();
  },
});
