// Offscreen "photo studio": renders product cards, the room scene and the
// atelier close-up once at load, from the same procedural models.
import * as THREE from 'three';
import { RoomEnvironment } from 'three';
import * as F from './furniture.js';
import { PRODUCTS } from './data.js';

const rad = THREE.MathUtils.degToRad;

// Place the camera on a direction (az, el) so that the box fills the frame.
function fit(camera, box, az, el, margin = 0.84, lift = 0) {
  const center = box.getCenter(new THREE.Vector3());
  center.y += lift;
  const dir = new THREE.Vector3(Math.sin(rad(az)) * Math.cos(rad(el)), Math.sin(rad(el)), Math.cos(rad(az)) * Math.cos(rad(el)));
  camera.position.copy(center).addScaledVector(dir, 20);
  camera.lookAt(center);
  camera.updateMatrixWorld();
  const th = Math.tan(rad(camera.fov) / 2) * margin, tw = th * camera.aspect;
  let d = 0;
  const p = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(camera.matrixWorldInverse);
    const zc = -p.z - 20;
    d = Math.max(d, Math.abs(p.x) / tw - zc, Math.abs(p.y) / th - zc);
  }
  camera.position.copy(center).addScaledVector(dir, d);
  camera.lookAt(center);
  camera.updateMatrixWorld();
}

function studioLights(scene, size = 2) {
  const key = new THREE.DirectionalLight('#fff4e6', 2.3);
  key.position.set(-2.2, 4.5, 3.4).multiplyScalar(size / 2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  const s = size * 0.9;
  Object.assign(key.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 0.1, far: size * 8 });
  key.shadow.bias = -0.0003; key.shadow.normalBias = 0.02; key.shadow.radius = 6;
  const rim = new THREE.DirectionalLight('#ffffff', 0.8); rim.position.set(3, 2, -3);
  scene.add(key, rim, new THREE.HemisphereLight('#ffffff', '#cfc6b8', 0.4));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.16 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  scene.add(floor);
}

const toURL = (canvas, type, q) => new Promise((res) => canvas.toBlob((b) => res(URL.createObjectURL(b)), type, q));
const nextFrame = () => new Promise(requestAnimationFrame);

export async function renderShots(M, C, onShot) {
  const canvas = document.createElement('canvas');
  let r;
  try { r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true }); }
  catch { return null; }
  r.setPixelRatio(1);
  r.toneMapping = THREE.NeutralToneMapping;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
  const pmrem = new THREE.PMREMGenerator(r);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const out = { products: {}, room: null, atelier: null };

  // Product cards: two angles each, transparent background.
  for (const p of PRODUCTS) {
    const scene = new THREE.Scene(); scene.environment = env; scene.environmentIntensity = 0.55;
    const obj = p.build(M); scene.add(obj);
    const box = new THREE.Box3().setFromObject(obj, true), size = box.getSize(new THREE.Vector3());
    scene.add(F.contactShadow(M, size.x * 1.25, size.z * 1.35));
    studioLights(scene, Math.max(size.x, size.y, size.z) * 1.4);
    const cam = new THREE.PerspectiveCamera(26, 4 / 5, 0.05, 100);
    out.products[p.id] = [];
    for (const [az, el] of [[34, 13], [-38, 24]]) {
      fit(cam, box, az, el, p.id === 'halo' ? 0.9 : 0.88, Math.max(size.x, size.y) * 0.1);
      r.setSize(800, 1000, false);
      r.render(scene, cam);
      out.products[p.id].push(await toURL(canvas, 'image/webp', 0.9));
    }
    onShot?.('product', p.id, out.products[p.id]);
    await nextFrame();
  }

  // Room scene.
  {
    const scene = new THREE.Scene(); scene.environment = env; scene.environmentIntensity = 0.32;
    scene.background = new THREE.Color('#e7e1d8');
    const t = (canvas, rx, ry, srgb = true) => { const x = new THREE.CanvasTexture(canvas); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.repeat.set(rx, ry); x.anisotropy = 8; if (srgb) x.colorSpace = THREE.SRGBColorSpace; return x; };
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshStandardMaterial({ map: t(C.floor, 19, 9.7), roughness: 0.62 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    const wallMat = new THREE.MeshStandardMaterial({ color: '#efe9e0', map: t(C.plaster, 4, 1.6), roughness: 0.95 });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(14, 5), wallMat);
    wall.position.set(0, 2.5, -1.55); wall.receiveShadow = true;
    const skirting = new THREE.Mesh(new THREE.BoxGeometry(14, 0.09, 0.016), new THREE.MeshStandardMaterial({ color: '#f1ece4', roughness: 0.8 }));
    skirting.position.set(0, 0.045, -1.54); skirting.receiveShadow = true;
    // framed print
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.06, 0.03), M.wood); frame.position.set(-0.05, 1.5, -1.53); frame.castShadow = true;
    const print = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.96), new THREE.MeshStandardMaterial({ map: t(C.art, 1, 1), roughness: 0.9 }));
    print.position.set(-0.05, 1.5, -1.513);
    // rug
    const rs = new THREE.Shape(), rw = 1.5, rh = 1.05, rr = 0.12;
    rs.moveTo(-rw + rr, -rh); rs.lineTo(rw - rr, -rh); rs.quadraticCurveTo(rw, -rh, rw, -rh + rr); rs.lineTo(rw, rh - rr); rs.quadraticCurveTo(rw, rh, rw - rr, rh);
    rs.lineTo(-rw + rr, rh); rs.quadraticCurveTo(-rw, rh, -rw, rh - rr); rs.lineTo(-rw, -rh + rr); rs.quadraticCurveTo(-rw, -rh, -rw + rr, -rh);
    const rugGeo = new THREE.ShapeGeometry(rs, 24); rugGeo.rotateX(-Math.PI / 2);
    const rugMat = new THREE.MeshStandardMaterial({ color: '#e2dacd', map: M.fabricTex.boucle.map, bumpMap: M.fabricTex.boucle.bump, bumpScale: 3, roughness: 1 });
    const rug = new THREE.Mesh(F.boxUV(rugGeo, 2.5, 'z'), rugMat); rug.position.set(0.15, 0.004, 0.05); rug.receiveShadow = true;
    scene.add(floor, wall, skirting, frame, print, rug);

    const place = (obj, x, z, ry = 0) => { obj.position.set(x, 0, z); obj.rotation.y = ry; scene.add(obj); return obj; };
    const items = {
      mira: place(F.buildSofa(M), 0, -1.0),
      plinth: place(F.buildCoffeeTable(M), 0.05, 0.3),
      aura: place(F.buildChair(M), 1.62, 0.5, -0.8),
      orb: place(F.buildSideTable(M), 1.5, -0.95),
      halo: place(F.buildLamp(M), -1.45, -1.12),
      lune: place(F.buildPouf(M, M.fabricCharcoal), -1.2, 0.62),
    };
    const sofaShadow = F.contactShadow(M, 2.6, 1.3, 0.006); sofaShadow.position.z = -1.0; scene.add(sofaShadow);
    const bulb = new THREE.PointLight('#ffd6a6', 0.9, 3, 2); bulb.position.set(-1.45, 1.38, -1.12); scene.add(bulb);

    const sun = new THREE.DirectionalLight('#fff0dc', 2.6);
    sun.position.set(5, 5.5, 3.5); sun.target.position.set(0, 0.5, -1);
    sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 20 });
    sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
    scene.add(sun, sun.target, new THREE.HemisphereLight('#ffffff', '#cdbfae', 0.55));
    // Window mullions out of frame: they only cast a shadow onto the wall.
    const ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    const win = new THREE.Group();
    for (const [w, h, x, y] of [[0.06, 1.9, -0.5, 0], [0.06, 1.9, 0, 0], [0.06, 1.9, 0.5, 0], [1.06, 0.06, 0, 0.95], [1.06, 0.06, 0, 0], [1.06, 0.06, 0, -0.95]]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), ghost); bar.position.set(x, y, 0); bar.castShadow = true; win.add(bar);
    }
    const dir = sun.target.position.clone().sub(sun.position).normalize();
    win.position.set(0.9, 1.75, -1.55).addScaledVector(dir, -4.4);
    win.lookAt(win.position.clone().add(dir));
    scene.add(win);

    const cam = new THREE.PerspectiveCamera(33, 2, 0.1, 50);
    cam.position.set(0.3, 1.22, 4.5); cam.lookAt(0.12, 0.62, -0.4); cam.updateMatrixWorld();
    r.setSize(2400, 1200, false);
    r.render(scene, cam);
    const hotspots = Object.entries(items).map(([id, obj]) => {
      const v = obj.getObjectByName('a-hot')?.getWorldPosition(new THREE.Vector3()) || obj.getObjectByName('a-seat').getWorldPosition(new THREE.Vector3());
      v.project(cam);
      return { id, x: (v.x + 1) * 50, y: (1 - v.y) * 50 };
    });
    out.room = { url: await toURL(canvas, 'image/jpeg', 0.88), hotspots };
    onShot?.('room', null, out.room);
    await nextFrame();
  }

  // Atelier close-up: the front leg meeting the arm.
  {
    const scene = new THREE.Scene(); scene.environment = env; scene.environmentIntensity = 0.45;
    const chair = F.buildChair(M); scene.add(chair);
    const key = new THREE.DirectionalLight('#fff0dc', 3.2); key.position.set(3, 2.4, 1.2); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1, near: 0.5, far: 10 });
    key.shadow.radius = 4; key.shadow.normalBias = 0.01;
    scene.add(key, new THREE.HemisphereLight('#ffffff', '#b9ad9c', 0.25));
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.ShadowMaterial({ opacity: 0.22 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    const cam = new THREE.PerspectiveCamera(30, 4 / 5, 0.02, 20);
    const tgt = new THREE.Vector3(0.3, 0.47, 0.24);
    cam.position.set(0.3 + 0.8 * Math.sin(rad(38)), 0.47 + 0.14, 0.24 + 0.8 * Math.cos(rad(38))); cam.lookAt(tgt);
    r.setSize(1000, 1250, false);
    r.render(scene, cam);
    out.atelier = await toURL(canvas, 'image/webp', 0.9);
    onShot?.('atelier', null, out.atelier);
  }

  pmrem.dispose(); r.dispose(); r.forceContextLoss();
  return out;
}
