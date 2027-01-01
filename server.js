// IXG Kitchen & Bar API. One file, no dependencies.
// Storage: Upstash Redis over REST (add it from the Vercel Marketplace).
const crypto = require('crypto');
const defaults = require('./defaults.json');

const env = process.env;
const DB_URL = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL || '';
const DB_TOKEN = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN || '';
const LOCAL = env.LOCAL_DEV === '1' && !env.VERCEL;
const ADMIN_PASSWORD = env.ADMIN_PASSWORD || '';
const SESSION_HOURS = 12;
const KEEP_DAYS = 90;
const MAX_BODY = 200000;
const STATUSES = ['new', 'confirmed', 'seated', 'noshow', 'cancelled'];
const AREAS = ['No preference', 'Indoor, air-conditioned', 'Family section', 'Open-air seating'];

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/* ---------- storage ---------- */
const mem = new Map();
function memory([cmd, key, a, b]) {
  const hash = () => mem.get(key) || mem.set(key, {}).get(key);
  switch (cmd) {
    case 'GET': return mem.has(key) ? mem.get(key) : null;
    case 'SET': mem.set(key, a); return 'OK';
    case 'INCR': mem.set(key, Number(mem.get(key) || 0) + 1); return mem.get(key);
    case 'EXPIRE': return 1;
    case 'HSET': hash()[a] = b; return 1;
    case 'HGET': return hash()[a] || null;
    case 'HDEL': delete hash()[a]; return 1;
    case 'HGETALL': return Object.entries(hash()).flat();
  }
}
const hasDb = () => LOCAL || Boolean(DB_URL && DB_TOKEN);
async function db(...command) {
  if (LOCAL) return memory(command);
  if (!hasDb()) throw new HttpError(503, 'The database is not connected yet.');
  const r = await fetch(DB_URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + DB_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(command)
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok || out.error) throw new Error('Database error: ' + (out.error || r.status));
  return out.result;
}
async function readJson(key, fallback) {
  const raw = await db('GET', key);
  return raw ? JSON.parse(raw) : fallback;
}
async function getSite() {
  if (!hasDb()) return { ...defaults, bookingReady: false };
  const [settings, menu] = await Promise.all([
    readJson('ixg:settings', defaults.settings),
    readJson('ixg:menu', defaults.menu)
  ]);
  const merged = { ...defaults.settings, ...settings };
  return { settings: merged, menu, bookingReady: merged.bookingsOn };
}

/* ---------- helpers ---------- */
const text = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const minutes = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
function istNow() {
  const d = new Date(Date.now() + 330 * 60000);
  return { date: d.toISOString().slice(0, 10), mins: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
function addDays(date, n) {
  return new Date(Date.parse(date + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
}
function ip(req) {
  return String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || 'local').split(',')[0].trim();
}
async function limit(name, req, max, seconds) {
  const who = crypto.createHash('sha256').update(ip(req)).digest('hex').slice(0, 16);
  const key = `ixg:limit:${name}:${who}:${Math.floor(Date.now() / 1000 / seconds)}`;
  const n = await db('INCR', key);
  if (n === 1) await db('EXPIRE', key, seconds);
  if (n > max) throw new HttpError(429, 'Too many tries. Wait a few minutes, or call us.');
}
async function body(req) {
  let given;
  try { given = req.body; } catch { throw new HttpError(400, 'That request could not be read.'); }
  if (given && typeof given === 'object' && !Buffer.isBuffer(given)) return given;
  let raw = '';
  if (given != null) raw = String(given);
  else for await (const chunk of req) {
    raw += chunk;
    if (raw.length > MAX_BODY) throw new HttpError(413, 'That is too much data.');
  }
  try {
    const parsed = JSON.parse(raw || '{}');
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {}
  throw new HttpError(400, 'That request could not be read.');
}
function sameSite(req) {
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  let ok = false;
  try { ok = new URL(origin).host === host; } catch {}
  if (!ok) throw new HttpError(403, 'This request came from another site.');
  if (!String(req.headers['content-type'] || '').includes('application/json')) throw new HttpError(415, 'Send JSON.');
}

/* ---------- staff sign-in ---------- */
const sign = s => crypto.createHmac('sha256', 'ixg-session:' + ADMIN_PASSWORD).update(s).digest('hex');
function same(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}
function requireStaff(req) {
  const m = /(?:^|;\s*)ixg_staff=(\d+)\.([a-f0-9]{64})/.exec(req.headers.cookie || '');
  if (ADMIN_PASSWORD.length < 10 || !m || Number(m[1]) < Date.now() || !same(m[2], sign(m[1])))
    throw new HttpError(401, 'Sign in to continue.');
}
function cookie(value, maxAge) {
  return `ixg_staff=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${LOCAL ? '' : '; Secure'}`;
}

/* ---------- validation ---------- */
function checkBooking(b, settings) {
  const now = istNow();
  const date = text(b.date, 10), time = text(b.time, 5);
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || isNaN(Date.parse(date)) || date < now.date || date > addDays(now.date, 30))
    throw new HttpError(400, 'Pick a date in the next 30 days.');
  if (!/^\d\d:(00|30)$/.test(time)) throw new HttpError(400, 'Pick a time from the list.');
  const day = new Date(date + 'T00:00:00Z').getUTCDay();
  const t = minutes(time);
  const open = (settings.hours[day] || []).some(([a, z]) => t >= minutes(a) && t <= minutes(z) - 60);
  if (!open) throw new HttpError(400, 'We are not taking tables at that time. Pick another.');
  if (date === now.date && t < now.mins + 30) throw new HttpError(400, 'That time is too soon. Pick a later one, or call us.');
  const guests = Number(b.guests);
  if (!Number.isInteger(guests) || guests < 1 || guests > 20) throw new HttpError(400, 'Online requests are for 1 to 20 guests. Call us for more.');
  const name = text(b.name, 60);
  if (name.length < 2) throw new HttpError(400, 'Enter your name.');
  let phone = String(b.phone || '').replace(/\D/g, '');
  if (phone.length === 12 && phone.startsWith('91')) phone = phone.slice(2);
  if (phone.length === 11 && phone.startsWith('0')) phone = phone.slice(1);
  if (!/^[6-9]\d{9}$/.test(phone)) throw new HttpError(400, 'Enter a 10-digit mobile number.');
  const area = AREAS.includes(b.area) ? b.area : AREAS[0];
  const dishes = (Array.isArray(b.dishes) ? b.dishes : []).slice(0, 20).map(d => text(d, 60)).filter(Boolean);
  return { date, time, guests, name, phone, area, dishes, note: text(b.note, 300) };
}
function checkMenu(list) {
  if (!Array.isArray(list) || list.length > 300) throw new HttpError(400, 'The menu could not be read.');
  const ids = new Set();
  return list.map(d => {
    const name = text(d.name, 60), cat = text(d.cat, 30);
    if (!name || !cat) throw new HttpError(400, 'Every dish needs a name and a section.');
    let id = text(d.id, 60).replace(/[^a-z0-9-]/g, '') || crypto.randomBytes(5).toString('hex');
    if (ids.has(id)) id = crypto.randomBytes(5).toString('hex');
    ids.add(id);
    const img = text(d.img, 500);
    if (img && !/^(https:\/\/\S+|photo-[\w-]+|[\w-]+\.(jpe?g|png|webp|avif))$/i.test(img))
      throw new HttpError(400, `The photo for ${name} must be an https link or a file name like paneer.jpg.`);
    const price = text(d.price, 8);
    if (price && !/^\d{1,6}$/.test(price)) throw new HttpError(400, `The price for ${name} must be a whole number.`);
    return { id, name, cat, img, price, desc: text(d.desc, 160), on: d.on !== false,
      diet: ['veg', 'nonveg', 'egg', 'bar'].includes(d.diet) ? d.diet : 'veg' };
  });
}
function checkSettings(s) {
  const tel = (v, label, required) => {
    let n = String(v || '').replace(/\D/g, '');
    if (!n && !required) return '';
    if (n.length === 10) n = '91' + n;
    if (!/^\d{11,13}$/.test(n)) throw new HttpError(400, `Check the ${label} number.`);
    return '+' + n;
  };
  const hours = {};
  for (let d = 0; d < 7; d++) {
    const list = (s.hours && s.hours[d]) || [];
    if (!Array.isArray(list) || list.length > 2) throw new HttpError(400, 'Check the opening hours.');
    hours[d] = list.map(r => {
      if (!Array.isArray(r) || !r.every(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) || r.length !== 2 || minutes(r[0]) >= minutes(r[1]))
        throw new HttpError(400, 'Each closing time must be later than its opening time, on the same day.');
      return [r[0], r[1]];
    });
  }
  return { phone: tel(s.phone, 'phone', true), whatsapp: tel(s.whatsapp, 'WhatsApp', false), notice: text(s.notice, 140),
    bookingsOn: s.bookingsOn === true, samplePhotos: s.samplePhotos === true, hours };
}

/* ---------- routes ---------- */
const routes = {
  'GET /api/site': async () => getSite(),

  'POST /api/bookings': async req => {
    const b = await body(req);
    if (b.website) return { ok: true, code: 'IXG-0000' }; // hidden field that only bots fill in
    const { settings } = await getSite();
    if (!settings.bookingsOn) throw new HttpError(503, 'Online requests are switched off right now.');
    const clean = checkBooking(b, settings);
    await limit('book', req, 6, 3600);
    const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const code = 'IXG-' + Array.from({ length: 5 }, () => abc[crypto.randomInt(abc.length)]).join('');
    const booking = { code, ...clean, status: 'new', created: new Date().toISOString() };
    await db('HSET', 'ixg:bookings', code, JSON.stringify(booking));
    return { ok: true, code, booking: { date: clean.date, time: clean.time, guests: clean.guests } };
  },

  'POST /api/login': async (req, res) => {
    if (ADMIN_PASSWORD.length < 10) throw new HttpError(503, 'Set ADMIN_PASSWORD in Vercel first. Use at least 10 characters.');
    await limit('login', req, 8, 900);
    const { password } = await body(req);
    if (!same(password || '', ADMIN_PASSWORD)) throw new HttpError(401, 'That password is not right.');
    const exp = String(Date.now() + SESSION_HOURS * 3600e3);
    res.setHeader('Set-Cookie', cookie(exp + '.' + sign(exp), SESSION_HOURS * 3600));
    return { ok: true };
  },
  'POST /api/logout': async (req, res) => { res.setHeader('Set-Cookie', cookie('', 0)); return { ok: true }; },

  'GET /api/bookings': async req => {
    requireStaff(req);
    const raw = await db('HGETALL', 'ixg:bookings') || [];
    const flat = Array.isArray(raw) ? raw : Object.entries(raw).flat();
    const cutoff = addDays(istNow().date, -KEEP_DAYS);
    const list = [];
    for (let i = 1; i < flat.length; i += 2) {
      const b = typeof flat[i] === 'string' ? JSON.parse(flat[i]) : flat[i];
      if (b.date < cutoff) await db('HDEL', 'ixg:bookings', b.code);
      else list.push(b);
    }
    list.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    return { today: istNow().date, bookings: list };
  },
  'POST /api/status': async req => {
    requireStaff(req);
    const { code, status } = await body(req);
    if (!STATUSES.includes(status)) throw new HttpError(400, 'Unknown status.');
    const raw = await db('HGET', 'ixg:bookings', text(code, 12));
    if (!raw) throw new HttpError(404, 'That booking no longer exists.');
    const b = { ...JSON.parse(raw), status };
    await db('HSET', 'ixg:bookings', b.code, JSON.stringify(b));
    return { ok: true };
  },
  'POST /api/menu': async req => {
    requireStaff(req);
    const menu = checkMenu((await body(req)).menu);
    await db('SET', 'ixg:menu', JSON.stringify(menu));
    return { ok: true, menu };
  },
  'POST /api/settings': async req => {
    requireStaff(req);
    const settings = checkSettings((await body(req)).settings || {});
    await db('SET', 'ixg:settings', JSON.stringify(settings));
    return { ok: true, settings };
  }
};

module.exports = async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname.replace(/\/$/, '');
  const send = (status, data) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(data));
  };
  try {
    const route = routes[req.method + ' ' + path];
    if (!route) throw new HttpError(404, 'Not found.');
    if (req.method === 'POST') sameSite(req);
    send(200, await route(req, res));
  } catch (e) {
    if (!e.status) console.error(e);
    send(e.status || 500, { error: e.status ? e.message : 'Something broke on our side. Call us and we will sort it out.' });
  }
};
