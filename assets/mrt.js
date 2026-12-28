// Tick Rail (the page's scroll bar) and the spring at both ends. Scrolling itself stays native.
(() => {
  const root = document.documentElement, page = document.getElementById('page');
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), finger = matchMedia('(pointer: coarse)');
  const max = () => Math.max(0, root.scrollHeight - root.clientHeight);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  root.classList.add('js');

  const tongues = [...document.querySelectorAll('.tongue button')];
  const mark = () => tongues.forEach(b => b.setAttribute('aria-pressed', b.dataset.to === root.lang));
  tongues.forEach(b => b.addEventListener('click', () => { root.lang = b.dataset.to; try { localStorage.setItem('lang', root.lang); } catch {} mark(); }));
  mark();

  const rail = document.createElement('div');
  rail.className = 'rail';
  rail.tabIndex = 0; // arrows, Page Up/Down, Home and End already scroll the page from here
  for (const [k, v] of Object.entries({ role: 'scrollbar', 'aria-label': 'Page', 'aria-controls': 'page', 'aria-orientation': 'vertical', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': 0 })) rail.setAttribute(k, v);
  document.body.append(rail);

  let ticks = [], pointer = null, dragging = false, idle;

  function paint() {
    const last = ticks.length - 1, at = max() ? clamp(scrollY / max(), 0, 1) : 0, active = Math.round(at * last);
    rail.setAttribute('aria-valuenow', Math.round(at * 100));
    ticks.forEach((t, i) => {
      const gap = pointer === null || calm.matches ? 48 : Math.abs(i / last * rail.clientHeight - pointer);
      const near = gap < 48 ? Math.round(6 + 5 * (1 + Math.cos(Math.PI * gap / 48))) : 6;
      t.style.width = `${Math.max(near, i === active ? 11 : 6)}px`;
      t.classList.toggle('active', i === active);
    });
  }
  const below = document.querySelector('.below'), list = document.querySelector('.products'), rows = [...list.children];
  function build() {
    rows.forEach(r => r.style.setProperty('--y', `${below.offsetHeight + r.offsetTop - list.offsetTop}px`)); // narrow screens: keeps the light on one line
    fall();
    rail.hidden = max() <= 1;
    const h = rail.clientHeight, count = Math.max(4, Math.floor(h / 8));
    if (count !== ticks.length) rail.replaceChildren(...ticks = Array.from({ length: count }, () => document.createElement('i')));
    ticks.forEach((t, i) => { t.style.top = `${Math.round(i / (count - 1) * (h - 2))}px`; });
    paint();
  }
  function wake() {
    rail.classList.add('visible');
    clearTimeout(idle);
    idle = setTimeout(() => { if (!dragging && pointer === null) rail.classList.remove('visible'); }, 800);
  }
  const seek = y => scrollTo({ top: clamp((y - rail.offsetTop) / rail.clientHeight, 0, 1) * max(), behavior: 'instant' });

  addEventListener('scroll', () => { paint(); wake(); }, { passive: true });
  addEventListener('pointermove', e => {
    if (dragging) seek(e.clientY);
    const near = dragging || (e.pointerType === 'mouse' && e.clientX >= innerWidth - 52);
    if (!near && pointer === null) return;
    pointer = near ? e.clientY - rail.offsetTop : null;
    paint(); wake();
  });
  root.addEventListener('pointerleave', () => { if (!dragging && pointer !== null) { pointer = null; paint(); wake(); } });
  rail.addEventListener('pointerdown', e => {
    if (e.button) return;
    dragging = true;
    rail.setPointerCapture(e.pointerId);
    rail.classList.add('dragging');
    pointer = e.clientY - rail.offsetTop;
    seek(e.clientY); paint(); wake();
  });
  rail.addEventListener('lostpointercapture', () => {
    dragging = false; pointer = null;
    rail.classList.remove('dragging');
    paint(); wake();
  });
  new ResizeObserver(build).observe(page);
  addEventListener('resize', build);

  // The active tick takes the colour of the product in the middle of the screen.
  const seen = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) rail.style.setProperty('--ink', getComputedStyle(e.target).getPropertyValue('--ink') || 'var(--canvas)');
  }), { rootMargin: '-50% 0px' });
  document.querySelectorAll('.hero, article, .shared, .yours').forEach(s => seen.observe(s));

  // The light falls as far as you have read, and stays. Without this script it is simply all there.
  let head = 0, falling = 0;
  function fall() {
    if (calm.matches || finger.matches) { page.head = 1e9; rows.forEach(r => { r.firstElementChild.style.clipPath = ''; }); return; } // redrawing the light on every scroll is too much for a phone
    if (!falling) falling = requestAnimationFrame(drop);
  }
  function drop() {
    const goal = Math.min(root.scrollHeight, scrollY + innerHeight * .92);
    if (!head) head = Math.max(scrollY, innerHeight * .8);
    head += Math.max(0, goal - head) * .075;
    const top = page.getBoundingClientRect().top;
    rows.forEach(r => {
      const art = r.firstElementChild, end = r.getBoundingClientRect().top - top + art.offsetTop + art.offsetHeight;
      art.style.clipPath = end > head ? `inset(0 -400vw ${(end - head).toFixed(1)}px -400vw)` : '';
    });
    page.head = head; // brush.js: no light below this line yet
    falling = goal - head > 1 ? requestAnimationFrame(drop) : 0;
  }
  addEventListener('scroll', fall, { passive: true });
  const lit = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('lit'); lit.unobserve(e.target); } }), { rootMargin: '0px 0px -22% 0px' });
  [...rows, document.querySelector('.yours')].forEach(r => lit.observe(r));
  new IntersectionObserver(es => list.classList.toggle('now', es.at(-1).isIntersecting)).observe(list);

  // Wheel and touchpad only: phones and tablets already stretch or bounce the page themselves.
  let pull = 0, letGo;
  const release = () => { pull = 0; page.style.transition = 'transform 280ms cubic-bezier(.22, 1, .36, 1)'; page.style.transform = ''; };
  addEventListener('wheel', e => {
    if (calm.matches || e.ctrlKey || Math.abs(e.deltaY) < 1 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const past = e.deltaY < 0 ? scrollY <= 0 : scrollY >= max() - 1;
    if (!past) { if (pull) release(); return; }
    e.preventDefault();
    pull = clamp(pull - Math.sign(e.deltaY) * Math.min(18, Math.abs(e.deltaY) * .14) * (1 - Math.abs(pull) / 48), -40, 40);
    page.style.transition = 'none';
    page.style.transform = `translateY(${pull.toFixed(1)}px)`;
    clearTimeout(letGo);
    letGo = setTimeout(release, 110);
  }, { passive: false });
})();
