// MRT and the project names gather out of dust, left to right, and come apart for a moment under the pointer.
// The real word stays in the page the whole time (a mask hides part of it), so it can still be read aloud and selected.
// The idea comes from "Particle Title" by saki (21st.dev); the code here is written from zero.
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)').matches || !CSS.supports('mask-composite', 'intersect')) return;
  const finger = matchMedia('(pointer: coarse)').matches; // phones get fewer, coarser grains on a smaller canvas
  const PAD = finger ? 48 : 90; // room around the word for the dust
  const ink = (el, name) => getComputedStyle(el).getPropertyValue(name).trim();

  function title(word, host, colours, time, most, HOLE) { // HOLE: the gap the pointer opens
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
    canvas.className = 'dust';
    canvas.setAttribute('aria-hidden', 'true');
    host.append(canvas);
    let grains = null, w = 0, h = 0, frame = 0, before = 0, clock = -1, gap = 0, at = [0, 0], hand = null;
    const hide = (front, r) => {
      word.style.mask = front === null && r < 1 ? '' :
        `linear-gradient(90deg, #000 ${front === null ? 200 : front - 12}%, transparent ${front === null ? 201 : front}%), radial-gradient(circle at ${at[0].toFixed(1)}px ${at[1].toFixed(1)}px, transparent ${(r * .45).toFixed(1)}px, #000 ${(r + .5).toFixed(1)}px)`;
      word.style.maskComposite = 'intersect';
    };
    hide(0, 0);

    function sample() { // one grain on each spot the word covers
      const box = word.getBoundingClientRect(), home = host.getBoundingClientRect(), path = word.querySelector('use'), pen = document.createElement('canvas'), p = pen.getContext('2d', { willReadFrequently: true });
      w = Math.ceil(box.width); h = Math.ceil(box.height); pen.width = w; pen.height = h;
      if (path) { p.scale(w / 92, h / 28); p.translate(0, -1); p.fill(new Path2D(document.querySelector('#mrt path').getAttribute('d')), 'evenodd'); }
      else { const s = getComputedStyle(word); p.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; p.letterSpacing = s.letterSpacing; p.fillText(word.textContent, 0, p.measureText('M').fontBoundingBoxAscent); }
      const px = p.getImageData(0, 0, w, h).data, step = Math.max(2, Math.sqrt(w * h * .5 / most));
      grains = [];
      for (let y = step / 2; y < h; y += step) for (let x = step / 2; x < w; x += step) {
        const hx = Math.min(w - 1, x + (Math.random() - .5) * step) | 0, hy = Math.min(h - 1, y + (Math.random() - .5) * step) | 0;
        if (px[(hy * w + hx) * 4 + 3] < 128) continue;
        grains.push({ hx, hy, x: 0, y: 0, vx: 0, vy: 0, go: 0, size: (finger ? 1.4 : 1) + Math.random() ** 3 * 2.2, c: Math.random() < .3 ? 1 + Math.min(colours.length - 2, hx / w * (colours.length - 1) | 0) : 0 });
      }
      const scale = finger ? 1 : Math.min(devicePixelRatio, 2);
      canvas.width = (w + 2 * PAD) * scale; canvas.height = (h + 2 * PAD) * scale;
      canvas.style.cssText = `width: ${w + 2 * PAD}px; height: ${h + 2 * PAD}px; left: ${box.left - home.left - PAD}px; top: ${box.top - home.top - PAD}px`;
      g.setTransform(scale, 0, 0, scale, PAD * scale, PAD * scale);
    }
    function run() { if (!frame) { before = performance.now(); frame = requestAnimationFrame(tick); } }
    function gather() {
      sample();
      clock = 0;
      for (const d of grains) {
        const a = Math.random() * 6.283, far = 14 + Math.random() * 60;
        d.x = Math.cos(a) * far + 18; d.y = Math.sin(a) * far * .8 - 10;
        d.go = d.hx / w * time + Math.random() * .22;
      }
      run();
    }
    function tick(now) {
      const dt = Math.min(.032, (now - before) / 1000); before = now;
      if (clock >= 0) clock += dt;
      gap = hand ? gap + (HOLE - gap) * Math.min(1, dt * 14) : Math.max(0, gap - dt * HOLE * 1.2);
      if (hand) at = hand.at;
      g.clearRect(-PAD, -PAD, w + 2 * PAD, h + 2 * PAD);
      let busy = clock >= 0 || gap > 0;
      const lots = colours.map(() => []);
      for (const d of grains) {
        if (hand) {
          const x = d.hx + d.x - at[0], y = d.hy + d.y - at[1], r = Math.hypot(x, y);
          if (r < HOLE) { const f = (1 - r / HOLE) * dt * 60; d.vx += (x / (r + 4) * 46 + hand.v[0] * .07) * f; d.vy += (y / (r + 4) * 46 + hand.v[1] * .07) * f; }
        }
        let seen = 1;
        if (clock >= 0) {
          if (clock < d.go) { seen = Math.max(0, 1 - (d.go - clock) / .4); d.x += Math.sin(now / 300 + d.hy) * dt * 14; d.y -= dt * 10; }
          if (!seen) continue;
        }
        if (clock < 0 || clock >= d.go) { d.vx += (-48 * d.x - 11 * d.vx) * dt; d.vy += (-48 * d.y - 11 * d.vy) * dt; d.x += d.vx * dt; d.y += d.vy * dt; }
        const off = Math.abs(d.x) + Math.abs(d.y);
        const bare = clock >= 0 ? d.hx / w > (clock - .5) / time - .12 : (d.hx - at[0]) ** 2 + (d.hy - at[1]) ** 2 < gap * gap;
        if (off < .6 && !bare) continue; // home, and the word itself is back
        busy = true;
        lots[d.c].push(d, seen);
      }
      lots.forEach((l, i) => { g.fillStyle = colours[i]; for (let k = 0; k < l.length; k += 2) { const d = l[k]; g.globalAlpha = l[k + 1]; g.fillRect(d.hx + d.x - d.size / 2, d.hy + d.y - d.size / 2, d.size, d.size); } });
      if (clock >= 0) { const front = (clock - .5) / time * 100; if (front > 115) clock = -1; hide(clock < 0 ? null : Math.max(0, front), 0); }
      else hide(null, gap);
      if (hand && now - hand.t > 90) hand = null; // a resting pointer lets the word close again
      frame = busy ? requestAnimationFrame(tick) : 0;
    }
    return {
      word, gather, near: false,
      forget() { cancelAnimationFrame(frame); frame = 0; if (!grains) return; grains = null; clock = -1; gap = 0; hand = null; hide(null, 0); g.clearRect(-PAD, -PAD, w + 2 * PAD, h + 2 * PAD); },
      stroke(x, y, vx, vy) {
        if (clock >= 0 || !this.done) return;
        const b = word.getBoundingClientRect();
        if (x < b.left - 20 || x > b.right + 20 || y < b.top - 10 || y > b.bottom + 10) return;
        if (!grains) sample();
        hand = { at: [x - b.left, y - b.top], v: [Math.max(-900, Math.min(900, vx)), Math.max(-900, Math.min(900, vy))], t: performance.now() };
        run();
      },
    };
  }

  const h1 = document.querySelector('h1'), canvasInk = ink(document.documentElement, '--canvas');
  const all = [title(h1.querySelector('svg'), h1, [canvasInk, '#219a88', '#127bba', '#7b63c7', '#d36c00'], 1.1, finger ? 2600 : 9000, Math.min(84, innerWidth * .07 + 14))];
  for (const h2 of document.querySelectorAll('.products h2')) {
    const word = document.createElement('span');
    word.append(...h2.childNodes); h2.append(word);
    all.push(title(word, h2, [canvasInk, ink(h2, '--ink')], .7, finger ? 700 : 2600, 40));
  }
  const arrive = new IntersectionObserver(es => es.forEach(async e => {
    const t = all.find(t => t.word === e.target);
    t.near = e.isIntersecting;
    if (!t.near || t.done) return;
    t.done = true;
    if (t !== all[0]) await document.fonts.ready;
    t.gather();
  }), { rootMargin: '0px 0px -12% 0px' });
  all.forEach(t => arrive.observe(t.word));

  let last = null;
  const stroke = (x, y) => {
    const now = performance.now(), dt = last ? Math.max(8, now - last.t) / 1000 : 1;
    for (const t of all) if (t.near) t.stroke(x, y, last ? (x - last.x) / dt : 0, last ? (y - last.y) / dt : 0);
    last = { x, y, t: now };
  };
  addEventListener('pointermove', e => { if (e.pointerType !== 'touch') stroke(e.clientX, e.clientY); }, { passive: true });
  let wide = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; all.forEach(t => t.forget()); } });
})();
