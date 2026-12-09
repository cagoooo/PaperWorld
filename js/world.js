// 紙雕世界：用 Three.js 把石門國小周邊做成一座立體紙模型
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SPOTS, ROUTES, FACES } from './data.js';
import { spotCard, walkerCanvas, busCanvas, vesselCanvas, treeCanvas, cloudCanvas, paperTexture, houseFaces, labelCanvas, waterTexture, fishCanvas } from './paperart.js';
import { FlapSpring, createLens } from './paperfx.js';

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

export function createWorld(container, { onSelect, onArrive, onProgress, onReady, onStatus, onFinish, onQuality, onSound, onFish } = {}) {
  const small = Math.min(innerWidth, innerHeight) < 700;
  // 「減少動態」：系統設定不要晃動時，紙片不彈跳、鏡頭不搖、不自動旋轉
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 平板、手機、記憶體小的電腦：先用省電模式起步，確認跑得順再打開移軸模糊
  const weak = small || matchMedia('(pointer: coarse)').matches || (navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4;
  const forceHQ = /[?&]hq/.test(location.search), noLens = /[?&]nolens/.test(location.search);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.75 : 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  // 移軸鏡頭（網址加 ?nolens 可關掉；省電畫質時自動關）
  const lens = createLens(renderer, small ? { maxBlur: 10 } : {});
  lens.enabled = !noLens;
  const fullPR = Math.min(devicePixelRatio, small ? 1.75 : 2);
  let probing = false;   // 省電起步中：量到夠順才升級
  const focusV = new THREE.Vector3();

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#cfe6ee', 140, 300);
  const camera = new THREE.PerspectiveCamera(42, container.clientWidth / container.clientHeight, 0.5, 600);
  camera.position.set(-24, 62, 90);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(2, 0, 2); controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.44; controls.minDistance = 8; controls.maxDistance = 190;
  controls.autoRotate = !calm; controls.autoRotateSpeed = 0.35;

  // 光：側上方一盞暖色主光、鏡頭這側一盞柔和補光；陰影帶一點暖褐，不是灰黑
  const hemi = new THREE.HemisphereLight('#fff0da', '#a8865a', 0.95); scene.add(hemi);
  const fill = new THREE.DirectionalLight('#f2dcc2', 0.42); fill.position.set(22, 30, 60); scene.add(fill);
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
  const contactMat = (() => {
    const c0 = document.createElement('canvas'); c0.width = c0.height = 128; const c = c0.getContext('2d');
    const g = c.createRadialGradient(64, 64, 4, 64, 64, 62); g.addColorStop(0, 'rgba(90,50,20,.42)'); g.addColorStop(0.55, 'rgba(110,64,28,.18)'); g.addColorStop(1, 'rgba(120,70,30,0)');
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
    return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c0), transparent: true, depthWrite: false });
  })();
  // 景點立牌：正反兩面都印同一張圖（從背面看字也是正的），圖等到要立起來前才畫（開場比較快）
  const CARD_ASPECT = 560 / 700;
  function cardStandee(height) {
    const w = height * CARD_ASPECT, geo = new THREE.PlaneGeometry(w, height);
    const mat = new THREE.MeshLambertMaterial({ transparent: true, alphaTest: 0.35 });
    const mesh = new THREE.Mesh(geo, mat), back = new THREE.Mesh(geo, mat);
    mesh.position.y = back.position.y = height / 2 - 0.08; back.rotation.y = Math.PI;
    mesh.visible = back.visible = false;
    const pivot = new THREE.Group(); pivot.add(mesh, back);
    const holder = new THREE.Group(); holder.add(pivot);
    return { holder, pivot, mesh, back };
  }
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
    const big = id === 'school' ? 7.0 : ['dam', 'hakka', 'sankeng'].includes(id) ? 5.8 : 5.0;
    const st = cardStandee(big);
    // 地面是一階一階的：立牌放在它寬度範圍內「最高的那一階」上，旁邊較高的台階才不會把紙片切掉
    // 先取寬度內最高的一階；再看周圍一圈，旁邊還有更高的岸就最多再多墊一階（避免浮得太高）
    const hw = big * CARD_ASPECT * 0.5; let gy = heightAt(P[id].x, P[id].z), gyWide = gy;
    for (let a = 0; a < 6.28; a += 0.4) for (const rr of [0.5, 1, 1.4]) { const h = heightAt(P[id].x + Math.cos(a) * hw * rr, P[id].z + Math.sin(a) * hw * rr); if (rr <= 1) gy = Math.max(gy, h); gyWide = Math.max(gyWide, h); }
    gy = Math.min(gyWide, gy + STEP);
    st.holder.position.set(P[id].x, gy, P[id].z);
    st.mesh.userData.spot = st.back.userData.spot = id;
    // 立牌貼地的接觸陰影（暖褐色），取代原本的白色圓底座
    const disc = new THREE.Mesh(new THREE.PlaneGeometry(big * 0.95, big * 0.5), contactMat);
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.05; disc.renderOrder = 1; st.holder.add(disc);
    cardsGroup.add(st.holder);
    // 立牌固定朝南偏西（對著開場鏡頭），每張稍微歪一點；鏡頭轉開時只跟著轉一點點
    const home = -0.29 + (Math.random() - 0.5) * 0.4;
    cards[id] = { ...st, up: 0, target: 1, lastTarget: 1, delay: Math.random() * 1.2, big, disc, home, face: 0, yaw: home, ready: false, paint: () => spotCard(s.type, s.name, color), spring: new FlapSpring({ size: 0.45, jitter: Math.random() * 2 - 1 }) };
  });
  const cardMeshes = ids.flatMap((id) => [cards[id].mesh, cards[id].back]);
  function readyCard(id) {
    const c = cards[id]; if (c.ready) return;
    const t = tex(c.paint());
    c.mesh.material.map = t; c.mesh.material.needsUpdate = true;
    c.mesh.castShadow = true; c.mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: t, alphaTest: 0.35 });
    c.mesh.visible = c.back.visible = true; c.ready = true;
  }
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const FACE_LIM = 0.6;   // 立牌最多跟著鏡頭轉 34 度

  // ---------- 樹、房子、雲 ----------
  const deco = new THREE.Group(); scene.add(deco);
  const treeCvs = [0, 1, 2, 3, 4].map((k) => treeCanvas(k));
  const near = (x, z, r) => ids.some((id) => Math.hypot(P[id].x - x, P[id].z - z) < r);
  const billboards = [];
  const pieces = [];   // 會從地面「啪」一聲立起來的紙片：樹、房子
  // 交叉樹：兩張印好的樹卡互相插在一起（90 度），從哪個角度看都是立體的
  const treeMats = treeCvs.map((cvs) => {
    const t = tex(cvs);
    return { mat: new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.4, side: THREE.DoubleSide }), depth: new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: t, alphaTest: 0.4 }), aspect: cvs.width / cvs.height };
  });
  function crossTree(k, h, x, z, r, shadow) {
    const m = treeMats[k], w = h * m.aspect, geo = new THREE.PlaneGeometry(w, h); geo.translate(0, h / 2 - 0.06, 0);
    const pivot = new THREE.Group();
    for (let i = 0; i < 2; i++) {
      const p = new THREE.Mesh(geo, m.mat); p.rotation.y = i * Math.PI / 2; p.userData.piece = true;
      if (shadow) { p.castShadow = true; p.customDepthMaterial = m.depth; }
      pivot.add(p);
    }
    const holder = new THREE.Group(); holder.add(pivot); holder.position.set(x, heightAt(x, z), z); holder.rotation.y = r() * Math.PI;
    return { holder, pivot, lean: (r() - 0.5) * 0.06 };
  }
  // 摺盒房子：四面牆印好門窗，屋頂是紅瓦人字頂或平頂透天厝
  const houseMat = new Map();
  function houseBox(seed, x, z, r, shadow) {
    const f = houseFaces(seed), s = 0.82 + r() * 0.3;
    const w = (f.flat ? 1.15 : 1.7) * s, d = (f.flat ? 1.5 : 1.25) * s, h = (f.flat ? 0.62 * f.floors + 0.25 : 0.95) * s;
    if (!houseMat.has(seed)) {
      const L = (cvs) => new THREE.MeshLambertMaterial({ map: tex(cvs) });
      houseMat.set(seed, { front: L(f.front), side: L(f.side), roof: L(f.roof), top: L(f.top), wall: new THREE.MeshLambertMaterial({ color: f.wall }) });
    }
    const M = houseMat.get(seed);
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [M.side, M.side, M.top, M.wall, M.front, M.wall]); box.userData.piece = true;
    box.position.set(0, h / 2, d / 2);
    const pivot = new THREE.Group(); pivot.add(box);
    if (!f.flat) {   // 人字屋頂：三角形斷面沿著屋子長邊擠出
      const rh = 0.62 * s, ov = 0.14 * s, sh = new THREE.Shape([new THREE.Vector2(-d / 2 - ov, 0), new THREE.Vector2(d / 2 + ov, 0), new THREE.Vector2(0, rh)]);
      const g = new THREE.ExtrudeGeometry(sh, { depth: w + ov * 2, bevelEnabled: false }); g.translate(0, 0, -(w + ov * 2) / 2); g.rotateY(Math.PI / 2);
      const roof = new THREE.Mesh(g, [M.wall, M.roof]); roof.position.set(0, h, d / 2); roof.userData.piece = true;
      M.roof.map.wrapS = M.roof.map.wrapT = THREE.RepeatWrapping;
      if (shadow) roof.castShadow = true; roof.receiveShadow = true; pivot.add(roof);
    }
    box.castShadow = shadow; box.receiveShadow = true;
    pivot.position.z = -d / 2;                       // 摺線在房子後緣：躺平時往後倒
    const holder = new THREE.Group(); holder.add(pivot); holder.position.set(x, heightAt(x, z), z); holder.rotation.y = r() * Math.PI * 2;
    return { holder, pivot, lean: 0 };
  }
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
      const pc = crossTree(k, 1.6 + r() * 1.4, x, z, r, !small);
      deco.add(pc.holder); pieces.push(pc); n++;
    }
    // 聚落小房子
    const towns = [[-1, -16, 9, 16], [7, -43, 6, 10], [4, 3, 5, 6], [-12, -20, 6, 10], [-6, -45, 7, 8]];
    towns.forEach(([cx, cz, rx, cnt], ti) => {
      for (let i = 0, t = 0; i < cnt && t < 200; t++) {
        const x = cx + (r() - 0.5) * rx * 2, z = cz + (r() - 0.5) * rx * 2;
        if (rawHeight(x, z) < 1.1 || near(x, z, 2.8) || distPoly(x, z, CANAL) < 1) continue;
        const pc = houseBox(1 + ((ti * 5 + i) % 9), x, z, r, !small);
        deco.add(pc.holder); pieces.push(pc); i++;
      }
    });
  }
  const pieceMeshes = [];
  pieces.forEach((pc, i) => {
    pc.spring = new FlapSpring({ size: 0.3, jitter: Math.sin(i * 12.9898) }); pc.spring.set(1);
    pc.delay = 0.3 + Math.hypot(pc.holder.position.x, pc.holder.position.z) * 0.022 + (i % 7) * 0.03;
    pc.pivot.rotation.x = -Math.PI / 2 + pc.lean;
    pc.wob = 0; pc.wobAt = 0; pc.downAt = 0; pc.upAt = 0; pc.dir = Math.sign(Math.sin(i * 7.3)) || 1;
    pc.pivot.traverse((o) => { if (o.userData.piece) { o.userData.pc = pc; pieceMeshes.push(o); } });
    if (calm) { pc.spring.reset(1); pc.pivot.rotation.x = pc.lean; pc.done = true; }   // 不要動畫：一開始就站好
  });
  // 點到樹或房子：像用手指彈一下紙片，晃一晃再回彈；旁邊的也跟著輕輕晃
  let flickT = 0;
  function flick(pc, x, z) {
    if (clock.elapsedTime - flickT > 0.12) { flickT = clock.elapsedTime; onSound?.('flick'); }
    if (calm) { pc.wob = 0.35; pc.wobAt = clock.elapsedTime; return; }
    pc.wob = 1; pc.wobAt = clock.elapsedTime;
    for (const q of pieces) {
      if (q === pc) continue;
      const d = Math.hypot(q.holder.position.x - x, q.holder.position.z - z);
      if (d < 3.2) { q.wob = Math.max(q.wob, 0.55 * (1 - d / 3.2)); q.wobAt = clock.elapsedTime + d * 0.07; }
    }
  }
  // 換路線：整片紙景像翻書一樣倒下，再從新起點一圈圈立起來
  function refold(cx, cz) {
    if (calm) return;
    const t = clock.elapsedTime, ox = controls.target.x, oz = controls.target.z;
    for (const pc of pieces) {
      const hp = pc.holder.position;
      pc.delay = 0; pc.done = false;
      pc.downAt = t + Math.min(0.35, Math.hypot(hp.x - ox, hp.z - oz) * 0.006);
      pc.upAt = t + 0.75 + Math.hypot(hp.x - cx, hp.z - cz) * 0.014;
    }
  }

  // ---------- 白鷺鷥：在大漢溪與水庫上空慢慢盤旋 ----------
  const birds = [];
  {
    const paint = (w, h, fn) => { const c0 = document.createElement('canvas'); c0.width = w; c0.height = h; const c = c0.getContext('2d'); c.lineJoin = 'round'; fn(c); const t = new THREE.CanvasTexture(c0); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const edge = (c) => { c.strokeStyle = '#4a2e1f'; c.lineWidth = 3; c.stroke(); };
    const bodyT = paint(64, 160, (c) => {      // 從上往下看：身體、脖子、頭、黃嘴、黑腳
      c.strokeStyle = '#2d2a26'; c.lineWidth = 4; c.beginPath(); c.moveTo(26, 120); c.lineTo(24, 156); c.moveTo(38, 120); c.lineTo(40, 156); c.stroke();
      c.beginPath(); c.ellipse(32, 92, 15, 36, 0, 0, 7); c.fillStyle = '#fbf6ea'; c.fill(); edge(c);
      c.beginPath(); c.ellipse(32, 46, 6, 20, 0, 0, 7); c.fill(); edge(c);
      c.beginPath(); c.arc(32, 26, 9, 0, 7); c.fill(); edge(c);
      c.beginPath(); c.moveTo(28, 20); c.lineTo(32, 2); c.lineTo(36, 20); c.fillStyle = '#e8b43a'; c.fill();
    });
    const wingT = paint(160, 64, (c) => {
      c.beginPath(); c.moveTo(2, 18); c.quadraticCurveTo(80, 4, 156, 22); c.lineTo(140, 34); c.lineTo(150, 40); c.lineTo(128, 46); c.lineTo(134, 54); c.quadraticCurveTo(60, 60, 2, 46); c.closePath();
      c.fillStyle = '#fbf6ea'; c.fill(); edge(c);
      c.strokeStyle = 'rgba(150,130,110,.5)'; c.lineWidth = 2; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(60 + i * 20, 30); c.lineTo(70 + i * 22, 52); c.stroke(); }
    });
    const mk = (t, w, h, tx) => { const g = new THREE.PlaneGeometry(w, h); g.translate(tx, 0, 0); g.rotateX(Math.PI / 2); return [g, new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.4, side: THREE.DoubleSide }), new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: t, alphaTest: 0.4 })]; };
    const [bg, bm, bd] = mk(bodyT, 0.4, 1.0, 0), [wg, wm, wd] = mk(wingT, 1.15, 0.46, 0.575);
    const spots = [[16, 40, 14, 15, 0.16], [20, 4, 10, 13, -0.2], [6, 30, 18, 17, 0.12], [24, -24, 9, 12, 0.22]];
    spots.forEach(([cx, cz, R, y, w], i) => {
      const g = new THREE.Group(), body = new THREE.Mesh(bg, bm); g.add(body);
      const wl = new THREE.Group(), wr = new THREE.Group(), ml = new THREE.Mesh(wg, wm), mr = new THREE.Mesh(wg, wm);
      ml.scale.x = -1; wl.add(ml); wr.add(mr); wl.position.set(-0.12, 0.02, 0.05); wr.position.set(0.12, 0.02, 0.05); g.add(wl, wr);
      if (!small) for (const m of [body, ml, mr]) { m.castShadow = true; m.customDepthMaterial = m === body ? bd : wd; }
      g.scale.setScalar(1.1); scene.add(g);
      birds.push({ g, wl, wr, cx, cz, R, y, w, ph: i * 1.7 });
    });
  }

  // ---------- 魚：水庫和大漢溪裡的紙魚會跳出水面；活魚街掛著紙魚旗 ----------
  const FISH_KEYS = ['dt', 'cy', 'wl'];
  const fishTex = [0, 1, 2].map((k) => tex(fishCanvas(k)));
  const waterPts = [];
  for (let x = -30; x <= 30; x += 1.5) for (let z = -58; z <= 60; z += 1.5) if (rawHeight(x, z) < 0.3 && rawHeight(x + 2, z) < 0.4 && rawHeight(x - 2, z) < 0.4) waterPts.push([x, z]);
  const ringGeo = new THREE.RingGeometry(0.35, 0.5, 28); ringGeo.rotateX(-Math.PI / 2);
  const jumpers = [], rings = [];
  for (let i = 0; i < (small ? 4 : 7) && waterPts.length; i++) {
    const k = i % 3, t = fishTex[k];
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.85), new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.4, side: THREE.DoubleSide }));
    if (!small) { mesh.castShadow = true; mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: t, alphaTest: 0.4 }); }
    mesh.userData.fish = FISH_KEYS[k];
    const g = new THREE.Group(); g.add(mesh); g.visible = false; scene.add(g);
    jumpers.push({ g, mesh, k, wait: 1.5 + i * 1.3 + Math.random() * 3, t: -1, L: 3, H: 2.2, splashed: 0 });
  }
  function splash(x, z) {
    for (let j = 0; j < 2; j++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#fffaf0', transparent: true, opacity: 0.85, depthWrite: false }));
      m.position.set(x, WATER_Y + 0.03, z); m.renderOrder = 3; scene.add(m); rings.push({ m, age: -j * 0.18 });
    }
  }
  function stepFish(dt) {
    for (const f of jumpers) {
      if (f.t < 0) {
        if (calm) continue;   // 減少動態：魚不跳
        f.wait -= dt; if (f.wait > 0) continue;
        const [x, z] = waterPts[(Math.random() * waterPts.length) | 0];
        f.x = x; f.z = z; f.dir = Math.random() * Math.PI * 2; f.t = 0; f.splashed = 0;
        f.L = 2.4 + Math.random() * 1.4; f.H = 1.6 + Math.random() * 1.2; f.dur = 1.05 + Math.random() * 0.35;
        f.g.rotation.set(0, f.dir, 0); f.g.visible = true;
      }
      f.t += dt / f.dur;
      const t = Math.min(1, f.t), ux = Math.cos(f.dir), uz = -Math.sin(f.dir), d = (t - 0.5) * f.L;
      f.g.position.set(f.x + ux * d, WATER_Y - 0.35 + f.H * 4 * t * (1 - t), f.z + uz * d);
      f.mesh.rotation.z = Math.atan2(f.H * 4 * (1 - 2 * t), f.L) * 0.9;
      f.mesh.rotation.y = Math.sin(t * 22) * 0.18;   // 甩尾
      if (f.splashed === 0 && t > 0.08) { f.splashed = 1; splash(f.x - ux * f.L * 0.42, f.z - uz * f.L * 0.42); }
      if (f.splashed === 1 && t > 0.92) { f.splashed = 2; splash(f.x + ux * f.L * 0.42, f.z + uz * f.L * 0.42); }
      if (f.t >= 1) { f.t = -1; f.g.visible = false; f.wait = 4 + Math.random() * 7; }
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i]; r.age += dt; if (r.age < 0) { r.m.visible = false; continue; }
      r.m.visible = true; r.m.scale.setScalar(1 + r.age * 3.2); r.m.material.opacity = Math.max(0, 0.85 * (1 - r.age / 1.1));
      if (r.age > 1.1) { scene.remove(r.m); r.m.material.dispose(); rings.splice(i, 1); }
    }
  }
  // 活魚街的紙魚旗：三根竹竿，魚旗在風裡飄
  const flags = [];
  if (P.huoyu) {
    const pole = new THREE.MeshLambertMaterial({ color: '#8a6a3e' });
    [[-3.2, -1.6, 0], [3.0, -1.4, 1], [0.4, -3.4, 2]].forEach(([ox, oz, k], i) => {
      const x = P.huoyu.x + ox, z = P.huoyu.z + oz, y = heightAt(x, z), h = 4.6 + i * 0.5;
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, h, 8), pole); st.position.set(x, y + h / 2, z); st.castShadow = !small; scene.add(st);
      const geo = new THREE.PlaneGeometry(2.2, 1.1, 14, 1); geo.translate(-1.1, 0, 0);
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: fishTex[k], alphaTest: 0.4, side: THREE.DoubleSide }));
      m.userData.fish = FISH_KEYS[k];
      const g = new THREE.Group(); g.position.set(x, y + h - 0.7, z); g.rotation.y = 0.5 + i * 0.25; g.add(m); scene.add(g);
      if (!small) { m.castShadow = true; m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: fishTex[k], alphaTest: 0.4 }); }
      flags.push({ m, g, base: geo.attributes.position.array.slice(), ph: i * 1.7 });
    });
  }
  function stepFlags(t) {
    for (const f of flags) {
      const a = f.m.geometry.attributes.position, b = f.base, amp = calm ? 0.04 : 0.16;
      for (let i = 0; i < a.count; i++) { const x = b[i * 3]; a.array[i * 3 + 2] = Math.sin(t * 3.2 + x * 2.4 + f.ph) * amp * (-x / 2.2); }
      a.needsUpdate = true; f.g.rotation.y += (0.5 + Math.sin(t * 0.4 + f.ph) * 0.25 - f.g.rotation.y) * 0.02;
    }
  }
  const fishMeshes = [...jumpers.map((f) => f.mesh), ...flags.map((f) => f.m)];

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
  // 過水面時小人搭的載具：紅小船、竹筏、SUP、香蕉船、橡皮艇（wy＝小人高度，by＝載具高度）
  const VESSELS = [[0, 0.78, 0.67], [1, 1.2, 0.67], [2, 1.2, 0.67], [3, 1.12, 0.67], [4, 1.0, 0.67]].map(([k, wy, by]) => { const v = standee(vesselCanvas(k), 1.5); v.holder.position.z = k === 0 || k === 4 ? 0.35 : 0.05; v.holder.visible = false; v.wy = wy; v.by = by; return v; });
  let boat = VESSELS[0], wetSegs = [];
  const wShadow = new THREE.Mesh(new THREE.CircleGeometry(0.7, 24), new THREE.MeshBasicMaterial({ color: '#3a2a1a', transparent: true, opacity: 0.22, depthWrite: false }));
  wShadow.rotation.x = -Math.PI / 2;
  const actor = new THREE.Group(); actor.add(walker.holder, bus.holder, ...VESSELS.map((v) => v.holder), wShadow); actor.visible = false; scene.add(actor);

  let route = null, curve = null, total = 0, sPos = 0, stopS = [], stopIdx = -1, playing = false, pauseT = 0, follow = false, busEnd = 0;
  let visit = null, lastUser = -99, finished = false, held = false, onBoat = false;
  const VISIT_T = innerWidth < 900 ? 6.8 : 6.2;
  const schoolP = P.school;
  controls.addEventListener('start', () => { lastUser = clock.elapsedTime; });

  const routeFishGeo = (() => {
    const f = new THREE.Shape();
    f.moveTo(0.36, 0); f.quadraticCurveTo(0.12, 0.21, -0.16, 0.07); f.lineTo(-0.36, 0.19); f.lineTo(-0.29, 0); f.lineTo(-0.36, -0.19); f.lineTo(-0.16, -0.07); f.quadraticCurveTo(0.12, -0.21, 0.36, 0);
    const g = new THREE.ExtrudeGeometry(f, { depth: 0.07, bevelEnabled: false }); g.rotateX(-Math.PI / 2); return g;
  })();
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
    // 找出會經過水面的路段（前後各多留一小段、相近的合併），每段搭不同的水上載具
    wetSegs = []; { const isW = (x) => { const q = curve.getPointAt(Math.min(1, x / total)); return rawHeight(q.x, q.z) < WATER_Y + 0.35; };
      let st = null; for (let x = Math.max(busEnd, 0); x <= total; x += 0.3) { const w = isW(x); if (w && st === null) st = x; if (!w && st !== null) { if (wetSegs.length && st - wetSegs.at(-1)[1] < 3) wetSegs.at(-1)[1] = x; else wetSegs.push([st, x]); st = null; } }
      if (st !== null) wetSegs.push([st, total]); wetSegs = wetSegs.filter((g) => g[1] - g[0] > 1.2).map((g, i) => [g[0] - 1, g[1] + 1, (i * 2 + (route && route.id.length)) % VESSELS.length]); }
    // 路線上的小紙魚：一隻隻朝前進方向游，跟著小魚走就對了（走讀魚鄉）
    const m1 = new THREE.MeshLambertMaterial({ color: r.color }), m2 = new THREE.MeshLambertMaterial({ color: '#fffaf0' });
    for (let s = 0.4; s < total; s += 0.75) {
      const u = s / total, p = curve.getPointAt(u), tg = curve.getTangentAt(u), d = new THREE.Mesh(routeFishGeo, s < busEnd ? m2 : m1);
      d.position.set(p.x, Math.max(heightAt(p.x, p.z), WATER_Y) + 0.03, p.z); d.rotation.y = Math.atan2(-tg.z, tg.x);
      d.receiveShadow = true; d.castShadow = !small; routeGroup.add(d);
    }
    // 起點旗
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.4, 4), new THREE.MeshLambertMaterial({ color: r.color }));
    flag.position.set(way.at(-1).x, heightAt(way.at(-1).x, way.at(-1).z) + 0.8, way.at(-1).z); routeGroup.add(flag);
  }

  let prevState = false;
  function setRoute(id, { autoplay = true } = {}) {
    route = ROUTES.find((r) => r.id === id) || null;
    controls.autoRotate = !route && !calm;
    if (!route) {
      if (prevState) refold(2, 2);
      prevState = true;
      routeGroup.clear(); actor.visible = false; playing = false; follow = false; stopIdx = -1; visit = null; finished = false;
      ids.forEach((k) => { cards[k].target = 1; });
      flyTo(new THREE.Vector3(2, 0, 2), new THREE.Vector3(-24, 62, 90));
      onProgress?.(null);
      return;
    }
    if (prevState) refold(schoolP.x, schoolP.z);
    prevState = true;
    buildRoute(route);
    ids.forEach((k) => { cards[k].target = k === 'school' ? 1 : 0; cards[k].delay = 0; });
    sPos = 0; stopIdx = -1; pauseT = 1.4; actor.visible = true; follow = true; visit = null; finished = false;
    placeActor(0);
    const p = actor.position;
    flyTo(new THREE.Vector3(p.x, p.y + 1.4, p.z), homeCam(p), 2.2);
    playing = autoplay;
    onProgress?.({ route, frac: 0, stopIdx: -1 });
  }

  let fly = null;
  function flyTo(target, camPos, dur = 1.6) { if (calm) dur = Math.min(dur, 0.5); fly = { t: 0, dur, t0: controls.target.clone(), c0: camera.position.clone(), t1: target, c1: camPos }; }

  function placeActor(s) {
    const p = curve.getPointAt(Math.min(1, s / total));
    const y = Math.max(heightAt(p.x, p.z), WATER_Y);
    actor.position.set(p.x, y, p.z);
    const isBus = s < busEnd - 0.5;
    const seg = isBus ? null : wetSegs.find((g) => s >= g[0] && s <= g[1]);
    onBoat = !!seg; boat = seg ? VESSELS[seg[2]] : boat;
    walker.holder.visible = !isBus; bus.holder.visible = isBus; VESSELS.forEach((v) => { v.holder.visible = onBoat && v === boat; });
    wShadow.scale.setScalar(isBus ? 1.8 : 1); wShadow.position.y = 0.1;
  }

  function goStop(i) {
    if (!route) return;
    i = Math.max(-1, Math.min(stopS.length - 1, i));
    sPos = i < 0 ? 0 : stopS[i]; stopIdx = i; pauseT = i < 0 ? 0 : VISIT_T;
    route.stops.forEach((id, k) => { if (k <= i + 1) cards[id].target = 1; });
    placeActor(sPos); finished = false;
    if (i >= 0) { startVisit(route.stops[i], i); onArrive?.(route.stops[i], i); }
    else endVisit();
    onProgress?.({ route, frac: sPos / total, stopIdx: i });
  }

  // 跟拍：低角度、靠近小人，像跟著同學一起在街上散步
  function homeCam(p) { return new THREE.Vector3(p.x - 4, p.y + 9, p.z + 14.5); }
  // 到站：鏡頭飛到立牌前，輕輕左右搖晃
  function startVisit(id, i) {
    const c = cards[id]; if (!c) return;
    const cp = c.holder.position, big = c.big;
    const tgt = new THREE.Vector3(cp.x, cp.y + big * 0.5, cp.z);
    let dx = actor.position.x - cp.x, dz = actor.position.z - cp.z;
    const cy = camYaw(); dx += Math.sin(cy) * 3; dz += Math.cos(cy) * 3;
    const L = Math.hypot(dx, dz) || 1;
    // 鏡頭停在立牌正面附近（立牌不會整張轉過來，所以鏡頭去配合立牌）
    let ang = Math.atan2(dx / L, dz / L), diff = wrapA(ang - (c.home + c.face));
    if (Math.abs(diff) > Math.PI / 2) { c.face = c.face ? 0 : Math.PI; diff = wrapA(ang - (c.home + c.face)); }
    ang = c.home + c.face + Math.max(-0.35, Math.min(0.35, diff));
    visit = { id, i, tgt, ang, dist: big * 1.9 + 4, t0: clock.elapsedTime + 1.8, sway: false };
    flyTo(tgt, visitPos(0), 1.8);
    later(1.9, () => { if (visit && visit.id === id) visit.sway = true; });
    later(0.9, () => burst(id));
    wiggle(id);
  }
  function visitPos(a) {
    const v = visit, ang = v.ang + a, el = 0.26;
    return new THREE.Vector3(v.tgt.x + Math.sin(ang) * Math.cos(el) * v.dist, v.tgt.y + Math.sin(el) * v.dist, v.tgt.z + Math.cos(ang) * Math.cos(el) * v.dist);
  }
  function endVisit() {
    visit = null; follow = true;
    const p = actor.position; flyTo(new THREE.Vector3(p.x, p.y + 1.4, p.z), homeCam(p), 1.5);
  }
  const sched = [];
  function later(sec, fn) { sched.push({ t: clock.elapsedTime + sec, fn }); }

  // ---------- 景點小動畫：香煙、落葉、泡泡、音符、愛心、星星 ----------
  const PTEX = {};
  function partTex(kind) {
    if (PTEX[kind]) return PTEX[kind];
    const c0 = document.createElement('canvas'); c0.width = c0.height = 64; const c = c0.getContext('2d');
    if (kind === 'smoke') { const g = c.createRadialGradient(32, 32, 2, 32, 32, 30); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(235,228,215,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }
    else if (kind === 'leaf') { c.fillStyle = '#e2692f'; c.beginPath(); c.moveTo(32, 4); c.quadraticCurveTo(62, 30, 32, 60); c.quadraticCurveTo(2, 30, 32, 4); c.fill(); c.strokeStyle = '#a8401c'; c.lineWidth = 3; c.beginPath(); c.moveTo(32, 8); c.lineTo(32, 58); c.stroke(); }
    else if (kind === 'bubble') { c.strokeStyle = '#4fa6cf'; c.lineWidth = 5; c.beginPath(); c.arc(32, 32, 24, 0, 7); c.stroke(); c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(24, 22, 6, 0, 7); c.fill(); }
    else if (kind === 'note') { c.font = '900 52px serif'; c.fillStyle = '#c8463a'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('\u266A', 32, 34); }
    else if (kind === 'heart') { c.fillStyle = '#ff6f7d'; c.beginPath(); c.moveTo(32, 56); c.bezierCurveTo(-6, 30, 14, 2, 32, 20); c.bezierCurveTo(50, 2, 70, 30, 32, 56); c.fill(); }
    else { c.fillStyle = '#ffcf3f'; c.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 11 : 28, a = i / 10 * Math.PI * 2 - Math.PI / 2; c.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } c.fill(); }
    const t = new THREE.CanvasTexture(c0); t.colorSpace = THREE.SRGBColorSpace; return (PTEX[kind] = t);
  }
  const ACT = { temple: 'smoke', shrine: 'smoke', hall: 'smoke', food: 'smoke', maple: 'leaf', park: 'leaf', trail: 'leaf', garden: 'leaf', lawn: 'leaf', yiyuan: 'leaf', pavilion: 'leaf', gate: 'leaf', stream: 'bubble', dam: 'bubble', weir: 'bubble', canal: 'bubble', washing: 'bubble', fish: 'bubble', bridge: 'bubble', power: 'sparkle', school: 'note', hakka: 'note', oldstreet: 'note', caring: 'heart', eec: 'heart', dorm: 'heart' };
  const parts = [];
  function burst(id) {
    const c = cards[id]; if (!c) return;
    const kind = ACT[SPOTS[id].type] || 'sparkle', p = c.holder.position, s = c.holder.scale.x, n = kind === 'smoke' ? 12 : 16;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: partTex(kind), transparent: true, depthWrite: false, opacity: 0 }));
      const up = kind === 'leaf' ? c.big * s * 1.05 : c.big * s * (0.5 + Math.random() * 0.45);
      m.position.set(p.x + (Math.random() - 0.5) * c.big * s * 0.75, p.y + up, p.z + (Math.random() - 0.5) * 1.2);
      const size = (kind === 'smoke' ? 1.0 : 0.5) * (0.7 + Math.random() * 0.6) * Math.max(1, s * 0.8);
      m.scale.setScalar(size); m.visible = false; scene.add(m);
      const v = kind === 'leaf' ? new THREE.Vector3((Math.random() - 0.5) * 1.2, -0.7 - Math.random() * 0.5, (Math.random() - 0.5) * 0.6)
        : new THREE.Vector3((Math.random() - 0.5) * 1.1, 0.8 + Math.random() * 1.2, (Math.random() - 0.5) * 0.6);
      parts.push({ m, v, age: -i * 0.08, life: 2.4 + Math.random(), size, grow: kind === 'smoke' ? 1.2 : 0, wob: kind === 'leaf' ? 1.6 : 0.35, ph: Math.random() * 6 });
    }
  }
  function wiggle(id) { const c = cards[id]; if (c && !calm) c.wig = 1; }

  // ---------- 互動 ----------
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  let downAt = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; controls.autoRotate = false; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hit = ray.intersectObjects(cardMeshes, false).find((h) => cards[h.object.userData.spot]?.ready);
    if (hit) { const id = hit.object.userData.spot; wiggle(id); burst(id); onSelect?.(id); focusSpot(id, false); return; }
    const fh = ray.intersectObjects(fishMeshes, false).find((h) => h.object.parent.visible);
    if (fh) { onSound?.('flick'); onFish?.(fh.object.userData.fish); return; }
    const ph = ray.intersectObjects(pieceMeshes, false)[0];
    if (ph) { const pc = ph.object.userData.pc; flick(pc, pc.holder.position.x, pc.holder.position.z); }
  });
  let hoverT = 0, hoverPc = null;
  renderer.domElement.addEventListener('pointermove', (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hit = ray.intersectObjects(cardMeshes, false)[0];
    renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
    hovered = hit ? hit.object.userData.spot : null;
    // 滑鼠滑過樹和房子也會輕輕晃（每 0.1 秒最多檢查一次，觸控螢幕不做）
    if (hit || e.pointerType !== 'mouse' || e.buttons || performance.now() - hoverT < 100) return;
    hoverT = performance.now();
    const pc = ray.intersectObjects(pieceMeshes, false)[0]?.object.userData.pc || null;
    if (pc && pc !== hoverPc && pc.done && pc.wob < 0.2) { pc.wob = calm ? 0.25 : 0.6; pc.wobAt = clock.elapsedTime; }
    hoverPc = pc;
  });
  let hovered = null;

  function focusSpot(id, move = true) {
    const p = P[id]; if (!p) return;
    cards[id].target = 1;
    if (move) { follow = false; playing = false; visit = null; wiggle(id); later(1.2, () => burst(id)); flyTo(new THREE.Vector3(p.x, 2.5, p.z), new THREE.Vector3(p.x - 5, 11, p.z + 16)); }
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

  // ---------- 自動畫質：舊平板跑不動時，先降解析度、再關陰影 ----------
  if (forceHQ) { try { localStorage.removeItem('pw-quality'); } catch { /* 無痕 */ } }
  let quality = 0, perfT = 0, perfN = 0, perfBad = 0, perfStart = 0, perfGood = 0;
  try { quality = Math.min(2, +localStorage.getItem('pw-quality') || 0); } catch { /* 無痕 */ }
  function applyQuality(q, save) {
    quality = q; probing = false;
    if (q >= 1) { renderer.setPixelRatio(Math.min(devicePixelRatio, 1)); lens.enabled = false; }
    if (q >= 2) {
      renderer.setPixelRatio(Math.min(devicePixelRatio, 0.8));
      renderer.shadowMap.enabled = false; sun.castShadow = false;
      scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    }
    renderer.setSize(container.clientWidth, container.clientHeight); lens.setSize();
    if (save) { try { localStorage.setItem('pw-quality', String(q)); } catch { /* 無痕 */ } onQuality?.(q); }
  }
  if (quality) applyQuality(quality, false);
  else if (weak && !forceHQ) {
    // 省電起步：先不開模糊、解析度低一點；量到連續 5 秒都很順，再升級成完整畫質
    probing = true; lens.enabled = false;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25)); renderer.setSize(container.clientWidth, container.clientHeight); lens.setSize();
  }
  function upgrade() {
    probing = false; lens.enabled = !noLens;
    renderer.setPixelRatio(fullPR); renderer.setSize(container.clientWidth, container.clientHeight); lens.setSize();
  }
  function watchPerf(raw, t) {
    // 背景分頁或切換視窗時影格會很慢，那些不算；只量正常播放時的速度
    if (quality >= 2 || raw > 0.25 || document.visibilityState !== 'visible') { perfT = perfN = 0; return; }
    if (!perfStart) perfStart = t; if (t - perfStart < 4) return;
    perfT += raw; perfN++;
    if (perfT >= 2.5) {
      const fps = perfN / perfT; perfT = perfN = 0;
      if (probing) { perfGood = fps >= 45 ? perfGood + 1 : 0; if (perfGood >= 2) { perfGood = 0; upgrade(); perfStart = t; return; } }
      perfBad = fps < 26 ? perfBad + 1 : 0;
      if (perfBad >= 2) { perfBad = 0; applyQuality(quality + 1, true); }
    }
  }

  // ---------- 動畫迴圈 ----------
  const clock = new THREE.Clock(); let frameT = 0, frame = 0, statT = 0;
  const inset = { x: 0, y: 0, cx: 0, cy: 0 };
  const camYaw = () => Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
  function tick() {
    const raw = clock.getDelta(), dt = Math.min(raw, 0.05), t = clock.elapsedTime;
    watchPerf(raw, t);
    if (fly) {
      fly.t += dt / fly.dur; const k = fly.t >= 1 ? 1 : 1 - Math.pow(1 - fly.t, 3);
      controls.target.lerpVectors(fly.t0, fly.t1, k); camera.position.lerpVectors(fly.c0, fly.c1, k);
      if (fly.t >= 1) fly = null;
    }
    // 走路
    if (route && playing) {
      if (pauseT > 0) {
        if (!held) pauseT -= dt;   // 語音導覽還在念，就等念完再出發
        if (pauseT <= 0) {
          if (stopIdx >= stopS.length - 1 && stopIdx >= 0) { playing = false; finished = true; onFinish?.(route); }
          else if (visit) endVisit();
        }
      } else {
        const spd = sPos < busEnd ? 9 : 3.2;
        const ns = sPos + spd * dt;
        const nextStop = stopIdx + 1 < stopS.length ? stopS[stopIdx + 1] : total;
        if (ns >= nextStop && stopIdx + 1 < stopS.length) {
          sPos = nextStop; stopIdx++; pauseT = VISIT_T; startVisit(route.stops[stopIdx], stopIdx); onArrive?.(route.stops[stopIdx], stopIdx);
        } else sPos = Math.min(total, ns);
        if (sPos >= total - 0.01 && stopIdx >= stopS.length - 1 && pauseT <= 0) { playing = false; if (!finished) { finished = true; onFinish?.(route); } }
        placeActor(sPos);
        onProgress?.({ route, frac: sPos / total, stopIdx, playing });
      }
    }
    if (route) {
      // 接近的景點立起來
      const ap = actor.position;
      route.stops.forEach((id) => { if (Math.hypot(P[id].x - ap.x, P[id].z - ap.z) < 9) cards[id].target = 1; });
      const idle = t - lastUser > 5;   // 使用者轉完鏡頭 5 秒後，慢慢回到舒服的角度
      if (follow && !fly && !visit) {
        const d = new THREE.Vector3(ap.x, ap.y + 1.4, ap.z).sub(controls.target).multiplyScalar(Math.min(1, dt * 2.5));
        controls.target.add(d); camera.position.add(d);
        if (idle) camera.position.lerp(homeCam(ap), Math.min(1, dt * 0.9));
      }
      if (visit && visit.sway && !fly && idle && !calm) {
        controls.target.lerp(visit.tgt, Math.min(1, dt * 1.5));
        camera.position.lerp(visitPos(Math.sin((t - visit.t0) * 0.55) * 0.16), Math.min(1, dt * 1.4));
      }
      // 狀態卡：下一站與剩下步數
      statT -= dt;
      if (onStatus && statT <= 0) {
        statT = 0.2;
        const ni = stopIdx + 1;
        if (finished) onStatus({ done: true, route });
        else if (ni < stopS.length) {
          const left = Math.max(0, stopS[ni] - sPos);
          onStatus({ route, next: route.stops[ni], idx: ni, steps: Math.round(left * 40 / 0.6), meters: Math.round(left * 40), bus: sPos < busEnd - 0.5, at: visit ? visit.id : null, playing });
        } else onStatus({ route, at: visit ? visit.id : null, last: true, playing });
      }
      if (onBoat) { walker.mesh.material.map = walkTex[0]; const bob = calm ? 0 : Math.sin(t * 2.2) * 0.05; walker.mesh.position.y = boat.wy + bob; boat.mesh.position.y = boat.by + bob; }
      else if (playing && pauseT <= 0) { frameT += dt; if (frameT > 0.22) { frameT = 0; frame ^= 1; walker.mesh.material.map = walkTex[frame]; } walker.mesh.position.y = 1.05 + (calm ? 0 : Math.abs(Math.sin(t * 9)) * 0.12); }
      else walker.mesh.position.y = 1.05;
      sky(Math.min(1, sPos / Math.max(total, 1)));
    }
    // 立牌的圖：每格最多畫 8 毫秒，按照立起的先後慢慢畫好（開場不會卡一下）
    if (cardQueue.length) {
      const t0 = performance.now();
      while (cardQueue.length && performance.now() - t0 < 8) readyCard(cardQueue.shift());
    }
    // 立牌彈起；朝向固定，鏡頭轉開時只跟著轉一點（轉到背面就換看背面）
    const yaw = camYaw();
    const elev = Math.asin(Math.min(1, Math.max(0, (camera.position.y - controls.target.y) / camera.position.distanceTo(controls.target))));
    const lean = elev * 0.75; // 鏡頭越高，立牌越往後仰，正面對著鏡頭才不會被壓扁
    for (const id of ids) {
      const c = cards[id];
      if (c.delay > 0) { c.delay -= dt; continue; }
      if (!c.ready) { readyCard(id); const q = cardQueue.indexOf(id); if (q >= 0) cardQueue.splice(q, 1); }
      if (c.target === 1 && c.lastTarget === 0 && c.up < 0.5) cardPop++;
      c.lastTarget = c.target;
      if (calm) { c.up += (c.target - c.up) * Math.min(1, dt * 5); c.spring.reset(c.target ? Math.min(1, c.up) : 0); }
      else { c.spring.set(c.target); c.up = c.spring.step(dt); }   // 像立體書：快速立起、多翻一點再抖兩下停住
      const e = c.up;
      c.pivot.rotation.x = -((1 - e) * Math.PI / 2 * 0.98 + e * lean);
      let diff = wrapA(yaw - (c.home + c.face));
      if (Math.abs(diff) > Math.PI / 2 + 0.3) { c.face = c.face ? 0 : Math.PI; diff = wrapA(yaw - (c.home + c.face)); }
      const want = c.home + c.face + Math.max(-FACE_LIM, Math.min(FACE_LIM, diff));
      c.yaw += wrapA(want - c.yaw) * Math.min(1, dt * 4);
      c.holder.rotation.y = c.yaw;
      // 鏡頭越遠，立牌放越大（全覽時也看得清楚）
      const far = Math.min(2.1, Math.max(1, camera.position.distanceTo(c.holder.position) / 45));
      const hs = (hovered === id ? 1.1 : 1) * far; c.holder.scale.setScalar(c.holder.scale.x + (hs - c.holder.scale.x) * 0.2);
      if (c.wig > 0) { c.wig = Math.max(0, c.wig - dt * 0.8); c.pivot.rotation.z = Math.sin(t * 15) * 0.13 * c.wig; } else if (c.pivot.rotation.z) c.pivot.rotation.z = 0;
      const near = route ? Math.min(1, Math.max(0.42, (camera.position.distanceTo(c.holder.position) - 5) / 7)) : 1; // 擋在鏡頭前的立牌變透明
      c.mesh.material.opacity = Math.min(1, 0.35 + 0.65 * e) * near;
    }
    if (cardPop) { onSound?.('fold'); cardPop = 0; }
    // 樹和房子：開場依離中心的距離，一圈圈從地面立起；換路線時先倒下再立起；被點到會晃
    for (const pc of pieces) {
      if (pc.wob > 0 && t >= pc.wobAt) {
        const k = t - pc.wobAt;
        pc.pivot.rotation.z = Math.sin(k * 15) * Math.exp(-k * 3.2) * 0.2 * pc.wob * pc.dir;
        if (k > 1.6) { pc.wob = 0; pc.pivot.rotation.z = 0; }
      }
      if (pc.done) continue;
      if (pc.downAt && t >= pc.downAt) { pc.downAt = 0; pc.spring.set(0); }
      if (pc.upAt && t >= pc.upAt) { pc.upAt = 0; pc.spring.set(1); }
      if (pc.delay > 0) { pc.delay -= dt; continue; }
      const e = pc.spring.step(dt);
      pc.pivot.rotation.x = -(1 - e) * Math.PI / 2 + pc.lean;
      if (pc.spring.atRest && !pc.downAt && !pc.upAt && pc.spring.target === 1) pc.done = true;
    }
    for (const b of birds) {
      const a = b.ph + t * b.w, x = b.cx + Math.cos(a) * b.R, z = b.cz + Math.sin(a) * b.R * 0.7;
      const vx = -Math.sin(a) * Math.sign(b.w), vz = Math.cos(a) * 0.7 * Math.sign(b.w);
      b.g.position.set(x, b.y + Math.sin(t * 0.7 + b.ph) * 0.6, z);
      b.g.rotation.y = Math.atan2(vx, vz);
      const glide = calm ? 0 : Math.sin(t * 0.45 + b.ph) > -0.2 ? 1 : 0.12, f = Math.sin(t * 5.5 + b.ph * 3) * 0.55 * glide + 0.08;
      b.wl.rotation.z = -f; b.wr.rotation.z = f;
    }
    // 移軸鏡頭的清楚帶子跟著主角（到站時跟著立牌）
    if (lens.enabled) {
      focusV.copy(route ? (visit ? visit.tgt : actor.position) : controls.target);
      if (route && !visit) focusV.y += 1;
      focusV.project(camera); lens.focus((focusV.y + 1) / 2, dt);
    }
    actor.rotation.y = yaw;
    // 鏡頭從高處往下看時，小人、小船、巴士也像立牌一樣往後仰、並放大一點，才不會被壓成一小片
    for (const o of [walker, bus, ...VESSELS]) o.pivot.rotation.x = -lean;
    actor.scale.setScalar(Math.min(1.8, Math.max(1, camera.position.distanceTo(actor.position) / 26)));
    for (const b of billboards) b.rotation.y = yaw;
    stepFish(dt); stepFlags(t);
    for (const cl of clouds) { cl.position.x += cl.userData.v * dt; if (cl.position.x > 75) cl.position.x = -75; }
    wtex.offset.x = t * 0.004; wtex.offset.y = Math.sin(t * 0.3) * 0.01;
    for (let i = sched.length - 1; i >= 0; i--) if (t >= sched[i].t) { const f = sched[i].fn; sched.splice(i, 1); f(); }
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i]; q.age += dt;
      if (q.age < 0) continue;
      const k = q.age / q.life;
      if (k >= 1) { scene.remove(q.m); q.m.material.dispose(); parts.splice(i, 1); continue; }
      q.m.visible = true;
      q.m.position.addScaledVector(q.v, dt); q.m.position.x += Math.sin(t * 3 + q.ph) * q.wob * dt;
      q.m.scale.setScalar(q.size * (1 + q.grow * k));
      q.m.material.opacity = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
      q.m.material.rotation += dt * q.wob * 0.8;
    }
    // 說明卡擋住時，把畫面中心挪開（景點不被遮住）
    inset.cx += (inset.x - inset.cx) * Math.min(1, dt * 4); inset.cy += (inset.y - inset.cy) * Math.min(1, dt * 4);
    { const w = container.clientWidth, h = container.clientHeight;
      if (Math.abs(inset.cx) < 0.5 && Math.abs(inset.cy) < 0.5) { if (camera.view && camera.view.enabled) camera.clearViewOffset(); }
      else camera.setViewOffset(w, h, inset.cx, inset.cy, w, h); }
    controls.update();
    lens.render(scene, camera, t);
    requestAnimationFrame(tick);
  }

  // 剛開場：立牌一張張從地上立起（學校那張先畫好，其他的照順序慢慢畫）
  ids.forEach((id) => { cards[id].up = 0; cards[id].delay = 0.4 + Math.hypot(P[id].x, P[id].z) * 0.025; });
  readyCard('school');
  const cardQueue = ids.filter((id) => !cards[id].ready).sort((a, b) => cards[a].delay - cards[b].delay);
  let cardPop = 0;
  tick();
  onReady?.();

  new ResizeObserver(() => {
    const w = container.clientWidth, h = container.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h); lens.setSize(); camera.aspect = w / h; camera.updateProjectionMatrix();
  }).observe(container);

  return {
    setRoute, goStop,
    play() { if (!route) return; if (finished) { goStop(-1); pauseT = 1; } else if (visit && pauseT <= 0) endVisit(); playing = true; follow = true; },
    pause() { playing = false; },
    toggle() { if (playing) this.pause(); else this.play(); return playing; },
    isPlaying: () => playing,
    next() { if (route) { playing = false; goStop(stopIdx + 1); follow = true; } },
    prev() { if (route) { playing = false; goStop(stopIdx - 1); follow = true; } },
    focusSpot, overview() { follow = false; visit = null; playing = false; flyTo(new THREE.Vector3(2, 0, 2), new THREE.Vector3(-24, 62, 90)); },
    setInset(x, y) { inset.x = x; inset.y = y; },
    hold(v) { held = !!v; },
    get quality() { return quality; },
    burst, wiggle,
    followMe() { follow = true; visit = null; lastUser = -99; const p = actor.position; if (route) flyTo(new THREE.Vector3(p.x, p.y + 1.4, p.z), homeCam(p), 1.4); },
    get route() { return route; },
  };
}
