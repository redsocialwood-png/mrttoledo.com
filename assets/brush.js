// The brush: the pointer bends the page's own beams and symbols, and where it presses harder they come apart
// into grains that drift and settle back. Where there is no light, nothing happens. Text is never touched.
// The grains follow an idea seen in "Particle Agent" by Ahmed Raza (21st.dev); the code here is written from zero.
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const page = document.getElementById('page'), canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) return;
  canvas.className = 'brush';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  page.append(canvas);

  // ---------- shaders. All positions are CSS pixels, counted from the top left ----------
  // Phones and tablets scroll freely: a tap plays with the light, a swipe never does, and everything is drawn smaller.
  const finger = matchMedia('(pointer: coarse)').matches;
  const STEP = finger ? 4 : 3, REACH = 64; // distance between grains, and the farthest the light can be pushed
  const common = `#version 300 es
    precision highp float; precision highp int; precision highp sampler2D;
    uniform sampler2D field, lit, bare; uniform vec2 box, sheet, from, to, move; uniform float top, head, foot, dt, size, burst, shift, scale; uniform vec4 words[10];
    vec3 light(vec2 p) { p.y += top; bool dark = p.y > head && p.y < foot; p /= sheet; return dark ? texture(bare, p).rgb : texture(lit, p).rgb; }
    float open(vec2 q) { float k = 1.; for (int i = 0; i < 10; i++) { vec4 w = words[i]; if (w.z > w.x) k = min(k, smoothstep(4., 40., length(max(max(w.xy - q, q - w.zw), 0.)))); } return k; } // 0 under text, 1 away from it
    vec3 ground(vec2 p) { p.y += top; return texture(bare, p / sheet).rgb; }`;
  const quad = flip => `${common} out vec2 p; void main() { vec2 uv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; p = uv * box; gl_Position = vec4((uv * 2. - 1.) * vec2(1, ${flip}), 0, 1); }`;
  const program = (vert, frag) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'brush shader');
    const at = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; at[n.replace('[0]', '')] = gl.getUniformLocation(p, n); }
    return { p, at };
  };
  let P;
  try {
    P = {
      // How far each spot is pushed (xy) and how fast it moves (zw): a sheet of soft springs.
      spring: program(quad('1.'), `${common} in vec2 p; out vec4 o;
        vec4 at(vec2 q) { q.y += shift; return q.y < 0. || q.y > box.y ? vec4(0) : texture(field, q / box); }
        void main() {
          vec4 s = at(p), near = .25 * (at(p + vec2(8, 0)) + at(p - vec2(8, 0)) + at(p + vec2(0, 8)) + at(p - vec2(0, 8)));
          vec2 d = s.xy, v = mix(s.zw, near.zw, .16);
          vec2 line = to - from, q = p - from; float l = dot(line, line);
          vec2 away = q - line * (l > 0. ? clamp(dot(q, line) / l, 0., 1.) : 0.);
          float press = size > 0. ? exp(-dot(away, away) / (size * size)) : 0.;
          vec2 side = away / (length(away) + 6.);
          v = mix(v, move * .34 + side * (min(length(move), 1100.) * .2 + burst), press * .55);
          v += (-11. * d - 5. * v) * dt; d += v * dt;
          d *= min(1., ${REACH}. / (length(d) + 1e-3));
          o = vec4(d, v); }`),
      // The light, bent. Under text it never gets brighter than it is at rest.
      // Harder presses thin it out, because its matter has left as grains.
      bend: program(quad('-1.'), `${common} in vec2 p; out vec4 o;
        void main() { vec2 d = texture(field, p / box).xy; float m = length(d), a = smoothstep(.3, 2.5, m);
          vec3 c = mix(light(p - d), ground(p), .8 * smoothstep(9., 34., m));
          o = vec4(mix(min(c, light(p)), c, open(p)) * a, a); }`),
      grain: program(`${common} flat out vec4 tint; flat out float dot_;
        vec3 dice(ivec2 c) { uvec3 v = uvec3(c, 7) * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return vec3(v & 65535u) / 65535.; }
        void main() {
          int across = int(box.x) / ${STEP}; ivec2 c = ivec2(gl_VertexID % across, gl_VertexID / across);
          vec3 r = dice(c + ivec2(0, int(top) / ${STEP})), r2 = dice(c.yx + ivec2(int(top) / ${STEP}, 9999));
          vec2 home = (vec2(c) + r.xy) * ${STEP}., d = texture(field, home / box).xy; float m = length(d);
          gl_Position = vec4(2, 2, 0, 1); gl_PointSize = 1.; tint = vec4(0); dot_ = 1.;
          if (m < 5.) return;
          vec3 here = light(home), gain = here - ground(home); float glow = max(gain.r, max(gain.g, gain.b));
          if (glow < .035) return;
          vec2 q = home + d * (.45 + 1.1 * r.z) + vec2(-d.y, d.x) * (r2.x - .5) * .8;
          float a = smoothstep(5., 26., m) * (.45 + .55 * r2.y) * open(q);
          dot_ = (1.1 + 1.5 * r2.z * r2.z) * scale;
          tint = vec4(min(here * 1.3 + .03, 1.) * a, a);
          gl_PointSize = dot_ + 1.;
          gl_Position = vec4((q / box * 2. - 1.) * vec2(1, -1), 0, 1); }`,
        `${common} flat in vec4 tint; flat in float dot_; out vec4 o;
        void main() { o = tint * clamp((dot_ * .5 + .5) - length(gl_PointCoord - .5) * (dot_ + 1.), 0., 1.); }`),
    };
  } catch (e) { canvas.remove(); console.warn(e.message); return; }

  // ---------- the page's light as a picture, drawn by the browser from the page's own markup and style ----------
  const lights = gl.createTexture(), grounds = gl.createTexture();
  const smooth = (tex, wrap = gl.CLAMP_TO_EDGE) => { gl.bindTexture(gl.TEXTURE_2D, tex); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v); };
  const HOLD = '.hero, .above, h1, .below, .products, .products article, .shared, .yours';
  async function picture(w, h, scale, extra) {
    const copy = page.cloneNode(true), sizes = [...page.querySelectorAll(HOLD)].map(e => e.offsetHeight);
    [...copy.querySelectorAll(HOLD)].forEach((e, i) => { e.style.height = `${sizes[i]}px`; e.style.minHeight = 0; });
    copy.querySelectorAll('.text, p, nav, h1 svg, h2, footer, .tongue, canvas').forEach(e => e.remove());
    copy.querySelectorAll('.art').forEach(e => { e.style.clipPath = ''; });
    copy.querySelector('.yours').classList.add('lit');
    copy.style.cssText = `background: var(--origin); width: ${w}px; height: ${h}px`;
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), hold = document.createElementNS(NS, 'foreignObject'), style = document.createElementNS(NS, 'style');
    svg.setAttribute('class', 'js'); svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    for (const e of [svg, hold]) { e.setAttribute('width', w); e.setAttribute('height', h); }
    style.textContent = document.getElementById('css').textContent.replace(/@font-face \{.*\}/g, '').replace(/([\d.]+)svh/g, (_, n) => `${n * innerHeight / 100}px`) + `* , *::before, *::after { animation: none !important; transition: none !important } #page::after { display: none } ${extra}`;
    hold.append(document.querySelector('body > svg').cloneNode(true), copy);
    svg.append(style, hold);
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    await img.decode();
    const out = document.createElement('canvas'); out.width = Math.round(w * scale); out.height = Math.round(h * scale);
    out.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, out.width, out.height);
    return out;
  }

  let W = 0, H = 0, tall = 0, top = 0, scale = 1, field = [], ready = false, making = 0;
  async function make() {
    const turn = ++making, w = page.clientWidth, h = page.offsetHeight;
    ready = false; stop();
    try {
      const most = gl.getParameter(gl.MAX_TEXTURE_SIZE), s = Math.min(devicePixelRatio, most / h, Math.sqrt((finger ? 4e6 : 16e6) / (w * h)));
      const a = await picture(w, h, s, ''), b = await picture(w, h, s / 4, '.art, .rays, .ninth { display: none !important }');
      if (turn !== making) return; // the page changed size again meanwhile
      // Some browsers draw this picture wrongly. If the first beam is not where it should be, leave the page as it is.
      const below = page.querySelector('.below'), u = page.querySelector('h1 svg').getBoundingClientRect().width / 92, x = innerWidth * .05 + 40 * u - 5, y = below.offsetTop + 20;
      const dot = (c, k) => c.getContext('2d').getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data;
      const on = dot(a, s), off = dot(b, s / 4);
      if (on[0] + on[1] + on[2] < off[0] + off[1] + off[2] + 60) return;
      for (const [tex, c] of [[lights, a], [grounds, b]]) { smooth(tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); }
    } catch (e) { console.warn('brush off:', e.message); return; }
    W = w; tall = h; H = Math.min(h, Math.ceil(innerHeight * (finger ? 1 : 1.4))); scale = finger ? 1 : Math.min(devicePixelRatio, 1.5);
    canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
    canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    field.forEach(t => { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); });
    field = [0, 1].map(() => {
      const tex = gl.createTexture(), fb = gl.createFramebuffer(), fw = Math.ceil(W / 8), fh = Math.ceil(H / 8);
      smooth(tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, fw, fh, 0, gl.RGBA, gl.HALF_FLOAT, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fb, w: fw, h: fh };
    });
    ready = true;
  }

  gl.bindVertexArray(gl.createVertexArray());
  function draw(name, out, count, set) {
    const { p, at } = P[name];
    gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.fb : null);
    gl.viewport(0, 0, out ? out.w : canvas.width, out ? out.h : canvas.height);
    [['field', field[0].tex], ['lit', lights], ['bare', grounds]].forEach(([k, tex], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(at[k] ?? null, i); });
    for (const [k, v] of Object.entries(set)) { if (!at[k]) continue; if (typeof v === 'number') gl.uniform1f(at[k], v); else if (k === 'words') gl.uniform4fv(at[k], v); else gl.uniform2f(at[k], ...v); }
    gl.drawArrays(count ? gl.POINTS : gl.TRIANGLES, 0, count || 3);
  }

  // ---------- strokes ----------
  const text = [...page.querySelectorAll('.below > p, .below nav, .text h2, .text p, .shared > *, .yours > h2, .yours > p, footer a')], list = page.querySelector('.products'), end = page.querySelector('.yours');
  let hand = null, been = null, burst = 0, frame = 0, before = 0, alive = 0;
  function stop() { cancelAnimationFrame(frame); frame = 0; canvas.hidden = true; been = null; }
  function place(first) { // the canvas covers the screen and a margin, and moves with the page
    const seen = -page.getBoundingClientRect().top, old = top;
    if (!first && seen >= top && seen + innerHeight <= top + H) return 0;
    top = Math.max(0, Math.min(tall - H, seen - (H - innerHeight) / 2));
    top -= top % (8 * STEP); // grains keep their place on the page
    canvas.style.top = `${top}px`;
    return first ? 0 : top - old;
  }
  function touch(x, y, push = 0) {
    if (!ready) return;
    hand = [x, y - page.getBoundingClientRect().top]; burst = Math.max(burst, push); alive = performance.now();
    if (frame) return;
    place(true); before = alive; canvas.hidden = false;
    for (const t of field) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    const dt = Math.min(.032, Math.max(.004, (now - before) / 1000)), shift = place();
    before = now;
    const box = [W, H], to = hand && [hand[0], hand[1] - top], from = to && (been ? [been[0], been[1] - top] : to), idle = !to || (!burst && from[0] === to[0] && from[1] === to[1]);
    const move = idle ? [0, 0] : [(to[0] - from[0]) / dt, (to[1] - from[1]) / dt], fast = Math.hypot(...move), ease = Math.min(1, 1500 / (fast || 1));
    gl.disable(gl.BLEND);
    draw('spring', field[1], 0, { box, dt, shift, from: from || [0, 0], to: to || [0, 0], move: move.map(v => v * ease), burst, size: idle ? 0 : burst ? 70 : 34 + Math.min(26, fast * .02) });
    field.reverse(); been = hand; burst = 0;
    const words = new Float32Array(40), y0 = page.getBoundingClientRect().top + top; let n = 0;
    for (const e of text) { const r = e.getBoundingClientRect(); if (n < 10 && r.width && r.bottom > 0 && r.top < innerHeight) words.set([r.left, r.top - y0, r.right, r.bottom - y0], 4 * n++); }
    const look = { box, sheet: [W, tall], top, scale, words, head: Math.max(page.head || 0, list.offsetTop), foot: end.offsetTop };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    draw('bend', null, 0, look);
    draw('grain', null, Math.floor(Math.floor(W) / STEP) * Math.floor(H / STEP), look);
    if (now - alive < 3500) frame = requestAnimationFrame(tick); else stop(); // all of it is back in place by now
  }

  let wait;
  const again = () => { clearTimeout(wait); wait = setTimeout(make, W ? 350 : 2000); }; // the first time, after MRT has gathered: it takes a fifth of a second
  new ResizeObserver(() => { if (page.clientWidth !== W || page.offsetHeight !== tall) again(); }).observe(page);
  canvas.addEventListener('webglcontextlost', () => { ready = false; stop(); canvas.remove(); });
  addEventListener('pointermove', e => { if (e.pointerType !== 'touch') touch(e.clientX, e.clientY); }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { hand = been = null; });
  addEventListener('pointerdown', e => { if (e.pointerType !== 'touch' && !e.button && !e.target.closest('a, button, .rail')) { been = null; touch(e.clientX, e.clientY, 420); } });
  addEventListener('click', e => { if (e.pointerType === 'touch' && !e.target.closest('a, button, .rail')) { been = null; touch(e.clientX, e.clientY, 520); } });
  addEventListener('scroll', () => { if (finger && frame) stop(); }, { passive: true });
})();
