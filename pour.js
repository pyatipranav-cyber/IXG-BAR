// The hero is a pint you are looking into. It pours on load, splashes under the pointer, and drains as you scroll.
(() => {
  const hero = document.getElementById('top'), cv = document.getElementById('beer'), g = cv.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FULL = .8, N = 90;
  let W, H, dpr, level = still ? FULL : 0, pouring = !still, on = true, last = 0, stream = 0, raf = 0;
  const hgt = new Float32Array(N), vel = new Float32Array(N), bubbles = [], foam = [];
  const rnd = (a, b) => a + Math.random() * (b - a);

  function size() {
    dpr = Math.min(devicePixelRatio || 1, 1.5);
    W = hero.clientWidth; H = hero.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    foam.length = 0;
    const n = Math.round(W / 15);
    for (let row = 0; row < 3; row++) for (let i = 0; i <= n; i++)
      foam.push({ x: (i + rnd(-.4, .4)) / n * W, y: 12 - row * 20 + rnd(-7, 7), r: rnd(15, 27) - row * 2, row, p: rnd(0, 6.3) });
    if (still || !raf) draw(0);
  }
  const surf = x => { const f = Math.max(0, Math.min(N - 1.001, x / W * (N - 1))), i = f | 0; return hgt[i] + (hgt[i + 1] - hgt[i]) * (f - i); };
  const pourX = () => W * (W < 700 ? .82 : .76);
  function poke(x, force) {
    const c = x / W * (N - 1);
    for (let i = 0; i < N; i++) { const d = i - c; if (Math.abs(d) < 7) vel[i] += force * Math.exp(-d * d / 8); }
  }
  function bubble(x, y, r) { if (bubbles.length < 170) bubbles.push({ x, y, r: r || rnd(1.5, 6), s: rnd(40, 110), p: rnd(0, 6.3) }); }

  function step(dt) {
    const scrolled = Math.min(1, Math.max(0, scrollY / (H * .85)));
    const goal = FULL * (1 - scrolled * .92);
    if (pouring) {
      level += dt * .46;
      stream = Math.min(1, stream + dt * 5);
      poke(pourX() + rnd(-14, 14), rnd(30, 95));
      for (let i = 0; i < 3; i++) bubble(pourX() + rnd(-70, 70), H - rnd(0, level * H * .9));
      if (level >= goal) pouring = false;
    } else {
      stream = Math.max(0, stream - dt * 4);
      level += (goal - level) * Math.min(1, dt * 7);
    }
    for (let i = 0; i < N; i++) vel[i] += (-26 * hgt[i] - 1.7 * vel[i]) * dt;
    for (let k = 0; k < 3; k++) for (let i = 0; i < N; i++) {
      const l = hgt[Math.max(0, i - 1)], r = hgt[Math.min(N - 1, i + 1)];
      vel[i] += (l + r - 2 * hgt[i]) * 130 * dt;
    }
    for (let i = 0; i < N; i++) hgt[i] = Math.max(-60, Math.min(60, hgt[i] + vel[i] * dt));
    if (Math.random() < dt * 34) bubble(W * [.08, .31, .55, .9][Math.random() * 4 | 0] + rnd(-12, 12), H + 8);
    const top = H - level * H;
    for (let i = bubbles.length; i--;) {
      const b = bubbles[i];
      b.y -= (b.s + b.r * 9) * dt; b.r += dt * .5;
      if (b.y < top + surf(b.x) + 6) bubbles.splice(i, 1);
    }
  }
  function draw(t) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const top = H - level * H, px = pourX();
    if (stream > 0) {
      const w = (W < 700 ? 15 : 24) * stream, grad = g.createLinearGradient(px - w, 0, px + w, 0);
      grad.addColorStop(0, '#D98308'); grad.addColorStop(.35, '#FFC94D'); grad.addColorStop(1, '#E8940F');
      g.fillStyle = grad; g.beginPath(); g.moveTo(px - w * 1.25, 0); g.lineTo(px + w * 1.25, 0);
      for (let y = 0; y <= top + 20; y += 20) g.lineTo(px + w * (1.2 - .5 * y / H) + Math.sin(y * .03 - t * 14) * 2, y);
      for (let y = top + 20; y >= 0; y -= 20) g.lineTo(px - w * (1.2 - .5 * y / H) + Math.sin(y * .03 - t * 14 + 1) * 2, y);
      g.fill();
    }
    const beer = g.createLinearGradient(0, top, 0, H);
    beer.addColorStop(0, '#FFC23C'); beer.addColorStop(.5, '#F7A91B'); beer.addColorStop(1, '#EE930C');
    g.fillStyle = beer; g.beginPath(); g.moveTo(0, H);
    for (let i = 0; i < N; i++) g.lineTo(i / (N - 1) * W, top + hgt[i]);
    g.lineTo(W, H); g.fill();
    for (const b of bubbles) {
      const x = b.x + Math.sin(t * 3 + b.p) * 4;
      g.beginPath(); g.arc(x, b.y, b.r, 0, 6.3); g.fillStyle = 'rgba(255,244,210,.34)'; g.fill();
      g.beginPath(); g.arc(x - b.r * .3, b.y - b.r * .3, b.r * .3, 0, 6.3); g.fillStyle = 'rgba(255,255,255,.8)'; g.fill();
    }
    const k = Math.min(1, level * 5);
    for (const pass of [0, 1]) {
      g.fillStyle = pass ? '#FFF6DF' : '#F0CC7E';
      g.beginPath();
      for (const f of foam) {
        const y = top + surf(f.x) + f.y * k + Math.sin(t * .9 + f.p) * 1.6 - (pass ? 5 : 0), r = f.r * k * (pass ? .96 : 1);
        g.moveTo(f.x + r, y); g.arc(f.x, y, r, 0, 6.3);
      }
      g.fill();
    }
    hero.style.setProperty('--lvl', Math.max(0, Math.min(H, top - 46 * k)) + 'px');
  }
  function loop(ms) {
    raf = 0;
    const t = ms / 1000, dt = Math.min(.033, t - last || .016); last = t;
    step(dt); draw(t);
    if (on) raf = requestAnimationFrame(loop);
  }
  const start = () => { if (!raf && !still) raf = requestAnimationFrame(loop); };

  let lx = 0, ly = 0;
  hero.addEventListener('pointermove', e => {
    if (still) return;
    const r = hero.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, top = H - level * H;
    const speed = Math.hypot(x - lx, y - ly);
    if (y > top + 20 && speed > 6) bubble(x + rnd(-10, 10), y + rnd(0, 14));
    if (Math.abs(y - top) < 110) poke(x, Math.max(-45, Math.min(45, (y - ly) * 3 + speed * .5)));
    lx = x; ly = y;
  });
  hero.addEventListener('pointerdown', e => {
    if (still || e.target.closest('a,button')) return;
    const r = hero.getBoundingClientRect();
    poke(e.clientX - r.left, 190);
    for (let i = 0; i < 16; i++) bubble(e.clientX - r.left + rnd(-30, 30), e.clientY - r.top + rnd(-20, 30), rnd(3, 9));
  });
  const pour = document.getElementById('pour');
  if (still) pour.hidden = true;
  pour.addEventListener('click', () => { level = .06; pouring = true; start(); });
  new IntersectionObserver(([e]) => { on = e.isIntersecting; if (on) start(); }).observe(hero);
  new ResizeObserver(size).observe(hero);
  size(); start();
})();
