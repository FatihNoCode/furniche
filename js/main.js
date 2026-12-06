import * as THREE from 'three';
import { RoomEnvironment } from 'three';
import * as F from './furniture.js';
import * as T from './textures.js';
import { renderShots } from './studio.js';
import { PRODUCTS, CATEGORIES, LIBRARY, BASE_PRICE, byId, eur } from './data.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t) => 1 - (1 - t) ** 3;
const lerp = (a, b, t) => a + (b - a) * t;
const nextFrame = () => new Promise(requestAnimationFrame);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rad = THREE.MathUtils.degToRad;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const images = {}; // product id -> [angle A, angle B] object URLs, filled by the studio renders

/* ------------------------------------------------------------------ toast */
const toastEl = $('#toast');
let toastTimer;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 3400);
}
const TOASTS = {
  checkout: 'This is a concept site, so checkout is not connected.',
  booking: 'Concept site: appointment booking is not connected.',
  swatches: 'Concept site: swatch orders are not connected.',
  product: 'Product pages are not part of this concept yet.',
};

/* ------------------------------------------------------------------ bag */
const drawer = {
  el: $('#drawer'), scrim: $('#scrim'), last: null,
  open() {
    this.last = document.activeElement;
    this.el.classList.add('is-open'); this.scrim.classList.add('is-open');
    this.el.setAttribute('aria-hidden', 'false');
    $('#drawerClose').focus({ preventScroll: true });
  },
  close() {
    this.el.classList.remove('is-open'); this.scrim.classList.remove('is-open');
    this.el.setAttribute('aria-hidden', 'true');
    this.last?.focus?.({ preventScroll: true });
  },
};

const bag = {
  items: [],
  load() { try { this.items = JSON.parse(localStorage.getItem('furniche-bag') || '[]'); } catch { this.items = []; } },
  save() { try { localStorage.setItem('furniche-bag', JSON.stringify(this.items)); } catch { /* storage unavailable */ } },
  add(item) {
    this.items.push({ ...item, key: String(Date.now() + Math.random()) });
    this.save(); this.render(true); drawer.open();
  },
  remove(key) { this.items = this.items.filter((i) => i.key !== key); this.save(); this.render(); },
  render(bump) {
    const total = this.items.reduce((s, i) => s + Number(i.price || 0), 0);
    $('#bagList').innerHTML = this.items.map((i) => {
      const img = images[i.id]?.[0];
      return `<li>${img ? `<img src="${img}" alt="">` : '<span class="ph"></span>'}
        <strong>${esc(i.name)}</strong><span class="num">${esc(eur(Number(i.price)))}</span>
        <p>${esc(i.detail || '')}</p><button data-remove="${esc(i.key)}">Remove</button></li>`;
    }).join('');
    $('#bagEmpty').hidden = this.items.length > 0;
    $('#bagTotal').textContent = eur(total);
    const count = $('#bagCount');
    count.textContent = this.items.length;
    if (bump) { count.classList.add('is-bump'); setTimeout(() => count.classList.remove('is-bump'), 300); }
  },
};

/* ------------------------------------------------------------------ loader */
const loader = {
  set(p, label) { $('#loaderBar').style.transform = `scaleX(${p})`; if (label) $('#loaderTxt').textContent = label; },
  done() { $('#loader').classList.add('is-done'); },
};

/* ------------------------------------------------------------------ the 3D stage */
function initStage(M) {
  const canvas = $('#gl'), pin = $('#pin'), stage = $('#aura');
  let dirty = true;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch { return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  // Three showroom moods. The CSS vars for the alcove change alongside them (see style.css).
  const MOODS = {
    morning: { key: '#ffe6c4', ki: 2.1, kp: [3.4, 3.2, 2.0], rim: '#d6e4ff', ri: 0.7, env: 0.62, hemi: '#eaf1ff', hi: 0.4 },
    noon:    { key: '#fff3e4', ki: 2.4, kp: [2.2, 4.4, 2.6], rim: '#ffffff', ri: 0.9, env: 0.55, hemi: '#ffffff', hi: 0.35 },
    dusk:    { key: '#ffb573', ki: 1.95, kp: [-2.8, 2.0, 2.9], rim: '#8ea6cc', ri: 1.05, env: 0.34, hemi: '#9fb0cc', hi: 0.3 },
  };

  const key = new THREE.DirectionalLight('#fff3e4', 2.4);
  key.position.set(2.2, 4.4, 2.6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -1.2, right: 1.2, top: 1.2, bottom: -1.2, near: 1, far: 12 });
  key.shadow.bias = -0.0003; key.shadow.normalBias = 0.015; key.shadow.radius = 5;
  const rim = new THREE.DirectionalLight('#ffffff', 0.9); rim.position.set(-3, 2.4, -3.2);
  const hemi = new THREE.HemisphereLight('#ffffff', '#cfc6b8', 0.35);
  scene.add(key, rim, hemi);

  // Moods cross-fade over ~0.8s in the frame loop.
  const kc = new THREE.Color(), rc = new THREE.Color(), hc = new THREE.Color();
  let moodFrom = MOODS.noon, moodTo = MOODS.noon, moodT = 1;
  const applyMood = (t) => {
    const a = moodFrom, b = moodTo, e = easeIO(clamp(t));
    key.color.copy(kc.set(a.key)).lerp(new THREE.Color(b.key), e);
    key.intensity = lerp(a.ki, b.ki, e);
    key.position.set(...a.kp.map((v, i) => lerp(v, b.kp[i], e)));
    rim.color.copy(rc.set(a.rim)).lerp(new THREE.Color(b.rim), e);
    rim.intensity = lerp(a.ri, b.ri, e);
    hemi.color.copy(hc.set(a.hemi)).lerp(new THREE.Color(b.hemi), e);
    hemi.intensity = lerp(a.hi, b.hi, e);
    scene.environmentIntensity = lerp(a.env, b.env, e);
    dirty = true;
  };
  const setMood = (name, instant) => {
    if (!MOODS[name]) return;
    moodFrom = moodTo === MOODS[name] ? moodFrom : moodTo;
    moodTo = MOODS[name];
    moodT = instant || reduced.matches ? 1 : 0;
    applyMood(moodT);
    document.documentElement.dataset.light = name;
    $$('#light button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.light === name));
    try { localStorage.setItem('furniche-light', name); } catch { /* storage unavailable */ }
  };
  $('#light').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) setMood(b.dataset.light);
  });
  let savedMood = 'noon';
  try { savedMood = localStorage.getItem('furniche-light') || 'noon'; } catch { /* storage unavailable */ }
  setMood(MOODS[savedMood] ? savedMood : 'noon', true);

  // plinth and floor
  const plinthMat = new THREE.MeshStandardMaterial({ roughness: 0.92 });
  const plinth = new THREE.Mesh(new THREE.LatheGeometry(
    [[0.0005, -0.07], [0.765, -0.07], [0.78, -0.064], [0.78, -0.008], [0.773, 0], [0.0005, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 160), plinthMat);
  plinth.receiveShadow = true; plinth.castShadow = true;
  scene.add(plinth, F.contactShadow(M, 2.3, 2.3, -0.069));

  const chair = F.buildChair(M);
  scene.add(chair, F.contactShadow(M, 1.05, 1.05, 0.0015));
  scene.updateMatrixWorld(true);

  // real dimensions, measured from the model
  const box = new THREE.Box3().setFromObject(chair, true);
  const seatTop = new THREE.Box3().setFromObject(chair.getObjectByName('seat'), true).max.y;
  const cm = (m) => Math.round(m * 100);
  const D = { w: cm(box.max.x - box.min.x), d: cm(box.max.z - box.min.z), h: cm(box.max.y), s: cm(seatTop) };

  // Centimetres or inches, for the specs and the measured drawing alike.
  let unit = 'cm';
  try { unit = localStorage.getItem('furniche-unit') === 'in' ? 'in' : 'cm'; } catch { /* storage unavailable */ }
  const len = (n) => (unit === 'cm' ? `${n} cm` : `${(Math.round((n / 2.54) * 2) / 2).toFixed(1).replace('.0', '')}\u2033`);
  const writeSpecs = () => {
    $('#dimW').textContent = len(D.w); $('#dimD').textContent = len(D.d);
    $('#dimH').textContent = len(D.h); $('#dimS').textContent = len(D.s);
    $('#dimWt').textContent = unit === 'cm' ? '16 kg' : '35 lb';
    $$('.units button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.unit === unit));
  };
  writeSpecs();
  $('.units').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.dataset.unit === unit) return;
    unit = b.dataset.unit;
    try { localStorage.setItem('furniche-unit', unit); } catch { /* storage unavailable */ }
    writeSpecs();
    dirty = true;
  });

  const A = (n) => chair.getObjectByName(n).getWorldPosition(new THREE.Vector3());
  const C0 = new THREE.Vector3(0, 0.4, 0);
  // Camera keyframes: azimuth/elevation in degrees, distance in metres, ox = horizontal frame offset.
  // Azimuth climbs from -28° to 333°: one full lap around the chair.
  const KEYS = [
    { label: 'Overview', az: -28, el: 9, r: 3.0, t: C0, ox: 0.2 },
    { label: 'Bouclé', az: 14, el: 34, r: 1.5, t: A('a-seat'), ox: 0.2, hot: 'Wool bouclé' },
    { label: 'Walnut', az: 64, el: 20, r: 1.0, t: A('a-arm'), ox: 0.2, hot: 'Black walnut' },
    { label: 'Shell', az: 160, el: 14, r: 1.6, t: A('a-shell'), ox: -0.2, hot: 'Moulded shell' },
    { label: 'Details', az: 222, el: 7, r: 0.9, t: A('a-foot').add(new THREE.Vector3(0, 0.04, 0)), ox: 0.2, hot: 'Solid brass sabot', anchor: A('a-foot') },
    { label: 'Size', az: 270, el: 1, r: 2.9, t: new THREE.Vector3(0, 0.44, 0), ox: 0.17 },
    { label: 'Configure', az: 333, el: 11, r: 3.05, t: C0, ox: -0.19, oy: 0.25 },
  ];
  KEYS.forEach((k) => { k.anchor = k.anchor || k.t; });
  const N = KEYS.length;
  const camera = new THREE.PerspectiveCamera(28, 1, 0.03, 60);

  // overlays
  const chapters = $$('.ch', pin).sort((a, b) => a.dataset.ch - b.dataset.ch);
  const hotsEl = $('#hots');
  KEYS.forEach((k, i) => {
    if (!k.hot) return;
    const el = document.createElement('div');
    el.className = 'hot';
    el.innerHTML = `<i></i><span>${esc(k.hot)}</span>`;
    hotsEl.append(el); k.hotEl = el; k.i = i;
  });
  const rail = $('#rail');
  rail.innerHTML = KEYS.map((k, i) => `<li><button data-goto="${i}" aria-label="Go to ${esc(k.label)}"><span>${esc(k.label)}</span><i></i></button></li>`).join('');
  const railBtns = $$('button', rail);
  // Arrow keys walk the tour chapter by chapter once the rail has focus.
  rail.addEventListener('keydown', (e) => {
    const i = railBtns.indexOf(e.target.closest('button'));
    if (i < 0) return;
    const j = { ArrowUp: i - 1, ArrowLeft: i - 1, ArrowDown: i + 1, ArrowRight: i + 1, Home: 0, End: N - 1 }[e.key];
    if (j == null) return;
    e.preventDefault();
    const n = clamp(j, 0, N - 1);
    railBtns[n].focus({ preventScroll: true });
    goto(n);
  });
  const dimsSvg = $('#dims'), arch = $('#arch'), hint = $('#hint'), navProg = $('#navProgress');

  // theme: the plinth takes its colour from CSS
  const probe = document.createElement('i');
  probe.style.cssText = 'position:absolute;width:0;height:0;color:var(--plinth)';
  document.body.append(probe);
  const syncTheme = () => { plinthMat.color.setStyle(getComputedStyle(probe).color); dirty = true; };
  syncTheme();
  new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncTheme);

  let W = 1, H = 1, portrait = false;
  const resize = () => {
    W = pin.clientWidth; H = pin.clientHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    portrait = W <= 760 || W / H < 0.9;
    dimsSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    dirty = true;
  };
  const resizeObs = new ResizeObserver(resize);
  resizeObs.observe(pin);
  resize();

  let visible = true;
  const visObs = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
  visObs.observe(stage);

  // scroll -> target chapter position (0..N-1)
  let target = 0, cur = 0;
  const measure = () => {
    const total = stage.offsetHeight - pin.offsetHeight;
    target = clamp(-stage.getBoundingClientRect().top / total) * (N - 1);
  };
  const goto = (i) => {
    const total = stage.offsetHeight - pin.offsetHeight;
    scrollTo({ top: stage.offsetTop + (i / (N - 1)) * total + 2, behavior: reduced.matches ? 'auto' : 'smooth' });
  };

  // drag to turn, in the configurator
  let drag = null, userYaw = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (!pin.classList.contains('is-cfg')) return;
    drag = { x: e.clientX, yaw: userYaw };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => { if (drag) userYaw = drag.yaw - (e.clientX - drag.x) * 0.4; });
  const endDrag = () => { drag = null; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  const keyR = (k) => {
    const f = portrait ? Math.max(1, 0.95 / camera.aspect) ** 0.8 : camera.aspect < 1.3 ? 1.12 : 1;
    return k.r * (1 + (f - 1) * Math.min(1, k.r / 2.2));
  };
  let introT = reduced.matches ? 1 : 0, started = false;
  const tgt = new THREE.Vector3(), dir = new THREE.Vector3(), v = new THREE.Vector3();
  function pose(seg) {
    const i = Math.min(N - 2, Math.floor(seg)), t = seg - i;
    const e = easeIO(clamp((t - 0.14) / 0.72));
    const a = KEYS[i], b = KEYS[i + 1], it = 1 - easeOut(introT);
    return {
      az: lerp(a.az, b.az, e) + userYaw - it * 42,
      el: lerp(a.el, b.el, e) + it * 8,
      r: Math.exp(lerp(Math.log(keyR(a)), Math.log(keyR(b)), e)) * (1 + it * 0.7),
      t: tgt.lerpVectors(a.t, b.t, e),
      ox: portrait ? 0 : lerp(a.ox, b.ox, e),
      oy: portrait ? lerp(a.oy ?? 0.18, b.oy ?? 0.18, e) : 0,
    };
  }
  function applyPose(p) {
    dir.set(Math.sin(rad(p.az)) * Math.cos(rad(p.el)), Math.sin(rad(p.el)), Math.cos(rad(p.az)) * Math.cos(rad(p.el)));
    camera.position.copy(p.t).addScaledVector(dir, p.r);
    camera.lookAt(p.t);
    camera.setViewOffset(W, H, -p.ox * W, p.oy * H, W, H);
    camera.updateMatrixWorld();
  }
  const screen = (p) => { v.copy(p).project(camera); return [(v.x + 1) * 0.5 * W, (1 - v.y) * 0.5 * H]; };

  function drawDims(o) {
    dimsSvg.style.opacity = o.toFixed(3);
    if (o < 0.01) return;
    const P = (y, z) => screen(new THREE.Vector3(0, y, z));
    const zb = box.min.z, zf = box.max.z, top = box.max.y, s = seatTop;
    const seg = ([x1, y1], [x2, y2], cls = '') => `<line class="${cls}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
    const ticks = (a, b) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * 5, ny = (dx / l) * 5;
      return [a, b].map(([x, y]) => seg([x - nx, y - ny], [x + nx, y + ny])).join('');
    };
    // Vertical labels sit beside their line; on narrow screens they turn to run along it.
    const vLabel = (a, b, side, txt) => {
      const x = a[0] + side * (portrait ? 14 : 12), y = (a[1] + b[1]) / 2;
      return portrait
        ? `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" transform="rotate(-90 ${x.toFixed(1)} ${y.toFixed(1)})">${txt}</text>`
        : `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${side < 0 ? 'end' : 'start'}" dominant-baseline="middle">${txt}</text>`;
    };
    const dTop = top + 0.08, zH = zb - 0.1, zS = zf + 0.1;
    const d1 = P(dTop, zb), d2 = P(dTop, zf), h1 = P(0, zH), h2 = P(top, zH), s1 = P(0, zS), s2 = P(s, zS);
    dimsSvg.innerHTML =
      seg(P(top, zb), P(dTop + 0.02, zb), 'ext') + seg(P(top - 0.25, zf), P(dTop + 0.02, zf), 'ext') +
      seg(P(0, zb), P(0, zH - 0.02), 'ext') + seg(P(top, zb + 0.06), P(top, zH - 0.02), 'ext') +
      seg(P(s, zf - 0.08), P(s, zS + 0.02), 'ext') +
      seg(d1, d2) + ticks(d1, d2) + seg(h1, h2) + ticks(h1, h2) + seg(s1, s2) + ticks(s1, s2) +
      `<text x="${((d1[0] + d2[0]) / 2).toFixed(1)}" y="${(d1[1] - 12).toFixed(1)}" text-anchor="middle">Depth ${len(D.d)}</text>` +
      vLabel(h1, h2, portrait ? 1 : -1, `Height ${len(D.h)}`) + vLabel(s1, s2, 1, `Seat ${len(D.s)}`);
  }

  let railIdx = -1;
  function overlays() {
    const intro = smooth(0, 0.7, introT);
    chapters.forEach((el, j) => {
      const d = cur - j;
      let o = 1 - smooth(0.13, 0.34, Math.abs(d));
      let shift = d * -36;
      if (j === 0) { o *= intro; shift += (1 - easeOut(introT)) * 40; }
      el.style.opacity = o.toFixed(3);
      el.style.transform = portrait ? `translateY(${shift.toFixed(1)}px)` : `translateY(calc(-50% + ${shift.toFixed(1)}px))`;
      el.classList.toggle('is-live', o > 0.6);
      if (j === 0 || j === N - 1) el.inert = o < 0.05;
    });
    for (const k of KEYS) {
      if (!k.hotEl) continue;
      const o = (1 - smooth(0.05, 0.22, Math.abs(cur - k.i))) * (portrait && k.i === 0 ? 0 : 1);
      const [x, y] = screen(k.anchor);
      k.hotEl.style.opacity = o.toFixed(3);
      k.hotEl.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      k.hotEl.style.flexDirection = x > W * 0.72 ? 'row-reverse' : 'row';
    }
    drawDims(1 - smooth(0.1, 0.3, Math.abs(cur - 5)));
    arch.style.opacity = ((1 - smooth(0.05, 0.45, cur)) * intro).toFixed(3);
    hint.style.opacity = ((1 - smooth(0.02, 0.2, cur)) * intro).toFixed(3);
    navProg.style.transform = `scaleX(${(cur / (N - 1)).toFixed(4)})`;
    pin.classList.toggle('is-cfg', cur > N - 1.35);
    const idx = Math.round(cur);
    if (idx !== railIdx) {
      railIdx = idx;
      railBtns.forEach((b, i) => (i === idx ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
    }
  }

  let last = performance.now(), sig = '';
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (visible) {
      measure();
      if (reduced.matches) cur = Math.round(target);
      else { cur += (target - cur) * (1 - Math.exp(-dt * 4.5)); if (Math.abs(target - cur) < 0.0004) cur = target; }
      if (started && introT < 1) introT = Math.min(1, introT + dt / 2.2);
      if (moodT < 1) { moodT = Math.min(1, moodT + dt / 0.8); applyMood(moodT); }
      if (!drag && cur < N - 1.35) userYaw *= Math.exp(-dt * 3);
      const p = pose(cur);
      const s = `${p.az.toFixed(3)}|${p.el.toFixed(3)}|${p.r.toFixed(4)}|${p.t.x.toFixed(4)}|${p.t.y.toFixed(4)}|${p.t.z.toFixed(4)}|${p.ox.toFixed(4)}|${p.oy.toFixed(4)}|${W}x${H}`;
      if (s !== sig || dirty) {
        applyPose(p);
        renderer.render(scene, camera);
        overlays();
        sig = s; dirty = false;
      }
    }
    requestAnimationFrame(frame);
  }

  return {
    goto,
    invalidate() { dirty = true; },
    warm() { measure(); cur = target; applyPose(pose(cur)); renderer.compile(scene, camera); renderer.render(scene, camera); overlays(); },
    start() { started = true; requestAnimationFrame(frame); },
  };
}

/* ------------------------------------------------------------------ interface */
function buildCollection() {
  $('#filters').innerHTML = CATEGORIES.map(([k, l], i) => `<button type="button" data-cat="${k}" aria-pressed="${i === 0}">${l}</button>`).join('');
  $('#grid').innerHTML = PRODUCTS.map((p) => `
    <article class="card" data-cat="${p.cat}" data-id="${p.id}">
      <div class="card__media">
        <img class="a" alt="${esc(p.name)}" decoding="async"><img class="b" alt="" aria-hidden="true" decoding="async">
        ${p.tag ? `<span class="card__tag">${p.tag}</span>` : ''}
        <button class="card__add" type="button" data-add="${p.id}" aria-label="Add ${esc(p.name)} to bag"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
      </div>
      <div class="card__meta">
        <h3>${esc(p.name)}</h3>
        <span class="card__price num">${p.id === 'aura' ? 'From ' : ''}${eur(p.price)}</span>
        <p>${esc(p.mat)}</p>
        <div class="dots" aria-label="${p.dots.length} finishes">${p.dots.map((c) => `<i style="background:${c}"></i>`).join('')}</div>
      </div>
    </article>`).join('');

  $('#filters').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $$('#filters button').forEach((x) => x.setAttribute('aria-pressed', x === b));
    $$('#grid .card').forEach((c, i) => {
      const show = b.dataset.cat === 'all' || c.dataset.cat === b.dataset.cat;
      if (show && c.hidden) {
        c.hidden = false; c.classList.add('is-entering');
        setTimeout(() => c.classList.remove('is-entering'), 30 + i * 40);
      } else if (!show) c.hidden = true;
    });
  });
}

const ROOM_IDS = ['mira', 'plinth', 'aura', 'orb', 'halo', 'lune'];
function buildRoomList() {
  const items = ROOM_IDS.map(byId);
  $('#roomList').innerHTML = items.map((p) => `<li><span>${esc(p.name)}</span><span class="num">${eur(p.price)}</span></li>`).join('');
  $('#roomTotal').textContent = eur(items.reduce((s, p) => s + p.price, 0));
  $('#roomAdd').addEventListener('click', () => {
    for (const p of items) bag.items.push({ id: p.id, name: p.name, detail: p.mat, price: p.price, key: String(Math.random()) });
    bag.save(); bag.render(true); drawer.open();
  });
}

function fillRoom(room) {
  const img = $('#roomImg');
  img.onload = () => img.classList.add('is-ready');
  img.src = room.url;
  $('#roomHots').innerHTML = room.hotspots.map((h) => {
    const p = byId(h.id);
    return `<div class="rhot${h.y < 34 ? ' is-low' : ''}" style="left:${h.x.toFixed(2)}%;top:${h.y.toFixed(2)}%">
      <button type="button" aria-expanded="false" aria-label="${esc(p.name)}, ${eur(p.price)}"><i aria-hidden="true">+</i></button>
      <div class="rhot__card"><strong>${esc(p.name)}</strong><p>${esc(p.mat)}</p>
      <div><span class="num">${eur(p.price)}</span><button class="btn" type="button" data-add="${p.id}">Add to bag</button></div></div></div>`;
  }).join('');
}

function buildMaterials(C) {
  const sw = {
    walnut: T.swatch(C.wood.walnut, { size: 300, scale: 0.55 }),
    oak: T.swatch(C.wood.oak, { size: 300, scale: 0.55 }),
    ash: T.swatch(C.wood.ash, { size: 300, scale: 0.55 }),
    boucle: T.swatch(C.boucleColor, { size: 300, tint: '#e6dfd3', blend: 'multiply', scale: 0.9 }),
    velvet: T.swatch(C.velvet, { size: 300, tint: F.FABRICS.moss.hex, blend: 'soft-light' }),
    leather: T.swatch(C.leather, { size: 300, tint: F.FABRICS.cognac.hex, blend: 'soft-light', scale: 1.5 }),
    travertine: T.swatch(C.travertine, { size: 300, scale: 0.8 }),
    brass: T.brassSwatch(300),
  };
  $('#mats').innerHTML = LIBRARY.map((m) => `<li><div style="--sw:url(${sw[m.swatch]})" role="img" aria-label="${esc(m.name)} sample"></div><h3>${esc(m.name)}</h3><p>${esc(m.note)}</p></li>`).join('');
}

function buildConfigurator(C, M, stage) {
  // The last finish someone chose is remembered on their own device.
  const state = { fabric: 'ivory', wood: 'walnut' };
  try {
    const saved = JSON.parse(localStorage.getItem('furniche-finish') || 'null');
    if (saved && F.FABRICS[saved.fabric] && F.WOODS[saved.wood]) Object.assign(state, saved);
  } catch { /* storage unavailable */ }
  const fabricSw = (f) => f.kind === 'boucle'
    ? T.swatch(C.boucleColor, { size: 96, tint: f.hex, blend: 'multiply', scale: 0.6 })
    : T.swatch(f.kind === 'velvet' ? C.velvet : C.leather, { size: 96, tint: f.hex, blend: 'soft-light' });
  $('#fabricOpts').innerHTML = Object.entries(F.FABRICS).map(([k, f]) => `
    <input type="radio" name="fabric" id="fab-${k}" value="${k}"${k === state.fabric ? ' checked' : ''}>
    <label for="fab-${k}" style="--sw:url(${fabricSw(f)})" title="${esc(f.name)}"><span class="vh">${esc(f.name)}</span></label>`).join('');
  $('#woodOpts').innerHTML = Object.entries(F.WOODS).map(([k, w]) => `
    <input type="radio" name="wood" id="wood-${k}" value="${k}"${k === state.wood ? ' checked' : ''}>
    <label for="wood-${k}" style="--sw:url(${T.swatch(C.wood[k], { size: 96, scale: 0.3 })})" title="${esc(w.name)}"><span class="vh">${esc(w.name)}</span></label>`).join('');

  const delta = (n) => (n ? ` · ${n > 0 ? '+' : '−'}${eur(Math.abs(n))}` : '');
  const price = () => BASE_PRICE + F.FABRICS[state.fabric].price + F.WOODS[state.wood].price;
  const update = () => {
    const f = F.FABRICS[state.fabric], w = F.WOODS[state.wood];
    $('#fabricName').textContent = f.name + delta(f.price);
    $('#woodName').textContent = w.name + delta(w.price);
    $('#cfgPrice').textContent = eur(price());
  };
  if (state.fabric !== 'ivory') F.applyFabric(M, M.fabric, state.fabric);
  if (state.wood !== 'walnut') F.applyWood(M, M.wood, state.wood);

  $('.cfg').addEventListener('change', (e) => {
    if (e.target.name === 'fabric') { state.fabric = e.target.value; F.applyFabric(M, M.fabric, state.fabric); }
    if (e.target.name === 'wood') { state.wood = e.target.value; F.applyWood(M, M.wood, state.wood); }
    update();
    try { localStorage.setItem('furniche-finish', JSON.stringify(state)); } catch { /* storage unavailable */ }
    stage?.invalidate();
  });
  $('#addAura').addEventListener('click', () => bag.add({
    id: 'aura', name: 'Aura lounge chair', price: price(),
    detail: `${F.FABRICS[state.fabric].name}, ${F.WOODS[state.wood].name.toLowerCase()} frame`,
  }));
  update();
}

/* Theme: follow the system, or pin light or dark. The plinth colour follows via CSS (see initStage). */
const THEME_ICONS = {
  auto: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5"/><path d="M12 2v2M12 20v2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M18.4 5.6l1.4-1.4M4.2 19.8l1.4-1.4"/><path d="M12 7v10a5 5 0 0 0 0-10z" fill="currentColor" stroke="none"/></svg>',
  light: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5"/><path d="M12 2v2M12 20v2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M18.4 5.6l1.4-1.4M4.2 19.8l1.4-1.4"/></svg>',
  dark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>',
};
function bindTheme() {
  const btn = $('#themeBtn');
  if (!btn) return;
  const order = ['auto', 'light', 'dark'];
  const labels = { auto: 'follow system', light: 'light', dark: 'dark' };
  let mode = 'auto';
  try { const v = localStorage.getItem('furniche-theme'); if (order.includes(v)) mode = v; } catch { /* storage unavailable */ }
  const paint = () => {
    if (mode === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = mode;
    btn.innerHTML = THEME_ICONS[mode];
    btn.setAttribute('aria-label', `Colour theme: ${labels[mode]}`);
  };
  paint();
  btn.addEventListener('click', () => {
    mode = order[(order.indexOf(mode) + 1) % order.length];
    try { localStorage.setItem('furniche-theme', mode); } catch { /* storage unavailable */ }
    paint();
    toast(`Theme: ${labels[mode]}`);
  });
}

function bindChrome(stage) {
  const nav = $('#nav'), stageEl = $('#aura'), menu = $('#mnav'), menuBtn = $('#menuBtn');
  let lastY = scrollY;
  const onScroll = () => {
    const y = scrollY;
    nav.classList.toggle('is-solid', y > stageEl.offsetTop + stageEl.offsetHeight - 80);
    if (!menu.classList.contains('is-open')) {
      if (y > lastY + 6 && y > 300) nav.classList.add('is-hidden');
      else if (y < lastY - 6) nav.classList.remove('is-hidden');
    }
    lastY = y;
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const setMenu = (open) => { menu.classList.toggle('is-open', open); menuBtn.setAttribute('aria-expanded', open); menuBtn.textContent = open ? 'Close' : 'Menu'; };
  menuBtn.addEventListener('click', () => setMenu(!menu.classList.contains('is-open')));
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });

  $('#bagBtn').addEventListener('click', () => drawer.open());
  $('#drawerClose').addEventListener('click', () => drawer.close());
  $('#scrim').addEventListener('click', () => drawer.close());
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    drawer.close(); setMenu(false);
    $$('.rhot.is-open').forEach((h) => h.classList.remove('is-open'));
  });

  document.addEventListener('click', (e) => {
    const t = e.target;
    const go = t.closest('[data-goto]');
    if (go) { e.preventDefault(); stage ? stage.goto(Number(go.dataset.goto)) : $('#collection').scrollIntoView(); return; }
    const add = t.closest('[data-add]');
    if (add) {
      const p = byId(add.dataset.add);
      bag.add({ id: p.id, name: p.name, detail: p.mat, price: p.price });
      return;
    }
    const rm = t.closest('[data-remove]');
    if (rm) { bag.remove(rm.dataset.remove); return; }
    const ts = t.closest('[data-toast]');
    if (ts) { toast(TOASTS[ts.dataset.toast]); return; }
    const hot = t.closest('.rhot > button');
    $$('.rhot.is-open').forEach((h) => { if (!hot || h !== hot.parentElement) { h.classList.remove('is-open'); h.firstElementChild.setAttribute('aria-expanded', 'false'); } });
    if (hot) {
      const open = hot.parentElement.classList.toggle('is-open');
      hot.setAttribute('aria-expanded', open);
      return;
    }
    const card = t.closest('.card');
    if (card) card.dataset.id === 'aura' ? stage?.goto(6) : toast(TOASTS.product);
  });

  $('#newsForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#email'), msg = $('#newsMsg');
    const ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.value.trim());
    msg.classList.toggle('is-error', !ok);
    msg.textContent = ok ? 'Thank you. (Concept site: no address was stored or sent.)' : 'Please enter a valid email address.';
    if (ok) input.value = '';
  });
}

function onShot(kind, id, data) {
  if (kind === 'product') {
    images[id] = data;
    const card = $(`.card[data-id="${id}"]`);
    const [a, b] = $$('img', card);
    a.onload = () => a.parentElement.classList.add('is-ready');
    a.src = data[0]; b.src = data[1];
    bag.render();
  }
  if (kind === 'room') fillRoom(data);
  if (kind === 'atelier') {
    const img = $('#atelierImg');
    img.onload = () => img.classList.add('is-ready');
    img.src = data;
  }
}

/* ------------------------------------------------------------------ boot */
async function boot() {
  bag.load(); bag.render();
  buildCollection();
  buildRoomList();
  loader.set(0.08, 'Drawing timber and bouclé');
  await nextFrame(); await nextFrame();
  const C = F.makeTextures();
  loader.set(0.55, 'Building the chair');
  await nextFrame();
  buildMaterials(C);
  const M = F.createMaterials(C);
  const stage = initStage(M);
  if (!stage) document.documentElement.classList.add('no-gl');
  buildConfigurator(C, M, stage);
  bindChrome(stage);
  bindTheme();
  loader.set(0.85, 'Lighting the showroom');
  await nextFrame();
  stage?.warm();
  loader.set(1, 'Welcome');
  await nextFrame();
  loader.done();
  stage?.start();
  // Product photography is rendered after the page is usable.
  await renderShots(F.createMaterials(C), C, onShot);
}

boot().catch((err) => {
  console.error(err);
  document.documentElement.classList.add('no-gl');
  loader.done();
});
