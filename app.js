(async () => {
  const $ = id => document.getElementById(id);
  const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };
  const store = { get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch {} } };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- data ---------- */
  let site;
  try { const r = await fetch('/api/site'); if (!r.ok) throw 0; site = await r.json(); }
  catch { site = { ...(await (await fetch('/defaults.json')).json()), bookingReady: false }; }
  const { settings, menu } = site;
  const img = (src, w, h) => /^photo-/.test(src) ? `https://images.unsplash.com/${src}?auto=format&fit=crop&w=${w}&h=${h}&q=72` : /^https:/.test(src) ? src : '/' + src;
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const clock = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}`; };
  const ist = () => new Date(Date.now() + 330 * 6e4);
  const pretty = p => p.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2');

  document.querySelectorAll('[data-call]').forEach(a => a.href = 'tel:' + settings.phone);
  const wa = msg => 'https://wa.me/' + settings.whatsapp.replace(/\D/g, '') + '?text=' + encodeURIComponent(msg);
  if (settings.whatsapp) document.querySelectorAll('[data-wa]').forEach(a => { a.hidden = false; a.href = wa('Hi IXG, I have a question.'); });
  if (settings.notice) { $('notice').textContent = settings.notice; $('notice').hidden = false; }
  if (!settings.samplePhotos) document.querySelectorAll('.menu .sample-note').forEach(n => n.remove());
  if (menu.some(d => d.price)) $('price-note').firstChild.textContent = 'Taxes are extra where they apply. ';

  /* ---------- open or closed ---------- */
  function status() {
    const d = ist(), now = d.getUTCHours() * 60 + d.getUTCMinutes(), day = d.getUTCDay();
    const today = settings.hours[day] || [];
    const open = today.find(([a, z]) => now >= mins(a) && now < mins(z));
    let msg = '';
    if (open) msg = `Open now until ${clock(open[1])}`;
    else {
      const next = today.find(([a]) => now < mins(a));
      if (next) msg = `Closed now. Opens at ${clock(next[0])}`;
      else for (let i = 1; i < 8; i++) { const h = settings.hours[(day + i) % 7]; if (h && h.length) { msg = `Closed now. Opens ${i === 1 ? 'tomorrow' : DAYS[(day + i) % 7]} at ${clock(h[0][0])}`; break; } }
    }
    $('status').textContent = msg; $('status').classList.toggle('open', Boolean(open));
  }
  status(); setInterval(status, 60000);
  for (let i = 1; i <= 7; i++) {
    const d = i % 7, tr = el('tr'), th = el('th', '', DAYS[d]); th.scope = 'row';
    const td = el('td', '', (settings.hours[d] || []).map(r => `${clock(r[0])} to ${clock(r[1])}`).join(', ') || 'Closed');
    if (d === ist().getUTCDay()) tr.className = 'today';
    tr.append(th, td); $('hours').append(tr);
  }

  /* ---------- menu ---------- */
  const live = menu.filter(d => d.on);
  const cats = [...new Set(live.map(d => d.cat))];
  const list = new Set(); // dish names on the guest's list
  let cat = cats[0], ofAge = store.get('ixg21') === '1';
  const DIET = { veg: 'Veg', nonveg: 'Non-veg', egg: 'Contains egg', bar: '21 and over' };

  for (const c of cats) {
    const b = el('button', '', c); b.type = 'button';
    b.onclick = () => {
      cat = c; $('q').value = ''; menuDraw();
      const main = document.querySelector('.menu-main');
      if (main.getBoundingClientRect().top < 0) main.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
    };
    $('cats').append(b);
  }
  function plate(d, i) {
    const li = el('li', 'plate'), b = el('button', 'plate-btn'); b.type = 'button';
    li.style.setProperty('--i', i);
    const disc = el('span', 'disc'), pic = el('img');
    disc.append(el('span', 'disc-letter', d.name[0]));
    if (d.img) { pic.alt = ''; pic.width = pic.height = 420; pic.loading = 'lazy'; pic.onerror = () => pic.remove(); pic.src = img(d.img, 420, 420); disc.append(pic); }
    const tick = el('span', 'tick'); tick.setAttribute('aria-hidden', 'true');
    disc.append(tick);
    const name = el('span', 'plate-name'), mark = el('span', 'mark ' + d.diet);
    mark.append(el('span', 'vh', DIET[d.diet] + ': '));
    name.append(mark, d.name);
    b.append(disc, name);
    if (d.price) b.append(el('span', 'price', '₹' + d.price));
    b.append(el('span', 'desc', d.desc));
    const sync = () => { const has = list.has(d.name); b.setAttribute('aria-pressed', has); tick.textContent = has ? '✓' : '+'; };
    b.onclick = () => { list.has(d.name) ? list.delete(d.name) : list.add(d.name); sync(); slip(true); };
    sync(); li.append(b);
    return li;
  }
  function menuDraw() {
    const q = $('q').value.trim().toLowerCase(), veg = $('veg').checked;
    [...$('cats').children].forEach(b => b.setAttribute('aria-pressed', !q && b.textContent === cat));
    const isBar = d => d.diet === 'bar';
    let rows = live.filter(d => q ? (d.name + ' ' + d.desc + ' ' + d.cat).toLowerCase().includes(q) : d.cat === cat);
    if (veg) rows = rows.filter(d => d.diet === 'veg' || isBar(d));
    const gated = !ofAge && rows.some(isBar);
    if (!ofAge) rows = rows.filter(d => !isBar(d));
    $('gate').hidden = !gated;
    $('plates').replaceChildren(...rows.map(plate));
    $('empty').hidden = Boolean(rows.length || gated);
    $('empty').textContent = q ? `Nothing matches “${$('q').value.trim()}”. Try “chicken” or “paneer”.` : 'No veg dishes in this section. Turn off “Veg only” to see the rest.';
  }
  $('q').oninput = $('veg').onchange = menuDraw;
  $('of-age').onclick = () => { ofAge = true; store.set('ixg21', '1'); menuDraw(); };
  $('under-age').onclick = () => { if (cats.includes('Mocktails')) cat = 'Mocktails'; $('q').value = ''; menuDraw(); };
  menuDraw();

  /* ---------- lift ---------- */
  const FLOORS = {
    R: { name: 'Open-air tables', desc: 'Tables in the open with a view down Khanapur Road. Ask for one when you book.', cta: 'Book in the open air', area: 'Open-air seating', img: 'photo-1621275471769-e6aa344546d5' },
    4: { name: 'Dining room and bar', desc: 'Air-conditioned seating, a separate family section and the full bar. The lift opens right here.', cta: 'Book indoors', area: 'Indoor, air-conditioned', img: 'photo-1572116469696-31de0f17cc34' },
    G: { name: 'Khanapur Road', desc: "Find the Domino's in Tilakwadi. We're in the same building, Meenaxi Plaza, four floors up.", cta: 'Get directions', map: true }
  };
  const ORDER = ['G', '1', '2', '3', '4', 'R'];
  let floor = null, moving = false;
  const wait = ms => new Promise(r => setTimeout(r, calm ? 0 : ms));
  async function go(f) {
    if (moving || f === floor) return;
    moving = true;
    document.querySelectorAll('.panel button').forEach(b => b.setAttribute('aria-pressed', b.dataset.floor === f));
    $('shaft').classList.remove('open');
    if (floor) {
      await wait(650);
      let i = ORDER.indexOf(floor); const end = ORDER.indexOf(f);
      while (i !== end) { i += Math.sign(end - i); $('floor-num').textContent = ORDER[i]; await wait(170); }
    }
    floor = f;
    const d = FLOORS[f], view = $('view');
    $('floor-num').textContent = f;
    $('floor-name').textContent = d.name; $('floor-desc').textContent = d.desc;
    const a = $('floor-cta'); a.textContent = d.cta;
    a.href = d.map ? 'https://www.google.com/maps/dir/?api=1&destination=15.836253,74.5065053' : '#book';
    a.target = d.map ? '_blank' : ''; a.rel = 'noopener';
    a.onclick = d.area ? () => { $('area').value = d.area; slip(); } : null;
    if (d.map) {
      const m = el('iframe'); m.title = 'Map showing IXG Kitchen & Bar'; m.loading = 'lazy';
      m.src = 'https://www.google.com/maps?q=15.836253,74.5065053&z=17&output=embed'; view.replaceChildren(m);
    } else {
      const p = el('img'); p.alt = ''; p.onerror = () => p.remove(); p.src = img(d.img, 900, 1000); view.replaceChildren(p);
      if (settings.samplePhotos) view.append(el('span', 'sample', 'Sample photo'));
    }
    await wait(150); $('shaft').classList.add('open'); await wait(500); moving = false;
  }
  document.querySelectorAll('.panel button').forEach(b => b.onclick = () => go(b.dataset.floor));
  $('floor-name').textContent = FLOORS[4].name; $('floor-desc').textContent = FLOORS[4].desc; $('floor-cta').textContent = FLOORS[4].cta;
  new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { o.disconnect(); go('4'); } }, { threshold: .35 }).observe($('shaft'));

  /* ---------- rating mugs ---------- */
  document.querySelectorAll('.mug').forEach((m, i) => {
    const full = m.dataset.score / 5, y = 150 - 124 * full;
    m.querySelector('.mug-art').innerHTML = `<svg viewBox="0 0 150 168"><defs><clipPath id="mc${i}"><path d="M14 18h92v126a12 12 0 0 1-12 12H26a12 12 0 0 1-12-12z"/></clipPath></defs><path d="M14 18h92v126a12 12 0 0 1-12 12H26a12 12 0 0 1-12-12z" fill="#fff" opacity=".55"/><g clip-path="url(#mc${i})"><g class="fill"><rect x="0" y="${y}" width="120" height="170" fill="#F5A81C"/><g fill="#FFF6DF" stroke="#EBCB85" stroke-width="2"><circle cx="18" cy="${y}" r="13"/><circle cx="40" cy="${y - 4}" r="15"/><circle cx="62" cy="${y}" r="13"/><circle cx="84" cy="${y - 4}" r="15"/><circle cx="104" cy="${y}" r="12"/></g><g fill="#FFE2A0"><circle cx="36" cy="120" r="4"/><circle cx="70" cy="96" r="5"/><circle cx="86" cy="132" r="3"/></g></g></g><path d="M14 18h92v126a12 12 0 0 1-12 12H26a12 12 0 0 1-12-12zM106 46h12a18 18 0 0 1 18 18v32a18 18 0 0 1-18 18h-12" fill="none" stroke="#0C3B2E" stroke-width="7" stroke-linejoin="round"/></svg>`;
  });
  new IntersectionObserver((es, o) => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('pour'); o.disconnect(); } }), { threshold: .4 }).observe(document.querySelector('.mugs'));

  /* ---------- booking ---------- */
  let date = '', time = '', guests = 2;
  const iso = d => d.toISOString().slice(0, 10);
  const slots = ds => {
    const day = new Date(ds + 'T00:00:00Z').getUTCDay(), n = ist(), now = ds === iso(n) ? n.getUTCHours() * 60 + n.getUTCMinutes() + 30 : -1, out = [];
    for (const [a, z] of settings.hours[day] || []) for (let t = Math.ceil(mins(a) / 30) * 30; t <= mins(z) - 60; t += 30) if (t >= now) out.push(`${String(t / 60 | 0).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);
    return out;
  };
  const label = ds => { const d = new Date(ds + 'T00:00:00Z'); return `${DAYS[d.getUTCDay()].slice(0, 3)}, ${d.getUTCDate()} ${d.toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' })}`; };
  function pick(box, value, name, txt, sub, checked, cb) {
    const l = el('label', 'pick'), i = el('input'); i.type = 'radio'; i.name = name; i.value = value; i.checked = checked; i.onchange = cb;
    const s = el('span'); if (sub) s.append(el('small', '', sub)); s.append(txt); l.append(i, s); box.append(l);
  }
  for (let i = 0; i < 31; i++) {
    const ds = iso(new Date(ist().getTime() + i * 864e5));
    if (!slots(ds).length) continue;
    if (!date) date = ds;
    const d = new Date(ds + 'T00:00:00Z');
    pick($('days'), ds, 'day', String(d.getUTCDate()), i === 0 ? 'Today' : DAYS[d.getUTCDay()].slice(0, 3), ds === date, () => { date = ds; times(); slip(); });
  }
  function times() {
    const all = date ? slots(date) : [];
    if (!all.includes(time)) time = all.find(t => t >= '20:00') || all[0] || '';
    $('times').replaceChildren();
    all.forEach(t => pick($('times'), t, 'time', clock(t), '', t === time, () => { time = t; slip(); }));
  }
  function slip(bump) {
    $('s-day').textContent = date ? label(date) : ''; $('s-time').textContent = time ? clock(time) : '';
    $('s-guests').textContent = guests; $('s-area').textContent = $('area').value;
    $('s-dishes').replaceChildren(...(list.size ? [...list].map(n => { const li = el('li', '', n), x = el('button', '', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Remove ' + n); x.onclick = () => { list.delete(n); slip(); menuDraw(); }; li.append(x); return li; }) : [el('li', 'none', 'Nothing yet. Tap plates in the menu to add them.')]));
    document.querySelectorAll('.count').forEach(c => {
      c.hidden = !list.size; c.textContent = list.size; c.title = list.size + ' on your list';
      if (bump && !calm) c.animate([{ transform: 'scale(1.7)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
    });
  }
  const setGuests = n => { guests = Math.max(1, Math.min(20, n)); $('guests-n').textContent = guests; $('less').disabled = guests === 1; $('more').disabled = guests === 20; slip(); };
  $('less').onclick = () => setGuests(guests - 1); $('more').onclick = () => setGuests(guests + 1); $('area').onchange = () => slip();
  times(); setGuests(2);

  const summary = (name, code) => `Hi IXG, I'd like a table${code ? ` (${code})` : ''}.\n${label(date)}, ${clock(time)}\n${guests} ${guests === 1 ? 'guest' : 'guests'}, ${$('area').value.toLowerCase()}\nName: ${name}${list.size ? '\nWe want: ' + [...list].join(', ') : ''}`;
  if (!site.bookingReady) {
    $('off').hidden = false;
    $('off').textContent = `Online requests are off right now. ${settings.whatsapp ? 'Fill this in and send it to us on WhatsApp.' : 'Call ' + pretty(settings.phone) + ' and we will hold a table.'}`;
    $('send').textContent = settings.whatsapp ? 'Send on WhatsApp' : 'Call to book';
  }
  const fail = (msg, field) => { $('err').textContent = msg; document.querySelectorAll('[aria-invalid]').forEach(n => n.removeAttribute('aria-invalid')); if (field) { $(field).setAttribute('aria-invalid', 'true'); $(field).focus(); } };
  $('form').onsubmit = async e => {
    e.preventDefault(); fail('');
    if (!site.bookingReady && !settings.whatsapp) { location.href = 'tel:' + settings.phone; return; }
    const name = $('name').value.trim(), digits = $('phone').value.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
    if (!date || !time) return fail('Pick a day and a time.');
    if (name.length < 2) return fail('Enter your name.', 'name');
    if (!/^[6-9]\d{9}$/.test(digits)) return fail('Enter a 10-digit mobile number.', 'phone');
    if (!site.bookingReady) { window.open(wa(summary(name)), '_blank', 'noopener'); return; }
    const btn = $('send'); btn.disabled = true; btn.textContent = 'Sending your request';
    try {
      const r = await fetch('/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date, time, guests, name, phone: digits, area: $('area').value, note: $('note').value, website: $('website').value, dishes: [...list] }) });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(out.error || 'Your request did not go through. Try again, or call us.');
      $('stamp').textContent = 'Requested'; $('stamp').classList.add('hit');
      const done = $('done'); done.replaceChildren(el('h3', '', `Request sent, ${name.split(' ')[0]}`), el('p', '', `Your code is ${out.code}. We'll call ${digits.slice(0, 5)} ${digits.slice(5)} to confirm. Your table is held once we've called.`));
      if (settings.whatsapp) { const a = el('a', 'btn btn-green', 'Send it on WhatsApp too'); a.href = wa(summary(name, out.code)); a.target = '_blank'; a.rel = 'noopener'; done.append(a); }
      done.hidden = false; $('form').inert = $('slip').inert = true; $('form').classList.add('sent'); btn.textContent = 'Request sent';
      done.focus({ preventScroll: true }); $('slip').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
    } catch (x) {
      fail(x instanceof TypeError ? 'You seem to be offline. Check your connection and try again.' : x.message);
      btn.disabled = false; btn.textContent = 'Request this table';
    }
  };
})();
