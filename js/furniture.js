// Procedural furniture: every piece is modelled in code from rounded boxes,
// lathes and tubes, at real-world scale (metres).
import * as THREE from 'three';
import { RoundedBoxGeometry, mergeVertices } from 'three';
import * as T from './textures.js';

export const FABRICS = {
  ivory:    { name: 'Ivory bouclé',    hex: '#e9e3d8', kind: 'boucle',  price: 0 },
  oat:      { name: 'Oat bouclé',      hex: '#cbbb9f', kind: 'boucle',  price: 0 },
  charcoal: { name: 'Charcoal bouclé', hex: '#4d4b48', kind: 'boucle',  price: 0 },
  moss:     { name: 'Moss velvet',     hex: '#58623f', kind: 'velvet',  price: 240 },
  cognac:   { name: 'Cognac leather',  hex: '#8e512d', kind: 'leather', price: 620 },
};

export const WOODS = {
  walnut: { name: 'Black walnut', light: '#8f5d3b', dark: '#3a2215', price: 0, rough: 0.5 },
  oak:    { name: 'White oak',    light: '#dcbf96', dark: '#a98256', price: -180, rough: 0.55 },
  ash:    { name: 'Ebonised ash', light: '#3d3835', dark: '#171513', price: 120, rough: 0.38 },
};

const WOOD_UV = 1.6, FABRIC_UV = 5;

// Planar UVs projected per face direction, so grain and weave sit at real scale
// and wood grain follows the long axis of each part.
export function boxUV(geo, scale, grain = 'y', vScale = 1) {
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
  const c = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    c.x = p.getX(i); c.y = p.getY(i); c.z = p.getZ(i);
    const plane = ax >= ay && ax >= az ? ['z', 'y'] : ay >= az ? ['x', 'z'] : ['x', 'y'];
    const vA = plane.includes(grain) ? grain : plane[1];
    const uA = plane[0] === vA ? plane[1] : plane[0];
    uv[i * 2] = c[uA] * scale;
    uv[i * 2 + 1] = c[vA] * scale * vScale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

const shade = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
const anchor = (parent, name, x, y, z) => { const o = new THREE.Object3D(); o.name = name; parent.add(at(o, x, y, z)); return o; };

function plank(w, h, d, r, mat, grain = 'y') {
  return shade(new THREE.Mesh(boxUV(new RoundedBoxGeometry(w, h, d, 4, r), WOOD_UV, grain, 0.5), mat));
}

function between(a, b, rTop, rBottom, mat, seg = 40) {
  const dir = new THREE.Vector3().subVectors(b, a), len = dir.length();
  const m = shade(new THREE.Mesh(boxUV(new THREE.CylinderGeometry(rTop, rBottom, len, seg), WOOD_UV, 'y', 0.5), mat));
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

function lathe(profile, mat, uv = FABRIC_UV, seg = 96) {
  const g = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  return shade(new THREE.Mesh(boxUV(g, uv, 'y', 1), mat));
}

// Superellipse profile for soft cylinders (pouf, lamp base).
function softProfile(R, H, n = 4, steps = 40, y0 = 0) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = -Math.PI / 2 + (i / steps) * Math.PI, c = Math.cos(t), s = Math.sin(t);
    pts.push([Math.max(0.0005, R * Math.abs(c) ** (2 / n)), y0 + H / 2 + (H / 2) * Math.sign(s) * Math.abs(s) ** (2 / n)]);
  }
  pts[0][0] = 0.0005; pts[pts.length - 1][0] = 0.0005;
  return pts;
}

// A rounded box with evenly subdivided flat faces (three's RoundedBoxGeometry
// leaves each face as one big quad), so cushions can dome and shells can bend.
function softBox(w, h, d, r, seg = 24) {
  const g = new THREE.BoxGeometry(2, 2, 2, seg, seg, seg);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  const half = [w / 2, h / 2, d / 2];
  const map = (u, hh) => { const s = Math.abs(u), q = s <= 0.5 ? (s / 0.5) * (hh - r) : hh - r + ((s - 0.5) / 0.5) * r; return Math.sign(u) * q; };
  const lim = (x, hh) => Math.max(-(hh - r), Math.min(hh - r, x));
  const p = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(map(p.getX(i), half[0]), map(p.getY(i), half[1]), map(p.getZ(i), half[2]));
    c.set(lim(v.x, half[0]), lim(v.y, half[1]), lim(v.z, half[2]));
    const L = v.distanceTo(c);
    if (L > 1e-9) v.sub(c).multiplyScalar(r / L).add(c);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return mergeVertices(g, 1e-5);
}

// An upholstered cushion: a rounded box with a domed top, optional curve
// across its width, and piping along the top and bottom seams.
function cushion(w, h, d, r, mat, { puff = 0.015, bend = 0, piping = true, stand = false } = {}) {
  const g = softBox(w, h, d, r);
  const hw = w / 2, hh = h / 2, hd = d / 2;
  const deform = (v) => {
    const nx = v.x / hw, nz = v.z / hd, ny = v.y / hh;
    const f = Math.max(0, 1 - nx * nx) * Math.max(0, 1 - nz * nz);
    v.y += (ny > 0 ? puff : puff * 0.35) * f * ny + bend * v.x * v.x;
    return v;
  };
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { deform(v.fromBufferAttribute(p, i)); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  boxUV(g, FABRIC_UV, 'z');
  const group = new THREE.Group();
  group.add(shade(new THREE.Mesh(g, mat)));
  if (piping) {
    const c = Math.SQRT1_2, ex = hw - r + r * c, ez = hd - r + r * c, rc = r * c;
    const sh = new THREE.Shape();
    sh.moveTo(-ex + rc, -ez); sh.lineTo(ex - rc, -ez); sh.absarc(ex - rc, -ez + rc, rc, -Math.PI / 2, 0);
    sh.lineTo(ex, ez - rc); sh.absarc(ex - rc, ez - rc, rc, 0, Math.PI / 2);
    sh.lineTo(-ex + rc, ez); sh.absarc(-ex + rc, ez - rc, rc, Math.PI / 2, Math.PI);
    sh.lineTo(-ex, -ez + rc); sh.absarc(-ex + rc, -ez + rc, rc, Math.PI, Math.PI * 1.5);
    for (const s of [1, -1]) {
      const y = s * (hh - r + r * c);
      const pts = sh.getSpacedPoints(280).map((q) => deform(new THREE.Vector3(q.x, y, q.y)));
      pts.pop();
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 560, 0.0042, 8, true);
      group.add(shade(new THREE.Mesh(boxUV(tube, FABRIC_UV, 'z'), mat)));
    }
  }
  if (stand) group.rotation.x = Math.PI / 2; // domed face turns to +z
  return group;
}

// ---------------------------------------------------------------- materials

const tex = (canvas, srgb = true) => {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

export function makeTextures() {
  const C = {
    wood: Object.fromEntries(Object.entries(WOODS).map(([k, w], i) => [k, T.wood({ ...w, seed: 3 + i * 7 })])),
    boucleColor: T.loops({ bg: 214, lo: 178, hi: 255 }),
    boucleBump: T.loops({ bg: 70, lo: 140, hi: 255 }),
    velvet: T.velvet(), leather: T.leather(), travertine: T.travertine(), linen: T.linen(),
    plaster: T.plaster(), floor: T.planks({ light: '#dcc6a6', dark: '#b8966c', seed: 21, rings: 16, figure: 0.9 }),
    blob: T.blob(), art: T.artwork(),
  };
  return C;
}

export function createMaterials(C) {
  const woodTex = Object.fromEntries(Object.entries(C.wood).map(([k, c]) => [k, tex(c)]));
  const fabricTex = {
    boucle: { map: tex(C.boucleColor), bump: tex(C.boucleBump, false) },
    velvet: { map: tex(C.velvet), bump: tex(C.velvet, false) },
    leather: { map: tex(C.leather), bump: tex(C.leather, false) },
  };
  const wood = new THREE.MeshPhysicalMaterial({ map: woodTex.walnut, roughness: 0.5, clearcoat: 0.1, clearcoatRoughness: 0.75 });
  const fabric = new THREE.MeshPhysicalMaterial({ roughness: 1 });
  const M = {
    woodTex, fabricTex, wood, fabric,
    brass: new THREE.MeshStandardMaterial({ color: '#c09858', metalness: 1, roughness: 0.3 }),
    steel: new THREE.MeshStandardMaterial({ color: '#1d1c1b', metalness: 0.6, roughness: 0.45 }),
    stone: new THREE.MeshStandardMaterial({ map: tex(C.travertine), bumpMap: tex(C.travertine, false), bumpScale: 0.6, roughness: 0.72 }),
    shade: new THREE.MeshStandardMaterial({ map: tex(C.linen), color: '#f3ede2', roughness: 0.95, side: THREE.DoubleSide, emissive: '#ffcf96', emissiveIntensity: 0.28, emissiveMap: tex(C.linen) }),
    blob: new THREE.MeshBasicMaterial({ color: '#000', alphaMap: tex(C.blob, false), transparent: true, opacity: 0.32, depthWrite: false }),
  };
  M.fabric.userData.base = true;
  applyFabric(M, M.fabric, 'ivory');
  M.fabricOat = M.fabric.clone(); applyFabric(M, M.fabricOat, 'oat');
  M.fabricCharcoal = M.fabric.clone(); applyFabric(M, M.fabricCharcoal, 'charcoal');
  M.woodOak = wood.clone(); applyWood(M, M.woodOak, 'oak');
  return M;
}

export function applyFabric(M, mat, key) {
  const f = FABRICS[key], t = M.fabricTex[f.kind];
  mat.color.set(f.hex);
  mat.map = t.map; mat.bumpMap = t.bump;
  t.map.repeat.set(1, 1);
  if (f.kind === 'boucle') Object.assign(mat, { roughness: 1, bumpScale: 2.4, sheen: 0.5, sheenRoughness: 0.8, clearcoat: 0 });
  if (f.kind === 'velvet') Object.assign(mat, { roughness: 0.8, bumpScale: 0.5, sheen: 1, sheenRoughness: 0.32, clearcoat: 0 });
  if (f.kind === 'leather') Object.assign(mat, { roughness: 0.46, bumpScale: 0.35, sheen: 0, clearcoat: 0.18, clearcoatRoughness: 0.45 });
  mat.sheenColor = new THREE.Color(f.hex).lerp(new THREE.Color('#ffffff'), 0.45);
  mat.needsUpdate = true;
}

export function applyWood(M, mat, key) {
  mat.map = M.woodTex[key];
  mat.roughness = WOODS[key].rough;
  mat.needsUpdate = true;
}

// ---------------------------------------------------------------- pieces

// Aura lounge chair. Faces +z, sits on y = 0.
export function buildChair(M) {
  const g = new THREE.Group(); g.name = 'Aura lounge chair';
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const bottom = new THREE.Vector3(sx * 0.352, 0.034, sz * 0.318);
    const top = new THREE.Vector3(sx * 0.336, 0.572, sz * 0.292);
    g.add(between(bottom, top, 0.021, 0.0135, M.wood));
    const dir = top.clone().sub(bottom).normalize();
    g.add(between(bottom.clone().addScaledVector(dir, -0.036), bottom, 0.0139, 0.0129, M.brass, 32));
  }
  // arms: one board each, grain front to back
  for (const sx of [1, -1]) g.add(at(plank(0.072, 0.03, 0.69, 0.012, M.wood, 'z'), sx * 0.338, 0.587, 0.01));
  // seat frame
  for (const sx of [1, -1]) g.add(at(plank(0.03, 0.05, 0.58, 0.008, M.wood, 'z'), sx * 0.344, 0.27, 0));
  for (const sz of [1, -1]) g.add(at(plank(0.66, 0.05, 0.03, 0.008, M.wood, 'x'), 0, 0.27, sz * 0.306));
  // seat cushion
  const seat = cushion(0.615, 0.12, 0.64, 0.045, M.fabric, { puff: 0.02 });
  seat.position.set(0, 0.352, 0.03); seat.rotation.x = -0.05; seat.name = 'seat';
  g.add(seat);
  // back: moulded shell + cushion, tilted back
  const back = new THREE.Group();
  back.position.set(0, 0.392, -0.262); back.rotation.x = -0.27;
  const bc = cushion(0.59, 0.11, 0.42, 0.045, M.fabric, { puff: 0.018, bend: 0.36, stand: true });
  bc.position.y = 0.235;
  const shellGeo = softBox(0.665, 0.022, 0.4, 0.01, 20);
  const sp = shellGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) sp.setY(i, sp.getY(i) + 0.36 * sp.getX(i) ** 2);
  shellGeo.computeVertexNormals();
  shellGeo.rotateX(Math.PI / 2);
  const shell = shade(new THREE.Mesh(boxUV(shellGeo, WOOD_UV, 'y', 0.5), M.wood));
  shell.position.set(0, 0.25, -0.069);
  const plate = shade(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.013, 0.002), M.brass));
  plate.position.set(0, 0.13, -0.0815);
  back.add(bc, shell, plate);
  anchor(back, 'a-shell', 0, 0.31, -0.085);
  g.add(back);
  anchor(g, 'a-seat', 0.06, 0.425, 0.14);
  anchor(g, 'a-arm', 0.338, 0.603, 0.31);
  anchor(g, 'a-foot', -0.352, 0.05, -0.318);
  return g;
}

export function buildSofa(M, fabric = M.fabricOat) {
  const g = new THREE.Group(); g.name = 'Mira sofa';
  g.add(at(plank(2.02, 0.07, 0.8, 0.012, M.wood, 'x'), 0, 0.035, 0));
  g.add(at(cushion(2.16, 0.22, 0.92, 0.05, fabric, { puff: 0, piping: false }), 0, 0.18, 0));
  for (const sx of [1, -1]) g.add(at(cushion(0.2, 0.5, 0.92, 0.07, fabric, { puff: 0.006 }), sx * 0.98, 0.32, 0));
  g.add(at(cushion(1.76, 0.62, 0.2, 0.06, fabric, { puff: 0, piping: false }), 0, 0.38, -0.36));
  for (const x of [-0.585, 0, 0.585]) {
    g.add(at(cushion(0.575, 0.15, 0.66, 0.05, fabric, { puff: 0.022 }), x, 0.365, 0.1));
    const b = cushion(0.575, 0.16, 0.42, 0.06, fabric, { puff: 0.026, stand: true });
    b.rotation.x = Math.PI / 2 - 0.2;
    g.add(at(b, x, 0.64, -0.17));
  }
  anchor(g, 'a-hot', 0.3, 0.46, 0.2);
  return g;
}

export function buildCoffeeTable(M) {
  const g = new THREE.Group(); g.name = 'Plinth coffee table';
  const shape = new THREE.Shape(); shape.absellipse(0, 0, 0.6, 0.32, 0, Math.PI * 2);
  const top = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.007, bevelSegments: 5, curveSegments: 120 });
  top.rotateX(-Math.PI / 2);
  g.add(at(shade(new THREE.Mesh(boxUV(top, WOOD_UV, 'x', 0.5), M.wood)), 0, 0.303, 0));
  for (const sx of [1, -1]) g.add(at(plank(0.05, 0.3, 0.4, 0.012, M.wood, 'y'), sx * 0.31, 0.15, 0));
  anchor(g, 'a-hot', 0.1, 0.34, 0.05);
  return g;
}

export function buildSideTable(M) {
  const g = new THREE.Group(); g.name = 'Orb side table';
  g.add(lathe([[0.0005, 0], [0.18, 0], [0.19, 0.006], [0.19, 0.02], [0.18, 0.028], [0.11, 0.034], [0.085, 0.06], [0.07, 0.12],
    [0.064, 0.2], [0.07, 0.3], [0.09, 0.38], [0.13, 0.44], [0.17, 0.468], [0.235, 0.476], [0.248, 0.482], [0.252, 0.495],
    [0.248, 0.508], [0.236, 0.515], [0.0005, 0.517]], M.stone, 2.2));
  anchor(g, 'a-hot', 0, 0.52, 0);
  return g;
}

export function buildLamp(M) {
  const g = new THREE.Group(); g.name = 'Halo floor lamp';
  g.add(lathe(softProfile(0.15, 0.036, 5), M.stone, 2.2));
  g.add(between(new THREE.Vector3(0, 0.03, 0), new THREE.Vector3(0, 1.565, 0), 0.0085, 0.0085, M.brass, 20));
  const sh = shade(new THREE.Mesh(boxUV(new THREE.CylinderGeometry(0.19, 0.235, 0.34, 80, 1, true), 3, 'y'), M.shade));
  sh.castShadow = false;
  g.add(at(sh, 0, 1.39, 0));
  for (const [r, y] of [[0.19, 1.56], [0.235, 1.22]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.003, 8, 96), M.brass); ring.rotation.x = Math.PI / 2;
    g.add(at(ring, 0, y, 0));
  }
  g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.014, 24, 16), M.brass), 0, 1.575, 0));
  anchor(g, 'a-hot', 0, 1.39, 0.2);
  return g;
}

export function buildPouf(M, fabric = M.fabric) {
  const g = new THREE.Group(); g.name = 'Lune pouf';
  g.add(lathe(softProfile(0.29, 0.38, 3.2, 48), fabric));
  anchor(g, 'a-hot', 0, 0.39, 0);
  return g;
}

export function buildSideboard(M) {
  const g = new THREE.Group(); g.name = 'Tiers sideboard';
  const W = 1.6, H = 0.52, D = 0.45, y0 = 0.18;
  g.add(at(plank(W, H, D, 0.012, M.wood, 'x'), 0, y0 + H / 2, 0));
  // reeded doors
  const reeds = 22, dw = (W - 0.04) / 3, rr = dw / reeds / 2;
  const reedGeo = boxUV(new THREE.CylinderGeometry(rr, rr, H - 0.04, 12, 1, false, -Math.PI / 2, Math.PI), WOOD_UV, 'y', 0.5);
  for (let d = 0; d < 3; d++) {
    const x0 = -W / 2 + 0.02 + d * dw + (d ? 0.002 : 0);
    for (let i = 0; i < reeds; i++) {
      const m = shade(new THREE.Mesh(reedGeo, M.wood));
      g.add(at(m, x0 + rr + i * rr * 2, y0 + H / 2, D / 2 + 0.002));
    }
  }
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    g.add(between(new THREE.Vector3(sx * (W / 2 - 0.08), 0, sz * (D / 2 - 0.07)), new THREE.Vector3(sx * (W / 2 - 0.08), y0, sz * (D / 2 - 0.07)), 0.012, 0.01, M.steel, 20));
  }
  anchor(g, 'a-hot', 0.2, 0.72, 0.1);
  return g;
}

// Contact shadow sprite laid on the floor under a piece.
export function contactShadow(M, w, d, y = 0.001) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), M.blob);
  m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = -1;
  return m;
}
