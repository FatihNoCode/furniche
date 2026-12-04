// Procedural textures. Everything is drawn into canvases at load time,
// so the site ships no photography or texture files.

const TAU = Math.PI * 2;

export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// Tileable value-noise fBm. fx / fy are integer frequencies, so the result wraps at u, v = 0..1.
export function noise2(seed = 1) {
  const r = rng(seed), N = 512, g = new Float32Array(N * N);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const s = (t) => t * t * (3 - 2 * t);
  const cell = (x, y, px, py, o) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const u = s(x - xi), v = s(y - yi);
    const x0 = ((xi % px) + px) % px, y0 = ((yi % py) + py) % py;
    const x1 = (x0 + 1) % px, y1 = (y0 + 1) % py;
    const ox = o * 97, oy = o * 61;
    const idx = (x, y) => ((y + oy) % N) * N + ((x + ox) % N);
    const a = g[idx(x0, y0)], b = g[idx(x1, y0)], c = g[idx(x0, y1)], d = g[idx(x1, y1)];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return (u, v, fx, fy, oct = 1) => {
    let sum = 0, amp = 1, norm = 0, f = 1;
    for (let o = 0; o < oct; o++) {
      sum += amp * cell(u * fx * f, v * fy * f, fx * f, fy * f, o);
      norm += amp; amp *= 0.5; f *= 2;
    }
    return sum / norm;
  };
}

const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const makeCanvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

// Paint a canvas pixel by pixel. fn(u, v) returns a 0..1 mix between colours A and B.
function paint(W, H, A, B, fn) {
  const c = makeCanvas(W, H), ctx = c.getContext('2d'), img = ctx.createImageData(W, H), d = img.data;
  const a = hex(A), b = hex(B);
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const t = clamp01(fn(x / W, v)), i = (y * W + x) * 4;
      d[i] = a[0] + (b[0] - a[0]) * t;
      d[i + 1] = a[1] + (b[1] - a[1]) * t;
      d[i + 2] = a[2] + (b[2] - a[2]) * t;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// Long-grain timber. The texture is 1:2, grain running along v.
export function wood({ light, dark, seed = 1, rings = 6, figure = 2.4 }) {
  const n = noise2(seed);
  return paint(512, 1024, light, dark, (u, v) => {
    const warp = n(u, v, 3, 2, 3);
    const ring = 0.5 + 0.5 * Math.sin((u * rings + warp * figure) * TAU);
    const fibre = n(u, v, 128, 3, 2);
    const pore = n(u, v, 256, 48, 1);
    return ring ** 3 * 0.5 + fibre * 0.5 + (pore > 0.8 ? 0.18 : 0) - 0.08;
  });
}

// Oak floorboards: wood plus plank seams and per-board tone.
export function planks(opts) {
  const c = wood(opts), ctx = c.getContext('2d'), r = rng(opts.seed + 9);
  const cols = 4, W = c.width, H = c.height, bw = W / cols;
  for (let i = 0; i < cols; i++) {
    const off = r() * H;
    ctx.fillStyle = `rgba(${r() > 0.5 ? '255,245,230' : '60,40,20'},${0.04 + r() * 0.06})`;
    ctx.fillRect(i * bw, 0, bw, H);
    ctx.fillStyle = 'rgba(40,28,18,0.55)';
    ctx.fillRect(i * bw, 0, 1.5, H);
    for (const y of [off % H, (off + H / 2) % H]) ctx.fillRect(i * bw, y, bw, 1.5);
  }
  return c;
}

// Bouclé: thousands of small open loops. Same seed gives the same loops,
// so the colour map and the bump map line up.
export function loops({ S = 512, count = 5600, seed = 3, bg = 128, lo = 70, hi = 240, rMin = 2.2, rMax = 4.6, width = 1.7 }) {
  const c = makeCanvas(S), ctx = c.getContext('2d'), r = rng(seed);
  ctx.fillStyle = `rgb(${bg},${bg},${bg})`;
  ctx.fillRect(0, 0, S, S);
  ctx.lineCap = 'round';
  for (let k = 0; k < count; k++) {
    const x = r() * S, y = r() * S, rad = rMin + r() * (rMax - rMin);
    const a0 = r() * TAU, sweep = Math.PI * (1.1 + r() * 0.8), g = (lo + r() * (hi - lo)) | 0;
    ctx.strokeStyle = `rgb(${g},${g},${g})`;
    ctx.lineWidth = width * (0.7 + r() * 0.6);
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const X = x + ox, Y = y + oy;
      if (X < -8 || X > S + 8 || Y < -8 || Y > S + 8) continue;
      ctx.beginPath(); ctx.arc(X, Y, rad, a0, a0 + sweep); ctx.stroke();
    }
  }
  return c;
}

export function velvet(seed = 5) {
  const n = noise2(seed);
  return paint(512, 512, '#6e6e6e', '#bdbdbd', (u, v) => n(u, v, 5, 5, 4) * 0.8 + n(u, v, 200, 6, 1) * 0.3);
}

export function leather(seed = 7) {
  const n = noise2(seed);
  return paint(512, 512, '#5a5a5a', '#d2d2d2', (u, v) => 1 - Math.abs(n(u, v, 36, 36, 3) - 0.5) * 2.6 + n(u, v, 4, 4, 2) * 0.2);
}

// Honed travertine: soft horizontal bands with small open pores.
export function travertine(seed = 11) {
  const n = noise2(seed);
  const c = paint(512, 512, '#e6dac4', '#bba887', (u, v) => {
    const band = n(u, v, 2, 14, 5);
    return (band - 0.35) * 1.4 + n(u, v, 64, 64, 2) * 0.15;
  });
  const ctx = c.getContext('2d'), r = rng(seed);
  for (let i = 0; i < 260; i++) {
    const x = r() * 512, y = r() * 512, w = 1 + r() * 7;
    ctx.fillStyle = `rgba(120,98,66,${0.25 + r() * 0.35})`;
    ctx.beginPath(); ctx.ellipse(x, y, w, w * 0.3, 0, 0, TAU); ctx.fill();
  }
  return c;
}

export function linen(seed = 13) {
  const n = noise2(seed);
  return paint(512, 512, '#bdb6aa', '#f4efe6', (u, v) => {
    const warp = 0.5 + 0.5 * Math.sin(u * 512 * 1.6), weft = 0.5 + 0.5 * Math.sin(v * 512 * 1.6);
    return 0.55 + (warp * weft - 0.25) * 0.25 + (n(u, v, 128, 4, 1) - 0.5) * 0.35 + (n(u, v, 4, 128, 1) - 0.5) * 0.35;
  });
}

export function plaster(seed = 17) {
  const n = noise2(seed);
  return paint(512, 512, '#d9d2c7', '#ece7df', (u, v) => n(u, v, 4, 4, 6) * 1.2 - 0.1);
}

// A soft round shadow used under furniture for contact occlusion.
export function blob() {
  const c = makeCanvas(256), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, '#fff'); g.addColorStop(0.45, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  return c;
}

// A quiet abstract print for the room scene.
export function artwork() {
  const c = makeCanvas(600, 800), ctx = c.getContext('2d');
  ctx.fillStyle = '#efe9df'; ctx.fillRect(0, 0, 600, 800);
  ctx.fillStyle = '#c9b79c'; ctx.beginPath(); ctx.arc(300, 330, 170, 0, TAU); ctx.fill();
  ctx.fillStyle = '#6f6455'; ctx.fillRect(0, 520, 600, 280);
  ctx.fillStyle = '#a7553a'; ctx.beginPath(); ctx.arc(390, 520, 70, Math.PI, 0); ctx.fill();
  return c;
}

// Small square swatches for the interface.
export function swatch(src, { tint, size = 160, scale = 1, blend = 'overlay', alpha = 1 } = {}) {
  const c = makeCanvas(size), ctx = c.getContext('2d');
  if (tint) { ctx.fillStyle = tint; ctx.fillRect(0, 0, size, size); ctx.globalCompositeOperation = blend; }
  ctx.globalAlpha = alpha;
  ctx.drawImage(src, 0, 0, size / scale, size / scale, 0, 0, size, size);
  return c.toDataURL('image/jpeg', 0.86);
}

export function brassSwatch(size = 160) {
  const c = makeCanvas(size), ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, size, size);
  g.addColorStop(0, '#7a5a2c'); g.addColorStop(0.35, '#d9b878'); g.addColorStop(0.55, '#a8834b'); g.addColorStop(1, '#5e4421');
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < size; i += 2) { ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.06})`; ctx.fillRect(0, i, size, 1); }
  return c.toDataURL('image/jpeg', 0.86);
}
