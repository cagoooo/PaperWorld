// 紙雕世界：用 Three.js 把石門國小周邊做成一座立體紙模型
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SPOTS, ROUTES, FACES } from './data.js';
import { spotCard, walkerCanvas, busCanvas, treeCanvas, cloudCanvas, paperTexture, houseCanvas, labelCanvas, waterTexture } from './paperart.js';

const LAT0 = 24.828, LNG0 = 121.245, KX = 2527, KZ = 2764; // 1 單位 ≈ 40 公尺
export const project = (lat, lng) => ({ x: (lng - LNG0) * KX, z: -(lat - LAT0) * KZ });

// ---------- 地形 ----------
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const PERM = (() => { const r = rng(42), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0;[p[i], p[j]] = [p[j], p[i]]; } return [...p, ...p]; })();
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const h = (i, j) => PERM[(PERM[(xi + i) & 255] + yi + j) & 255] / 255;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return (h(0, 0) * (1 - u) + h(1, 0) * u) * (1 - v) + (h(0, 1) * (1 - u) + h(1, 1) * u) * v;
}
const fbm = (x, y) => vnoise(x, y) * 0.55 + vnoise(x * 2.1, y * 2.1) * 0.3 + vnoise(x * 4.3, y * 4.3) * 0.15;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const RIVER = [[2, 46], [8, 39], [14, 32], [19, 24], [21, 14], [21, 2], [18, -15], [14, -30], [12, -44], [13, -64]];
const CANAL = [[20, 13], [12, 8], [2, 4], [-6, -6], [-9, -16], [-13, -30], [-16, -46], [-18, -64]];
function distPoly(x, z, pts) {
  let d = 1e9;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    d = Math.min(d, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return d;
}
const lakeMask = (x, z) => sstep(0, 3, z - (49 + 5 * (fbm(x * 0.09, 3.3) - 0.5) * 2) + (x > -4 ? 0 : (x + 4) * 1.2));
const W = 76, D = 128, STEP = 0.55, WATER_Y = 0.62;
function rawHeight(x, z) {
  let h = 1.5 + (fbm(x * 0.05 + 10, z * 0.05) - 0.5) * 0.7;
  h += sstep(16, 52, z) * (2.2 + 4.6 * fbm(x * 0.07, z * 0.07));
  h += sstep(-14, -34, x) * sstep(-26, 2, z) * (1.6 * fbm(x * 0.1, z * 0.1));   // 清水坑一帶的丘陵
  h += sstep(30, 38, Math.abs(x)) * 2.5;                                       // 邊緣升起像書頁
  const dr = distPoly(x, z, RIVER);
  h = h * sstep(1.2, 5.5, dr) + 0.15 * (1 - sstep(1.2, 5.5, dr));
  const lm = lakeMask(x, z);
  h = h * (1 - lm) + 0.1 * lm;
  return Math.max(0.1, h);
}
export function heightAt(x, z) { return Math.floor(rawHeight(x, z) / STEP) * STEP; }
const LEVEL_COLORS = ['#d9cba2', '#cbd99a', '#b8d08a', '#a3c47c', '#8db66f', '#77a564', '#62935a', '#517f50', '#456e46', '#3d6240', '#365a3a'];

export function createWorld(container, { onSelect, onArrive, onProgress, onReady } = {}) {
  const small = Math.min(innerWidth, innerHeight) < 700;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.75 : 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#cfe6ee', 140, 300);
  const camera = new THREE.PerspectiveCamera(42, container.clientWidth / container.clientHeight, 0.5, 600);
  camera.position.set(-24, 62, 90);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(2, 0, 2); controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.44; controls.minDistance = 8; controls.maxDistance = 190;
  controls.autoRotate = true; controls.autoRotateSpeed = 0.35;

  const hemi = new THREE.HemisphereLight('#fff6e4', '#8a7a5a', 1.15); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1d6', 1.9); sun.position.set(-40, 70, 30);
  sun.castShadow = true; sun.shadow.mapSize.set(small ? 2048 : 4096, small ? 2048 : 4096);
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 75, bottom: -75, near: 1, far: 220 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04; scene.add(sun);

  // 地形
  const seg = small ? [190, 320] : [300, 506];
  const geo = new THREE.PlaneGeometry(W, D, seg[0], seg[1]); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, cols = new Float32Array(pos.count * 3), col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = heightAt(x, z);
    pos.setY(i, h);
    const lv = Math.min(LEVEL_COLORS.length - 1, Math.round(h / STEP) - 1);
    col.set(LEVEL_COLORS[Math.max(0, lv)]); cols.set([col.r, col.g, col.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3)); geo.computeVertexNormals();
  const ptex = new THREE.CanvasTexture(paperTexture('#ffffff', 5)); ptex.wrapS = ptex.wrapT = THREE.RepeatWrapping; ptex.repeat.set(W / 9, D / 9); ptex.colorSpace = THREE.SRGBColorSpace;
  const terrain = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, map: ptex, flatShading: true }));
  terrain.receiveShadow = true; terrain.castShadow = true; scene.add(terrain);

  // 紙板底座（像立體書的厚紙）
  const base = new THREE.Mesh(new THREE.BoxGeometry(W + 1.2, 2.2, D + 1.2), new THREE.MeshLambertMaterial({ color: '#e9dcc0', map: ptex }));
  base.position.y = -1.0; base.receiveShadow = true; scene.add(base);
  const book = new THREE.Mesh(new THREE.BoxGeometry(W + 10, 1, D + 10), new THREE.MeshLambertMaterial({ color: '#b8462f' }));
  book.position.y = -2.6; scene.add(book);

  // 水面
  const wtex = new THREE.CanvasTexture(waterTexture()); wtex.wrapS = wtex.wrapT = THREE.RepeatWrapping; wtex.repeat.set(9, 15); wtex.colorSpace = THREE.SRGBColorSpace;
  const waterMat = new THREE.MeshLambertMaterial({ map: wtex, transparent: true, opacity: 0.93 });
  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(W, D), waterMat); waterMesh.rotation.x = -Math.PI / 2; waterMesh.position.y = WATER_Y; waterMesh.receiveShadow = true; scene.add(waterMesh);

  // 石門大圳（示意）
  {
    const curve = new THREE.CatmullRomCurve3(CANAL.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const pts = curve.getSpacedPoints(260), g = new THREE.Group(), m = new THREE.MeshLambertMaterial({ color: '#4aa8d4' });
    const box = new THREE.BoxGeometry(0.62, 0.08, 0.62);
    pts.forEach((p) => { const b = new THREE.Mesh(box, m); b.position.set(p.x, heightAt(p.x, p.z) + 0.04, p.z); g.add(b); });
    scene.add(g);
  }

  // 平躺在地上的地名
  const groundLabel = (text, x, z, size = 7, rot = 0, color = '#2d2a26') => {
    const cvs = labelCanvas(text, color), t = new THREE.CanvasTexture(cvs); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size * cvs.width / cvs.height, size), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
    m.rotation.set(-Math.PI / 2, 0, rot); m.position.set(x, heightAt(x, z) + 0.06, z); m.renderOrder = 2; scene.add(m);
  };
  groundLabel('石門水庫', 16, 57, 5.5, 0, '#1f5f86'); groundLabel('大漢溪', 23, -8, 3.4, -1.35, '#1f5f86');
  groundLabel('龍潭・佳安里', -10, -24, 3.2); groundLabel('三坑里', 0, -55, 3.2); groundLabel('桃園台地', -24, -48, 3.2, 0, '#5a4a2a');
  groundLabel('石門大圳', -11.5, -36, 2.2, -1.2, '#1f5f86'); groundLabel('大平', 2, 1, 2.6);

  // ---------- 立牌 ----------
  const cardsGroup = new THREE.Group(); scene.add(cardsGroup);
  const texCache = new Map();
  const tex = (cvs) => { if (texCache.has(cvs)) return texCache.get(cvs); const t = new THREE.CanvasTexture(cvs); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; texCache.set(cvs, t); return t; };
  function standee(cvs, height, { shadow = true } = {}) {
    const w = height * cvs.width / cvs.height;
    const t = tex(cvs);
    const mat = new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, height), mat);
    mesh.position.y = height / 2 - 0.08;
    if (shadow) { mesh.castShadow = true; mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: t, alphaTest: 0.35 }); }
    const pivot = new THREE.Group(); pivot.add(mesh);
    const holder = new THREE.Group(); holder.add(pivot);
    return { holder, pivot, mesh };
  }

  // 景點位置：依真實座標投影，太擠的地方稍微推開（立體造景用；精確位置請看下方地圖）
  const ids = Object.keys(SPOTS);
  const P = {}; ids.forEach((id) => { P[id] = project(SPOTS[id].lat, SPOTS[id].lng); P[id].ox = P[id].x; P[id].oz = P[id].z; });
  for (let it = 0; it < 140; it++) {
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = P[ids[i]], b = P[ids[j]], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 0.01, min = 4.2;
      if (d < min) { const k = (min - d) / d * 0.25; a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; }
    }
    ids.forEach((id) => { const p = P[id]; p.x += (p.ox - p.x) * 0.02; p.z += (p.oz - p.z) * 0.02; });
  }
  ids.forEach((id) => { const p = P[id]; if (rawHeight(p.x, p.z) < 0.9) { // 不要站在水裡
    for (let r = 0.5; r < 8; r += 0.5) { let done = false; for (let a = 0; a < 6.28; a += 0.5) { const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (rawHeight(x, z) >= 1.1) { p.x = x; p.z = z; done = true; break; } } if (done) break; } } });

  const routeOf = {}; ROUTES.forEach((r) => r.stops.forEach((s) => { (routeOf[s] ||= []).push(r); }));
  const cards = {};
  ids.forEach((id) => {
    const s = SPOTS[id], r0 = routeOf[id]?.[0], color = id === 'school' ? '#c8463a' : (r0 ? FACES[r0.face].color : '#c8463a');
    const cvs = spotCard(s.type, s.name, color);
    const big = id === 'school' ? 6.2 : ['dam', 'hakka', 'sankeng'].includes(id) ? 5.0 : 4.2;
    const st = standee(cvs, big);
    st.holder.position.set(P[id].x, heightAt(P[id].x, P[id].z), P[id].z);
    st.mesh.userData.spot = id;
    // 小底座
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(big * 0.36, big * 0.4, 0.18, 28), new THREE.MeshLambertMaterial({ color: '#fffaf0' }));
    disc.position.y = 0.04; disc.receiveShadow = true; disc.castShadow = true; st.holder.add(disc);
    cardsGroup.add(st.holder);
    cards[id] = { ...st, up: 0, target: 1, delay: Math.random() * 1.2, big, disc };
  });

  // ---------- 樹、房子、雲 ----------
  const deco = new THREE.Group(); scene.add(deco);
  const treeCvs = [0, 1, 2, 3, 4].map((k) => treeCanvas(k)), houseCvs = [1, 2, 3, 4, 5, 6].map((k) => houseCanvas(k));
  const near = (x, z, r) => ids.some((id) => Math.hypot(P[id].x - x, P[id].z - z) < r);
  const billboards = [];
  {
    const r = rng(11); let n = 0, tries = 0;
    const want = small ? 170 : 300;
    while (n < want && tries < 6000) {
      tries++;
      const x = (r() - 0.5) * (W - 4), z = (r() - 0.5) * (D - 4), h = rawHeight(x, z);
      if (h < 1.1 || near(x, z, 3.2) || distPoly(x, z, CANAL) < 1.2) continue;
      const hill = h > 2.6 || (x < -16 && z > -26 && z < 2);
      if (!hill && r() < 0.62) continue;
      const k = hill ? (r() < 0.45 ? 1 : r() < 0.5 ? 4 : r() < 0.7 ? 0 : 2) : (r() < 0.6 ? 0 : 3);
      const st = standee(treeCvs[k], 1.6 + r() * 1.4, { shadow: !small });
      st.holder.position.set(x, heightAt(x, z), z); deco.add(st.holder); billboards.push(st.holder); n++;
    }
    // 聚落小房子
    const towns = [[-1, -16, 9, 16], [7, -43, 6, 10], [4, 3, 5, 6], [-12, -20, 6, 10], [-6, -45, 7, 8]];
    towns.forEach(([cx, cz, rx, cnt], ti) => {
      for (let i = 0, t = 0; i < cnt && t < 200; t++) {
        const x = cx + (r() - 0.5) * rx * 2, z = cz + (r() - 0.5) * rx * 2;
        if (rawHeight(x, z) < 1.1 || near(x, z, 2.8) || distPoly(x, z, CANAL) < 1) continue;
        const st = standee(houseCvs[(ti * 3 + i) % houseCvs.length], 1.6 + r() * 0.6, { shadow: !small });
        st.holder.position.set(x, heightAt(x, z), z); deco.add(st.holder); billboards.push(st.holder); i++;
      }
    });
  }
  const clouds = [];
  for (let i = 0; i < 9; i++) {
    const t = tex(cloudCanvas(i + 3)), m = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, opacity: 0.95, depthWrite: false }));
    m.scale.set(16, 8, 1); m.position.set((Math.random() - 0.5) * 130, 46 + Math.random() * 16, -40 - Math.random() * 60);
    m.userData.v = 0.6 + Math.random() * 0.8; scene.add(m); clouds.push(m);
  }

  // ---------- 路線 ----------
  const routeGroup = new THREE.Group(); scene.add(routeGroup);
  const walkTex = [tex(walkerCanvas(0)), tex(walkerCanvas(1))];
  const walker = standee(walkerCanvas(0), 2.1);
  walker.mesh.material.map = walkTex[0];
  const bus = standee(busCanvas(), 2.2);
  const wShadow = new THREE.Mesh(new THREE.CircleGeometry(0.7, 24), new THREE.MeshBasicMaterial({ color: '#3a2a1a', transparent: true, opacity: 0.22, depthWrite: false }));
  wShadow.rotation.x = -Math.PI / 2;
  const actor = new THREE.Group(); actor.add(walker.holder, bus.holder, wShadow); actor.visible = false; scene.add(actor);

  let route = null, curve = null, total = 0, sPos = 0, stopS = [], stopIdx = -1, playing = false, pauseT = 0, follow = false, busEnd = 0;
  const schoolP = P.school;

  function buildRoute(r) {
    routeGroup.clear();
    const way = [new THREE.Vector3(schoolP.x, 0, schoolP.z + 2.4)];
    const stops = r.stops.map((id) => P[id]);
    stops.forEach((p, i) => {
      const prev = i ? stops[i - 1] : schoolP, next = stops[i + 1] || p;
      let dx = next.x - prev.x, dz = next.z - prev.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      let nx = -dz, nz = dx; if (nz < 0) { nx = -nx; nz = -nz; } // 走在立牌前面（偏南）
      way.push(new THREE.Vector3(p.x + nx * 2.2, 0, p.z + nz * 2.2));
    });
    curve = new THREE.CatmullRomCurve3(way, false, 'centripetal', 0.5);
    curve.arcLengthDivisions = Math.ceil(curve.getLength() / 0.05);
    curve.updateArcLengths();
    total = curve.getLength();
    const lens = curve.getLengths(), N = lens.length - 1;
    stopS = way.slice(1).map((w) => { let best = 0, bd = 1e9; for (let i = 0; i <= N; i += 2) { const p = curve.getPointAt(Math.min(1, lens[i] / total)); const d = p.distanceTo(w); if (d < bd) { bd = d; best = lens[i]; } } return best; });
    busEnd = r.bus ? stopS[0] : 0;
    // 路線上的紙點
    const dotGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.08, 12), m1 = new THREE.MeshLambertMaterial({ color: r.color }), m2 = new THREE.MeshLambertMaterial({ color: '#fffaf0' });
    for (let s = 0.4; s < total; s += 0.75) {
      const p = curve.getPointAt(s / total), d = new THREE.Mesh(dotGeo, s < busEnd ? m2 : m1);
      d.position.set(p.x, Math.max(heightAt(p.x, p.z), WATER_Y) + 0.06, p.z); d.receiveShadow = true; routeGroup.add(d);
    }
    // 起點旗
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.4, 4), new THREE.MeshLambertMaterial({ color: r.color }));
    flag.position.set(way.at(-1).x, heightAt(way.at(-1).x, way.at(-1).z) + 0.8, way.at(-1).z); routeGroup.add(flag);
  }

  function setRoute(id, { autoplay = true } = {}) {
    route = ROUTES.find((r) => r.id === id) || null;
    controls.autoRotate = !route;
    if (!route) {
      routeGroup.clear(); actor.visible = false; playing = false; follow = false; stopIdx = -1;
      ids.forEach((k) => { cards[k].target = 1; });
      flyTo(new THREE.Vector3(2, 0, 2), new THREE.Vector3(-24, 62, 90));
      onProgress?.(null);
      return;
    }
    buildRoute(route);
    ids.forEach((k) => { cards[k].target = k === 'school' ? 1 : 0; cards[k].delay = 0; });
    sPos = 0; stopIdx = -1; pauseT = 0; actor.visible = true; follow = true;
    placeActor(0);
    const p = curve.getPointAt(0);
    flyTo(new THREE.Vector3(p.x, 1, p.z), new THREE.Vector3(p.x - 6, 15, p.z + 20));
    playing = autoplay;
    onProgress?.({ route, frac: 0, stopIdx: -1 });
  }

  let fly = null;
  function flyTo(target, camPos, dur = 1.6) { fly = { t: 0, dur, t0: controls.target.clone(), c0: camera.position.clone(), t1: target, c1: camPos }; }

  function placeActor(s) {
    const p = curve.getPointAt(Math.min(1, s / total));
    const y = Math.max(heightAt(p.x, p.z), WATER_Y);
    actor.position.set(p.x, y, p.z);
    const isBus = s < busEnd - 0.5;
    walker.holder.visible = !isBus; bus.holder.visible = isBus;
    wShadow.scale.setScalar(isBus ? 1.8 : 1); wShadow.position.y = 0.1;
  }

  function goStop(i) {
    if (!route) return;
    i = Math.max(-1, Math.min(stopS.length - 1, i));
    sPos = i < 0 ? 0 : stopS[i]; stopIdx = i; pauseT = 0;
    route.stops.forEach((id, k) => { if (k <= i + 1) cards[id].target = 1; });
    placeActor(sPos);
    if (i >= 0) onArrive?.(route.stops[i], i);
    onProgress?.({ route, frac: sPos / total, stopIdx: i });
  }

  // ---------- 互動 ----------
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  let downAt = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; controls.autoRotate = false; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hit = ray.intersectObjects(Object.values(cards).map((c) => c.mesh))[0];
    if (hit && hit.object.userData.spot) { onSelect?.(hit.object.userData.spot); focusSpot(hit.object.userData.spot, false); }
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hit = ray.intersectObjects(Object.values(cards).map((c) => c.mesh))[0];
    renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
    hovered = hit ? hit.object.userData.spot : null;
  });
  let hovered = null;

  function focusSpot(id, move = true) {
    const p = P[id]; if (!p) return;
    cards[id].target = 1;
    if (move) { follow = false; playing = false; flyTo(new THREE.Vector3(p.x, 2, p.z), new THREE.Vector3(p.x - 5, 13, p.z + 17)); }
  }

  // ---------- 天色 ----------
  const SKY = [['#bfe3f2', '#fdf2dc', '#fff6e4', 1.7], ['#9fd3ee', '#e8f5fb', '#ffffff', 2.0], ['#f4b98a', '#fde3c0', '#ffd6a8', 1.6]];
  const skyEl = document.getElementById('sky');
  function sky(f) {
    const a = f < 0.5 ? SKY[0] : SKY[1], b = f < 0.5 ? SKY[1] : SKY[2], t = f < 0.5 ? f * 2 : (f - 0.5) * 2;
    const c1 = new THREE.Color(a[0]).lerp(new THREE.Color(b[0]), t), c2 = new THREE.Color(a[1]).lerp(new THREE.Color(b[1]), t);
    if (skyEl) skyEl.style.background = `linear-gradient(180deg, #${c1.getHexString()} 0%, #${c2.getHexString()} 75%)`;
    scene.fog.color.copy(c2);
    sun.color.set(a[2]).lerp(new THREE.Color(b[2]), t); sun.intensity = a[3] + (b[3] - a[3]) * t;
    const ang = -0.9 + f * 1.8; sun.position.set(Math.sin(ang) * 60, 70 - Math.abs(ang) * 12, 30);
  }
  sky(0.15);

  // ---------- 動畫迴圈 ----------
  const clock = new THREE.Clock(); let frameT = 0, frame = 0;
  const camYaw = () => Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
  function tick() {
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    if (fly) {
      fly.t += dt / fly.dur; const k = fly.t >= 1 ? 1 : 1 - Math.pow(1 - fly.t, 3);
      controls.target.lerpVectors(fly.t0, fly.t1, k); camera.position.lerpVectors(fly.c0, fly.c1, k);
      if (fly.t >= 1) fly = null;
    }
    // 走路
    if (route && playing) {
      if (pauseT > 0) pauseT -= dt;
      else {
        const spd = sPos < busEnd ? 9 : 3.2;
        const ns = sPos + spd * dt;
        const nextStop = stopIdx + 1 < stopS.length ? stopS[stopIdx + 1] : total;
        if (ns >= nextStop && stopIdx + 1 < stopS.length) {
          sPos = nextStop; stopIdx++; pauseT = innerWidth < 900 ? 4.2 : 3.6; onArrive?.(route.stops[stopIdx], stopIdx);
        } else sPos = Math.min(total, ns);
        if (sPos >= total - 0.01 && stopIdx >= stopS.length - 1) playing = false;
        placeActor(sPos);
        onProgress?.({ route, frac: sPos / total, stopIdx, playing });
      }
    }
    if (route) {
      // 接近的景點立起來
      const ap = actor.position;
      route.stops.forEach((id) => { if (Math.hypot(P[id].x - ap.x, P[id].z - ap.z) < 9) cards[id].target = 1; });
      if (follow && !fly) {
        const d = new THREE.Vector3(ap.x, ap.y + 1, ap.z).sub(controls.target).multiplyScalar(Math.min(1, dt * 2.5));
        controls.target.add(d); camera.position.add(d);
      }
      if (playing && pauseT <= 0) { frameT += dt; if (frameT > 0.22) { frameT = 0; frame ^= 1; walker.mesh.material.map = walkTex[frame]; } walker.mesh.position.y = 1.05 + Math.abs(Math.sin(t * 9)) * 0.12; }
      else walker.mesh.position.y = 1.05;
      sky(Math.min(1, sPos / Math.max(total, 1)));
    }
    // 立牌彈起、面向鏡頭
    const yaw = camYaw();
    for (const id of ids) {
      const c = cards[id];
      if (c.delay > 0) { c.delay -= dt; continue; }
      const goal = c.target;
      c.up += (goal - c.up) * Math.min(1, dt * (goal > c.up ? 5 : 4));
      const e = c.up;
      c.pivot.rotation.x = -(1 - e) * Math.PI / 2 * 0.98;
      c.holder.rotation.y = yaw;
      const hs = hovered === id ? 1.08 : 1; c.holder.scale.setScalar(c.holder.scale.x + (hs - c.holder.scale.x) * 0.2);
      c.mesh.material.opacity = 0.35 + 0.65 * e;
    }
    actor.rotation.y = yaw;
    for (const b of billboards) b.rotation.y = yaw;
    for (const cl of clouds) { cl.position.x += cl.userData.v * dt; if (cl.position.x > 75) cl.position.x = -75; }
    wtex.offset.x = t * 0.004; wtex.offset.y = Math.sin(t * 0.3) * 0.01;
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(tick);
  }

  // 剛開場：立牌一張張從地上立起
  ids.forEach((id) => { cards[id].up = 0; cards[id].delay = 0.4 + Math.hypot(P[id].x, P[id].z) * 0.025; });
  tick();
  onReady?.();

  new ResizeObserver(() => {
    const w = container.clientWidth, h = container.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
  }).observe(container);

  return {
    setRoute, goStop,
    play() { if (!route) return; if (sPos >= total - 0.01) goStop(-1); playing = true; follow = true; },
    pause() { playing = false; },
    toggle() { if (playing) this.pause(); else this.play(); return playing; },
    isPlaying: () => playing,
    next() { if (route) { playing = false; goStop(stopIdx + 1); follow = true; } },
    prev() { if (route) { playing = false; goStop(stopIdx - 1); follow = true; } },
    focusSpot, overview() { follow = false; flyTo(new THREE.Vector3(2, 0, 2), new THREE.Vector3(-24, 62, 90)); },
    followMe() { follow = true; },
    get route() { return route; },
  };
}
