(() => {
  const $ = id => document.getElementById(id);
  const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const STATUS = { new: 'New', confirmed: 'Confirmed', seated: 'Seated', noshow: 'No-show', cancelled: 'Cancelled' };
  let menu = [], settings = {}, bookings = [], today = '', view = 'today', known = null, dirty = false, timer, clearMsg;

  async function api(path, data) {
    let r;
    try { r = await fetch('/api/' + path, data ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}); }
    catch { throw new Error('No connection. Check the internet and try again.'); }
    const out = await r.json().catch(() => ({}));
    if (r.status === 401 && path !== 'login') { show(false); throw new Error(''); }
    if (!r.ok) throw new Error(out.error || 'That did not work. Try again.');
    return out;
  }
  function say(text, ok) { clearTimeout(clearMsg); $('msg').textContent = text; $('msg').classList.toggle('ok', Boolean(ok)); if (text) { $('msg').scrollIntoView({ block: 'center' }); } if (ok) clearMsg = setTimeout(() => say(''), 4000); }
  const clock = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}`; };
  const day = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

  function show(inside) { $('login').hidden = inside; $('desk').hidden = !inside; clearInterval(timer); if (!inside) $('pw').focus(); }
  async function enter() {
    await load();
    const s = await api('site'); menu = s.menu; settings = s.settings;
    drawMenu(); drawSettings(); show(true); tab('bookings');
    timer = setInterval(() => load().catch(e => e.message && say(e.message)), 30000);
  }
  function tab(name) {
    for (const t of ['bookings', 'menu', 'settings']) $('tab-' + t).hidden = t !== name;
    document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === name));
  }

  /* bookings */
  async function load() {
    const out = await api('bookings'); bookings = out.bookings; today = out.today;
    const fresh = bookings.filter(b => b.status === 'new').map(b => b.code);
    if (known && fresh.some(c => !known.has(c))) ding();
    known = new Set(fresh);
    document.title = (fresh.length ? `(${fresh.length} new) ` : '') + 'Staff | IXG Kitchen & Bar';
    if (!$('b-list').contains(document.activeElement)) drawBookings();
  }
  function ding() {
    try { const a = new AudioContext(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(.25, a.currentTime); g.gain.exponentialRampToValueAtTime(.001, a.currentTime + .9); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + .9); } catch {}
  }
  function drawBookings() {
    document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === view));
    $('b-title').textContent = { today: 'Today', next: 'Upcoming', past: 'Past' }[view];
    let rows = bookings.filter(b => view === 'today' ? b.date === today : view === 'next' ? b.date > today : b.date < today);
    if (view === 'past') rows.reverse();
    const live = rows.filter(b => !['cancelled', 'noshow'].includes(b.status));
    $('b-sum').textContent = rows.length ? `${live.length} ${live.length === 1 ? 'table' : 'tables'}, ${live.reduce((n, b) => n + b.guests, 0)} guests` : view === 'today' ? 'No tables requested for today yet. New ones appear here on their own.' : 'Nothing here yet.';
    $('b-list').replaceChildren(...rows.map(b => {
      const li = el('li', 'is-' + b.status), when = el('div', 'when', clock(b.time)), who = el('div', 'who'), acts = el('div', 'acts');
      when.append(el('br'), el('small', '', view === 'today' ? b.code : `${day(b.date)}, ${b.code}`));
      const p = el('p'); p.append(el('b', '', `${b.name}, ${b.guests} ${b.guests === 1 ? 'guest' : 'guests'}`)); who.append(p, el('p', '', b.area));
      if (b.dishes.length) who.append(el('p', '', 'Wants: ' + b.dishes.join(', ')));
      if (b.note) who.append(el('p', '', 'Note: ' + b.note));
      const call = el('a', 'btn btn-line', `Call ${b.phone.slice(0, 5)} ${b.phone.slice(5)}`); call.href = 'tel:+91' + b.phone;
      const sel = el('select'); sel.setAttribute('aria-label', 'Status for ' + b.name);
      for (const k in STATUS) { const o = el('option', '', STATUS[k]); o.value = k; o.selected = k === b.status; sel.append(o); }
      const set = async s => { try { await api('status', { code: b.code, status: s }); b.status = s; known = new Set(bookings.filter(x => x.status === 'new').map(x => x.code)); drawBookings(); } catch (e) { say(e.message); drawBookings(); } };
      sel.onchange = () => set(sel.value);
      acts.append(call);
      if (b.status === 'new') { const ok = el('button', 'btn btn-green', 'Confirm'); ok.type = 'button'; ok.onclick = () => set('confirmed'); acts.append(ok); }
      acts.append(sel); li.append(when, who, acts); return li;
    }));
  }
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { view = b.dataset.view; drawBookings(); });

  /* menu */
  const src = s => /^photo-/.test(s) ? `https://images.unsplash.com/${s}?auto=format&fit=crop&w=120&h=120&q=60` : /^https:/.test(s) ? s : s ? '/' + s : '/icon.svg';
  function field(label, d, key, cls) { const l = el('label', cls, label), i = el('input'); i.value = d[key] || ''; i.oninput = () => { d[key] = i.value.trim(); dirty = true; }; l.append(i); return [l, i]; }
  function drawMenu() {
    $('dishes').replaceChildren(...menu.map(d => {
      const row = el('div', 'dish'), pic = el('img', 'thumb'); pic.alt = ''; pic.loading = 'lazy'; pic.src = src(d.img);
      const [name] = field('Dish', d, 'name'), [cat, catI] = field('Section', d, 'cat'), [price, priceI] = field('Price ₹', d, 'price'), [desc] = field('Description', d, 'desc', 'wide'), [img, imgI] = field('Photo link or file name', d, 'img', 'pic');
      catI.setAttribute('list', 'sections'); priceI.inputMode = 'numeric'; imgI.addEventListener('change', () => pic.src = src(d.img));
      const type = el('label', 'sel', 'Type'), s = el('select');
      for (const [v, t] of [['veg', 'Veg'], ['nonveg', 'Non-veg'], ['egg', 'Egg'], ['bar', 'Bar, 21+']]) { const o = el('option', '', t); o.value = v; o.selected = v === d.diet; s.append(o); }
      s.onchange = () => { d.diet = s.value; dirty = true; }; type.append(s);
      const end = el('div', 'dish-end'), on = el('label', 'check'), c = el('input'); c.type = 'checkbox'; c.checked = d.on; c.onchange = () => { d.on = c.checked; dirty = true; }; on.append(c, 'On');
      const del = el('button', 'plain', 'Delete'); del.type = 'button'; del.onclick = () => { if (confirm(`Delete ${d.name || 'this dish'}? It goes when you save the menu.`)) { menu = menu.filter(x => x !== d); dirty = true; drawMenu(); } };
      end.append(on, del); row.append(pic, name, cat, type, price, end, desc, img); return row;
    }));
    const dl = $('sections') || el('datalist'); dl.id = 'sections';
    dl.replaceChildren(...[...new Set(menu.map(d => d.cat))].map(x => { const o = el('option'); o.value = x; return o; })); document.body.append(dl);
  }
  $('add').onclick = () => { menu.unshift({ id: '', name: '', cat: menu[0] ? menu[0].cat : 'Starters', diet: 'veg', desc: '', img: '', price: '', on: true }); dirty = true; drawMenu(); $('dishes').querySelector('input').focus(); };
  async function busy(btn, job) { btn.disabled = true; say(''); try { await job(); } catch (e) { say(e.message); } btn.disabled = false; }
  $('save-menu').onclick = e => busy(e.target, async () => { menu = (await api('menu', { menu })).menu; dirty = false; drawMenu(); say('Menu saved. The website shows it now.', true); });

  /* settings */
  function drawSettings() {
    $('f-phone').value = settings.phone; $('f-wa').value = settings.whatsapp; $('f-notice').value = settings.notice; $('f-on').checked = settings.bookingsOn; $('f-sample').checked = settings.samplePhotos;
    $('f-hours').replaceChildren(...[1, 2, 3, 4, 5, 6, 0].map(d => {
      const row = el('div', 'hr'); row.dataset.day = d; row.append(el('b', '', DAYS[d]));
      for (let i = 0; i < 4; i++) { const t = el('input'); t.type = 'time'; t.setAttribute('aria-label', `${DAYS[d]} ${i % 2 ? 'closes' : 'opens'}${i > 1 ? ', second session' : ''}`); t.value = ((settings.hours[d] || [])[i >> 1] || [])[i % 2] || ''; row.append(t); }
      return row;
    }));
  }
  $('tab-settings').addEventListener('input', () => { dirty = true; });
  $('save-settings').onclick = e => busy(e.target, async () => {
    const hours = {};
    document.querySelectorAll('.hr').forEach(r => { const v = [...r.querySelectorAll('input')].map(i => i.value); hours[r.dataset.day] = [[v[0], v[1]], [v[2], v[3]]].filter(p => p[0] || p[1]); });
    settings = (await api('settings', { settings: { phone: $('f-phone').value, whatsapp: $('f-wa').value, notice: $('f-notice').value, bookingsOn: $('f-on').checked, samplePhotos: $('f-sample').checked, hours } })).settings;
    dirty = false; drawSettings(); say('Settings saved. The website uses them now.', true);
  });

  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => tab(b.dataset.tab));
  addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
  $('logout').onclick = async () => { await api('logout', {}).catch(() => {}); known = null; show(false); };
  $('login-form').onsubmit = async e => {
    e.preventDefault(); $('login-msg').textContent = '';
    try { await api('login', { password: $('pw').value }); $('pw').value = ''; await enter(); } catch (x) { $('login-msg').textContent = x.message; }
  };
  enter().catch(e => { show(false); if (e.message) $('login-msg').textContent = e.message; });
})();
