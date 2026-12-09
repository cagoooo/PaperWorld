// 紙雕插畫產生器：所有景物都用 Canvas 即時「剪」出來，不依賴外部圖片。
// 技巧：每一片色塊都帶一點陰影，看起來就像一層一層疊起來的色紙。

const SANS = '"Noto Sans TC","Microsoft JhengHei",sans-serif';
const SERIF = '"Noto Serif TC","PMingLiU",serif';

// 畫布一律放在記憶體（willReadFrequently）：剪紙邊要把像素讀回來，放在顯示卡上讀回很慢（測試機 33 張立牌 3.0 秒 → 0.6 秒）
export function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d', { willReadFrequently: true }); return c; }
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash(s) { let h = 2166136261; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

function sh(c, on = true, k = 1) {
  if (on) { c.shadowColor = `rgba(70,45,20,${0.28 * k})`; c.shadowBlur = 6 * k; c.shadowOffsetX = 1.5 * k; c.shadowOffsetY = 3.5 * k; }
  else { c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetX = 0; c.shadowOffsetY = 0; }
}
function poly(c, pts, fill) { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fillStyle = fill; c.fill(); }
function rect(c, x, y, w, h, fill, r = 0) { c.beginPath(); if (r) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); c.fillStyle = fill; c.fill(); }
function circ(c, x, y, r, fill) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); }
function ell(c, x, y, rx, ry, fill) { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); }
function line(c, x0, y0, x1, y1, col, w = 2) { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.stroke(); }
function txt(c, s, x, y, size, col, font = SANS, weight = 900) { c.font = `${weight} ${size}px ${font}`; c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, x, y); }

// ---------- 共用小零件 ----------
function mound(c, col = '#9fc47c', y = 455, w = 230) {
  c.beginPath(); c.moveTo(256 - w, 500); c.bezierCurveTo(256 - w * 0.8, y - 18, 256 + w * 0.8, y - 18, 256 + w, 500); c.closePath();
  c.fillStyle = col; c.fill();
}
function tree(c, x, y, s = 1, col = '#5f9a55') {
  rect(c, x - 5 * s, y - 40 * s, 10 * s, 42 * s, '#7a5434');
  circ(c, x, y - 62 * s, 30 * s, col); circ(c, x - 22 * s, y - 45 * s, 22 * s, shade(col, 0.12)); circ(c, x + 22 * s, y - 47 * s, 22 * s, shade(col, -0.1));
}
function pine(c, x, y, s = 1, col = '#4f8a5b') {
  rect(c, x - 4 * s, y - 20 * s, 8 * s, 22 * s, '#6d4a2e');
  for (let i = 0; i < 3; i++) poly(c, [[x, y - (95 - i * 22) * s], [x - (30 + i * 6) * s, y - (40 - i * 8) * s - 10 * s], [x + (30 + i * 6) * s, y - (40 - i * 8) * s - 10 * s]], shade(col, i * 0.07));
}
function maple(c, x, y, s = 1, col = '#d9552f') {
  rect(c, x - 5 * s, y - 36 * s, 10 * s, 38 * s, '#6d4a2e');
  const r = rng(hash(col + x));
  for (let i = 0; i < 7; i++) { const a = r() * Math.PI * 2, d = r() * 24 * s; circ(c, x + Math.cos(a) * d, y - 66 * s + Math.sin(a) * d * 0.7, (16 + r() * 10) * s, shade(col, (r() - 0.5) * 0.3)); }
}
function figure(c, x, y, s = 1, col = '#e0703a') {
  rect(c, x - 9 * s, y - 34 * s, 18 * s, 26 * s, col, 6 * s); circ(c, x, y - 44 * s, 10 * s, '#f2c9a0');
  rect(c, x - 8 * s, y - 10 * s, 6 * s, 12 * s, '#3c4a63'); rect(c, x + 2 * s, y - 10 * s, 6 * s, 12 * s, '#3c4a63');
}
function lantern(c, x, y, s = 1) { line(c, x, y - 16 * s, x, y - 8 * s, '#6b4b2b', 2); ell(c, x, y + 6 * s, 11 * s, 14 * s, '#e0453a'); rect(c, x - 7 * s, y - 9 * s, 14 * s, 4 * s, '#f0c046'); rect(c, x - 7 * s, y + 18 * s, 14 * s, 4 * s, '#f0c046'); }
function water(c, x, y, w, h, col = '#5fb2d6') {
  rect(c, x, y, w, h, col, 10); sh(c, false);
  for (let i = 0; i < 5; i++) { const yy = y + 10 + i * (h - 16) / 5; line(c, x + 18 + (i % 2) * 20, yy, x + w * 0.45 + (i % 2) * 20, yy, 'rgba(255,255,255,.55)', 3); }
  sh(c);
}
export function shade(hex, a) {
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = a < 0 ? 0 : 255, t = Math.abs(a); r = Math.round(r + (f - r) * t); g = Math.round(g + (f - g) * t); b = Math.round(b + (f - b) * t);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}
function swallowRoof(c, x0, x1, y, h, col, ridge = '#3f8f6a') {
  const cx = (x0 + x1) / 2;
  c.beginPath(); c.moveTo(x0 - 26, y + h); c.quadraticCurveTo(x0 + 10, y + h * 0.55, x0 + 24, y + 6);
  c.lineTo(x1 - 24, y + 6); c.quadraticCurveTo(x1 - 10, y + h * 0.55, x1 + 26, y + h); c.closePath(); c.fillStyle = col; c.fill();
  // 燕尾
  poly(c, [[x0 + 10, y + 8], [x0 - 18, y - 26], [x0 + 34, y - 2]], ridge); poly(c, [[x1 - 10, y + 8], [x1 + 18, y - 26], [x1 - 34, y - 2]], ridge);
  rect(c, x0 + 18, y - 4, x1 - x0 - 36, 12, ridge, 4);
  circ(c, cx, y - 14, 10, '#f0c046');
}
function windows(c, x, y, cols, rows, w, h, gx, gy, col = '#7cb7d8') { for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) rect(c, x + i * (w + gx), y + j * (h + gy), w, h, col, 3); }

// ---------- 各類景物 ----------
const DRAW = {
  school(c) {
    mound(c, '#a9cf86'); tree(c, 70, 440, 1.1); tree(c, 446, 440, 1.0, '#6aa35e');
    rect(c, 96, 230, 320, 210, '#f6e7c6', 6); rect(c, 86, 214, 340, 26, '#c8463a', 6);
    windows(c, 116, 256, 6, 3, 34, 30, 16, 22, '#8cc4e0');
    rect(c, 216, 170, 80, 270, '#efdcb4', 4); poly(c, [[206, 172], [256, 128], [306, 172]], '#c8463a');
    circ(c, 256, 206, 22, '#fffaf0'); sh(c, false); line(c, 256, 206, 256, 192, '#333', 3); line(c, 256, 206, 266, 210, '#333', 3); sh(c);
    rect(c, 234, 380, 44, 60, '#8a5a35', 4);
    rect(c, 186, 236, 140, 34, '#2f6f9e', 6); sh(c, false); txt(c, '石門國小', 256, 254, 24, '#fff'); sh(c);
    line(c, 380, 440, 380, 120, '#8b8b8b', 5); poly(c, [[382, 122], [440, 136], [382, 152]], '#e0453a');
    // 魚形校徽小旗
    ell(c, 140, 200, 26, 12, '#f08a3c'); poly(c, [[112, 200], [96, 188], [96, 212]], '#f08a3c'); circ(c, 152, 197, 3, '#fff');
  },
  fish(c) {
    mound(c, '#d7c08f');
    rect(c, 90, 240, 332, 200, '#f1d9b0', 6); rect(c, 78, 220, 356, 30, '#6a5844', 4);
    for (let i = 0; i < 8; i++) rect(c, 96 + i * 40, 250, 40, 30, i % 2 ? '#fff6e6' : '#d9483b');
    rect(c, 120, 300, 90, 140, '#8a5a35', 4); rect(c, 240, 300, 150, 80, '#9fd0e6', 4);
    // 大魚招牌
    ell(c, 256, 150, 120, 56, '#f08a3c'); poly(c, [[136, 150], [80, 104], [80, 196]], '#f08a3c');
    ell(c, 270, 160, 80, 28, '#f7b066'); circ(c, 336, 136, 12, '#fff'); circ(c, 338, 136, 6, '#222');
    sh(c, false); txt(c, '活魚', 248, 152, 46, '#7a2a14'); sh(c);
    lantern(c, 110, 290); lantern(c, 402, 290);
  },
  garden(c) {
    mound(c, '#a9cf86');
    for (const [x, col] of [[120, '#f2c94c'], [200, '#e0703a'], [380, '#5aa0c8']]) { poly(c, [[x - 44, 380], [x, 340], [x + 44, 380]], col); rect(c, x - 40, 380, 80, 50, '#fff6e6', 3); }
    rect(c, 220, 260, 150, 120, '#c99a6b', 4); poly(c, [[204, 266], [295, 200], [386, 266]], '#4b4f5a');
    rect(c, 270, 320, 44, 60, '#6d4a2e', 3); windows(c, 232, 290, 2, 1, 30, 26, 100, 0, '#f2e2b8');
    tree(c, 70, 450, 1.2); tree(c, 450, 450, 1.1, '#6aa35e');
    rect(c, 150, 180, 120, 40, '#2f6f9e', 8); sh(c, false); txt(c, '十一份', 210, 200, 26, '#fff'); sh(c);
  },
  caring(c) {
    mound(c, '#a9cf86');
    rect(c, 130, 260, 252, 180, '#f6d3c6', 6); poly(c, [[110, 268], [256, 160], [402, 268]], '#c8463a');
    rect(c, 230, 350, 52, 90, '#8a5a35', 4); windows(c, 156, 300, 1, 1, 50, 44, 0, 0, '#9fd0e6'); windows(c, 306, 300, 1, 1, 50, 44, 0, 0, '#9fd0e6');
    // 愛心
    c.beginPath(); c.moveTo(256, 250); c.bezierCurveTo(200, 210, 220, 170, 256, 196); c.bezierCurveTo(292, 170, 312, 210, 256, 250); c.fillStyle = '#ff6f7d'; c.fill();
    figure(c, 90, 450, 1.3, '#7b9e5a'); figure(c, 430, 450, 1.3, '#c27a3a');
  },
  lawn(c) {
    mound(c, '#8fc46e', 420, 250);
    rect(c, 246, 230, 26, 210, '#7a5434');
    for (const [x, y, r] of [[256, 170, 90], [170, 210, 66], [345, 205, 70], [215, 130, 60], [305, 130, 60]]) circ(c, x, y, r, '#4f8f4f');
    sh(c, false); for (let i = 0; i < 9; i++) line(c, 190 + i * 16, 250, 190 + i * 16, 300 + (i % 3) * 26, '#6b4a2e', 3); sh(c);
    rect(c, 380, 400, 80, 12, '#a0703f', 3); rect(c, 388, 412, 6, 22, '#6d4a2e'); rect(c, 446, 412, 6, 22, '#6d4a2e');
    figure(c, 110, 450, 1.1, '#e0703a'); figure(c, 140, 455, 1.0, '#5a8fd0');
  },
  dorm(c) {
    mound(c, '#b8cf8e');
    for (const [x, w] of [[40, 210], [262, 210]]) {
      rect(c, x, 300, w, 140, '#9b6b44', 3); sh(c, false); for (let i = 1; i < 12; i++) line(c, x, 300 + i * 11.5, x + w, 300 + i * 11.5, 'rgba(60,35,20,.35)', 2); sh(c);
      poly(c, [[x - 16, 306], [x + w / 2, 226], [x + w + 16, 306]], '#4a4f58');
      windows(c, x + 22, 330, 3, 1, 44, 50, 18, 0, '#f2e6c6'); rect(c, x + w / 2 - 20, 390, 40, 50, '#5a3a22', 2);
    }
    pine(c, 250, 450, 1.1);
  },
  temple(c) {
    mound(c, '#d2c29a');
    rect(c, 90, 280, 332, 160, '#d9573f', 4); rect(c, 90, 420, 332, 20, '#b8a07a');
    swallowRoof(c, 100, 412, 200, 86, '#c64433');
    rect(c, 206, 320, 100, 120, '#7a2a1e', 4); rect(c, 212, 326, 42, 110, '#e0b04a', 3); rect(c, 258, 326, 42, 110, '#e0b04a', 3);
    rect(c, 216, 296, 80, 22, '#203a5c', 3); sh(c, false); txt(c, '宮', 256, 307, 16, '#f0c046'); sh(c);
    rect(c, 120, 320, 60, 60, '#e7c27a', 4); rect(c, 332, 320, 60, 60, '#e7c27a', 4);
    lantern(c, 186, 310); lantern(c, 326, 310);
    rect(c, 238, 450, 36, 20, '#8a6a4a', 3);
  },
  shrine(c) {
    mound(c, '#a9cf86');
    rect(c, 246, 180, 24, 230, '#7a5434'); circ(c, 256, 150, 100, '#4f8f4f'); circ(c, 170, 190, 60, '#5c9a55'); circ(c, 345, 190, 60, '#467f47');
    rect(c, 190, 330, 132, 100, '#d9573f', 4); swallowRoof(c, 196, 316, 286, 50, '#c64433');
    rect(c, 226, 360, 60, 70, '#7a2a1e', 3); sh(c, false); txt(c, '伯公', 256, 395, 22, '#f0c046'); sh(c);
    rect(c, 230, 430, 52, 16, '#8a6a4a', 3);
  },
  hakka(c) {
    mound(c, '#a9cf86');
    rect(c, 70, 270, 372, 170, '#f3ead8', 6);
    poly(c, [[50, 280], [256, 170], [462, 280]], '#7d5a8c');
    // 客家花布帶
    rect(c, 70, 290, 372, 40, '#d33a4a'); sh(c, false);
    for (let i = 0; i < 9; i++) { const x = 92 + i * 42; circ(c, x, 310, 10, '#ff9fb0'); circ(c, x, 310, 4, '#ffe066'); circ(c, x + 16, 300, 5, '#3f9a5b'); } sh(c);
    windows(c, 96, 350, 5, 1, 50, 60, 22, 0, '#9fd0e6'); rect(c, 226, 350, 60, 90, '#8a5a35', 3);
    for (const [x, y] of [[60, 190], [452, 200], [120, 160]]) { for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; circ(c, x + Math.cos(a) * 9, y + Math.sin(a) * 9, 8, '#fffdf6'); } circ(c, x, y, 5, '#e8b4c0'); }
  },
  yiyuan(c) {
    mound(c, '#a9cf86');
    ell(c, 200, 410, 150, 42, '#69b6d8'); sh(c, false); line(c, 110, 405, 180, 405, 'rgba(255,255,255,.6)', 3); line(c, 200, 420, 270, 420, 'rgba(255,255,255,.6)', 3); sh(c);
    rect(c, 300, 300, 10, 120, '#8a3a2a'); rect(c, 400, 300, 10, 120, '#8a3a2a'); rect(c, 290, 380, 130, 14, '#a0703f');
    swallowRoof(c, 296, 414, 250, 54, '#4a4f58', '#4a4f58');
    ell(c, 110, 450, 40, 22, '#9a9a8a'); pine(c, 90, 440, 1.2); tree(c, 450, 445, 1.0);
  },
  gate(c) {
    mound(c, '#a9cf86');
    rect(c, 90, 200, 40, 240, '#b8a07a', 4); rect(c, 382, 200, 40, 240, '#b8a07a', 4);
    rect(c, 70, 170, 372, 60, '#2f6f9e', 8); sh(c, false); txt(c, '石門水庫', 256, 200, 36, '#fff'); sh(c);
    rect(c, 200, 330, 110, 100, '#f6e7c6', 4); rect(c, 190, 318, 130, 18, '#c8463a', 4); windows(c, 214, 350, 2, 1, 36, 34, 14, 0, '#9fd0e6');
    line(c, 320, 400, 420, 380, '#e0453a', 8); sh(c, false); for (let i = 0; i < 4; i++) line(c, 330 + i * 25, 398 - i * 5, 342 + i * 25, 396 - i * 5, '#fff', 8); sh(c);
    pine(c, 40, 450, 0.9); pine(c, 470, 450, 0.9);
  },
  maple(c) {
    mound(c, '#b6c98a');
    c.beginPath(); c.moveTo(200, 500); c.quadraticCurveTo(260, 420, 240, 330); c.lineTo(280, 330); c.quadraticCurveTo(310, 420, 320, 500); c.closePath(); c.fillStyle = '#e8d3a5'; c.fill();
    maple(c, 120, 420, 1.6, '#d9552f'); maple(c, 400, 420, 1.5, '#e98a2c'); maple(c, 250, 330, 1.2, '#e6b836'); maple(c, 60, 470, 1.0, '#c9402e'); maple(c, 460, 470, 1.1, '#d9552f');
    figure(c, 270, 460, 1.2, '#3f7fbf');
  },
  pavilion(c) {
    c.beginPath(); c.moveTo(20, 500); c.quadraticCurveTo(256, 230, 492, 500); c.closePath(); c.fillStyle = '#8fbf72'; c.fill();
    rect(c, 196, 260, 12, 110, '#b33a2a'); rect(c, 304, 260, 12, 110, '#b33a2a'); rect(c, 186, 360, 140, 14, '#a0703f');
    swallowRoof(c, 180, 332, 200, 70, '#c64433');
    rect(c, 214, 140, 84, 60, '#e7c27a', 3); swallowRoof(c, 208, 304, 100, 50, '#c64433');
    pine(c, 90, 470, 1.1); pine(c, 420, 470, 1.2);
  },
  dam(c) {
    rect(c, 0, 120, 512, 120, '#5fb2d6'); sh(c, false); for (let i = 0; i < 4; i++) line(c, 40 + i * 110, 150 + (i % 2) * 40, 110 + i * 110, 150 + (i % 2) * 40, 'rgba(255,255,255,.6)', 3); sh(c);
    poly(c, [[0, 100], [90, 60], [170, 110], [0, 140]], '#6fa56a'); poly(c, [[512, 100], [420, 70], [340, 112], [512, 140]], '#5d955c');
    poly(c, [[30, 236], [482, 236], [430, 420], [82, 420]], '#d8cdb5'); rect(c, 24, 222, 464, 20, '#b9ad95', 4);
    sh(c, false); for (let i = 1; i < 6; i++) { const y = 236 + i * 30; line(c, 30 + i * 9, y, 482 - i * 9, y, 'rgba(120,100,70,.35)', 3); } sh(c);
    for (let i = 0; i < 4; i++) { rect(c, 150 + i * 56, 250, 38, 150, '#e9e2d2', 3); rect(c, 154 + i * 56, 300, 30, 100, '#7cc3e0', 2); }
    rect(c, 0, 420, 512, 92, '#5fb2d6'); sh(c, false); line(c, 120, 455, 220, 455, 'rgba(255,255,255,.6)', 4); line(c, 280, 475, 400, 475, 'rgba(255,255,255,.6)', 4); sh(c);
  },
  power(c) {
    c.beginPath(); c.moveTo(0, 220); c.quadraticCurveTo(160, 160, 300, 330); c.lineTo(300, 500); c.lineTo(0, 500); c.closePath(); c.fillStyle = '#8fbf72'; c.fill();
    for (let i = 0; i < 2; i++) { c.save(); c.translate(70 + i * 40, 220); c.rotate(0.62); rect(c, 0, 0, 260, 24, '#7f8fa3', 12); c.restore(); }
    rect(c, 250, 320, 210, 130, '#e9e2d2', 4); rect(c, 240, 304, 230, 22, '#2f6f9e', 4); windows(c, 270, 344, 4, 1, 36, 40, 12, 0, '#9fd0e6');
    poly(c, [[372, 120], [340, 200], [368, 200], [350, 270], [410, 180], [380, 180], [404, 120]], '#ffcc33');
    rect(c, 0, 450, 512, 62, '#5fb2d6');
  },
  park(c) {
    mound(c, '#9fcb7a', 440, 250);
    c.beginPath(); c.moveTo(150, 512); c.quadraticCurveTo(250, 420, 330, 360); c.lineTo(360, 370); c.quadraticCurveTo(300, 440, 260, 512); c.closePath(); c.fillStyle = '#efdcb0'; c.fill();
    tree(c, 110, 400, 1.6); tree(c, 400, 380, 1.4, '#6aa35e'); pine(c, 260, 330, 1.1); tree(c, 470, 470, 0.9);
    rect(c, 300, 430, 90, 12, '#a0703f', 3); rect(c, 308, 442, 6, 22, '#6d4a2e'); rect(c, 376, 442, 6, 22, '#6d4a2e');
    for (let i = 0; i < 8; i++) circ(c, 60 + i * 22, 470 + (i % 2) * 8, 7, ['#ff8fa3', '#ffd166', '#fff'][i % 3]);
  },
  weir(c) {
    rect(c, 0, 160, 512, 140, '#5fb2d6'); poly(c, [[0, 150], [120, 120], [200, 160], [0, 170]], '#6fa56a'); poly(c, [[512, 150], [380, 118], [300, 160], [512, 170]], '#5d955c');
    rect(c, 0, 290, 512, 40, '#d8cdb5'); for (let i = 0; i < 7; i++) rect(c, 20 + i * 72, 270, 40, 70, '#c2b69c', 4);
    rect(c, 0, 330, 512, 182, '#6fbde0'); sh(c, false);
    for (let i = 0; i < 26; i++) line(c, 12 + i * 19, 334, 12 + i * 19, 372 + (i % 3) * 10, 'rgba(255,255,255,.8)', 4);
    for (let i = 0; i < 4; i++) line(c, 60 + i * 120, 420 + (i % 2) * 30, 140 + i * 120, 420 + (i % 2) * 30, 'rgba(255,255,255,.55)', 4); sh(c);
  },
  eec(c) {
    mound(c, '#a9cf86');
    rect(c, 80, 270, 352, 170, '#f3ead8', 6); poly(c, [[60, 280], [452, 230], [452, 262], [60, 300]], '#5aa45e');
    for (let i = 0; i < 5; i++) { c.save(); c.translate(130 + i * 60, 262 - i * 7.5); c.rotate(-0.13); rect(c, 0, -18, 50, 14, '#2e4f7a', 2); c.restore(); }
    windows(c, 104, 320, 5, 1, 48, 60, 18, 0, '#9fd0e6'); rect(c, 226, 380, 60, 60, '#8a5a35', 3);
    c.beginPath(); c.moveTo(256, 120); c.quadraticCurveTo(330, 140, 300, 220); c.quadraticCurveTo(220, 220, 256, 120); c.fillStyle = '#4fae5c'; c.fill();
    sh(c, false); line(c, 300, 220, 262, 132, '#2f7a3d', 3); sh(c);
  },
  trail(c) {
    c.beginPath(); c.moveTo(0, 512); c.lineTo(0, 300); c.quadraticCurveTo(256, 140, 512, 260); c.lineTo(512, 512); c.closePath(); c.fillStyle = '#8fbf72'; c.fill();
    for (let i = 0; i < 9; i++) { const t = i / 8; rect(c, 140 + t * 210 - 40, 470 - t * 260, 90 - t * 30, 22, '#bdb4a0', 6); }
    for (const x of [60, 90, 440, 470]) { rect(c, x, 140, 8, 330, '#6ea548'); sh(c, false); for (let k = 0; k < 6; k++) line(c, x + 4, 180 + k * 50, x + (k % 2 ? 40 : -32), 160 + k * 50, '#7fbf5a', 5); sh(c); }
    const fx = 300, fy = 360; figure(c, fx, fy, 1.5, '#3e6fa3');
    line(c, fx - 60, fy - 66, fx + 60, fy - 66, '#8a5a35', 5);
    for (const x of [fx - 56, fx + 56]) { line(c, x, fy - 66, x - 10, fy - 28, '#6b4b2b', 2); line(c, x, fy - 66, x + 10, fy - 28, '#6b4b2b', 2); rect(c, x - 18, fy - 30, 36, 26, '#c9a15a', 6); }
  },
  oldstreet(c) {
    mound(c, '#d2c29a');
    const cols = ['#c8603f', '#b8563a', '#cf6b48'];
    for (let i = 0; i < 3; i++) {
      const x = 46 + i * 144;
      rect(c, x, 220, 132, 220, cols[i], 2);
      poly(c, [[x - 4, 222], [x + 20, 176], [x + 112, 176], [x + 136, 222]], shade(cols[i], -0.15));
      circ(c, x + 66, 186, 16, '#f2e2b8');
      for (let k = 0; k < 2; k++) { c.beginPath(); c.moveTo(x + 14 + k * 58, 440); c.lineTo(x + 14 + k * 58, 340); c.arc(x + 39 + k * 58, 340, 25, Math.PI, 0); c.lineTo(x + 64 + k * 58, 440); c.closePath(); c.fillStyle = '#5a3a2a'; c.fill(); }
      windows(c, x + 18, 250, 2, 1, 40, 44, 16, 0, '#f2e6c6');
    }
    lantern(c, 120, 330); lantern(c, 260, 330); lantern(c, 400, 330);
  },
  washing(c) {
    mound(c, '#a9cf86', 440, 250);
    rect(c, 60, 300, 392, 150, '#b7ad98', 10); rect(c, 80, 318, 170, 114, '#6fbde0', 6); rect(c, 266, 318, 166, 114, '#5a9ab8', 6);
    sh(c, false); txt(c, '白', 165, 375, 42, 'rgba(255,255,255,.9)'); txt(c, '黑', 349, 375, 42, 'rgba(30,40,50,.7)'); sh(c);
    line(c, 40, 150, 470, 170, '#8a6a4a', 3);
    for (const [x, col] of [[100, '#ff8fa3'], [170, '#fffdf6'], [250, '#7cb0e0'], [330, '#ffd166'], [400, '#9fd27a']]) poly(c, [[x - 24, 156 + (x - 40) / 22], [x + 24, 158 + (x - 40) / 22], [x + 20, 230], [x - 20, 230]], col);
    rect(c, 0, 360, 60, 24, '#6fbde0', 8);
  },
  hall(c, name) {
    mound(c, '#d2c29a');
    rect(c, 30, 320, 120, 120, '#f0e2c4', 3); rect(c, 362, 320, 120, 120, '#f0e2c4', 3);
    poly(c, [[20, 326], [90, 286], [160, 326]], '#a9553f'); poly(c, [[352, 326], [422, 286], [492, 326]], '#a9553f');
    rect(c, 150, 270, 212, 170, '#f6e7c6', 3); swallowRoof(c, 156, 356, 196, 80, '#a9553f', '#7a3a2a');
    rect(c, 220, 340, 72, 100, '#7a2a1e', 3); rect(c, 196, 340, 16, 96, '#d9483b'); rect(c, 300, 340, 16, 96, '#d9483b');
    rect(c, 186, 290, 140, 40, '#1f3552', 4); sh(c, false); txt(c, name.slice(0, 3), 256, 310, 26, '#f0c046', SERIF); sh(c);
    windows(c, 60, 350, 1, 1, 60, 50, 0, 0, '#d8c39a'); windows(c, 392, 350, 1, 1, 60, 50, 0, 0, '#d8c39a');
  },
  food(c) {
    mound(c, '#d2c29a');
    rect(c, 60, 330, 392, 22, '#a0703f', 6); rect(c, 80, 352, 14, 100, '#7a5434'); rect(c, 418, 352, 14, 100, '#7a5434');
    ell(c, 160, 300, 90, 40, '#d9b46a'); ell(c, 160, 290, 80, 30, '#e8cc8a');
    for (const [x, y] of [[120, 282], [160, 272], [200, 284], [140, 298], [182, 300]]) ell(c, x, y, 20, 14, '#5f9a3e');
    for (const [x, y] of [[300, 300], [350, 296], [400, 304]]) { ell(c, x, y, 26, 22, '#fffaf0'); circ(c, x, y - 22, 6, '#f0e6d0'); }
    for (let i = 0; i < 5; i++) rect(c, 180 + i * 6, 200 - i * 14, 150 - i * 12, 16, i % 2 ? '#fff3d6' : '#b5793e', 4);
    sh(c, false); for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(300 + i * 50, 250); c.bezierCurveTo(290 + i * 50, 220, 320 + i * 50, 200, 305 + i * 50, 170); c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 5; c.stroke(); } sh(c);
  },
  canal(c) {
    mound(c, '#9fcb7a', 400, 270);
    poly(c, [[150, 512], [230, 220], [300, 220], [370, 512]], '#c9c0aa');
    poly(c, [[175, 512], [245, 222], [285, 222], [345, 512]], '#5fb2d6');
    sh(c, false); for (let i = 0; i < 6; i++) { const y = 260 + i * 42, t = (y - 220) / 292; line(c, 250 + (i % 2) * 10 - t * 40, y, 270 + (i % 2) * 10 - t * 20, y + 14, 'rgba(255,255,255,.7)', 4); } sh(c);
    rect(c, 220, 190, 90, 40, '#7f8fa3', 4); rect(c, 214, 160, 12, 60, '#5e6b7a'); rect(c, 304, 160, 12, 60, '#5e6b7a');
    tree(c, 90, 420, 1.3); tree(c, 430, 410, 1.2, '#6aa35e');
    rect(c, 360, 300, 110, 34, '#2f6f9e', 6); sh(c, false); txt(c, '石門大圳', 415, 317, 20, '#fff'); sh(c);
  },
  stream(c) {
    c.beginPath(); c.moveTo(0, 512); c.lineTo(0, 260); c.quadraticCurveTo(140, 180, 256, 230); c.quadraticCurveTo(380, 170, 512, 250); c.lineTo(512, 512); c.closePath(); c.fillStyle = '#7fb466'; c.fill();
    c.beginPath(); c.moveTo(220, 240); c.bezierCurveTo(300, 320, 150, 380, 220, 512); c.lineTo(340, 512); c.bezierCurveTo(260, 400, 380, 320, 290, 240); c.closePath(); c.fillStyle = '#69b6d8'; c.fill();
    for (const [x, y, r] of [[230, 330, 20], [300, 420, 26], [200, 470, 18], [320, 300, 14]]) ell(c, x, y, r, r * 0.7, '#a8a29a');
    pine(c, 80, 330, 1.3, '#3f7a4f'); pine(c, 140, 360, 1.0, '#4f8a5b'); tree(c, 420, 340, 1.4, '#4f8f4f'); pine(c, 470, 400, 1.1, '#3f7a4f');
    for (const x of [60, 400, 460]) { sh(c, false); for (let k = 0; k < 5; k++) line(c, x, 470, x - 30 + k * 15, 430, '#4f9a4f', 4); sh(c); }
  },
  bridge(c) {
    c.beginPath(); c.moveTo(0, 300); c.quadraticCurveTo(80, 250, 130, 300); c.lineTo(130, 512); c.lineTo(0, 512); c.fillStyle = '#8fbf72'; c.fill();
    c.beginPath(); c.moveTo(512, 300); c.quadraticCurveTo(432, 250, 382, 300); c.lineTo(382, 512); c.lineTo(512, 512); c.fillStyle = '#7fb466'; c.fill();
    rect(c, 120, 380, 272, 132, '#5fb2d6');
    c.beginPath(); c.moveTo(70, 300); c.lineTo(442, 300); c.lineTo(442, 330); c.lineTo(400, 330); c.quadraticCurveTo(256, 230, 112, 330); c.lineTo(70, 330); c.closePath(); c.fillStyle = '#d9483b'; c.fill();
    c.beginPath(); c.moveTo(108, 330); c.quadraticCurveTo(256, 236, 404, 330); c.quadraticCurveTo(256, 268, 108, 330); c.fillStyle = '#b8352c'; c.fill();
    rect(c, 70, 270, 372, 10, '#d9483b', 3); for (let i = 0; i < 12; i++) rect(c, 76 + i * 32, 278, 8, 24, '#d9483b');
    sh(c, false); line(c, 160, 440, 240, 440, 'rgba(255,255,255,.6)', 4); line(c, 270, 470, 350, 470, 'rgba(255,255,255,.6)', 4); sh(c);
    tree(c, 50, 300, 1.0); tree(c, 470, 300, 1.0, '#6aa35e');
  },
};

// 剪紙邊（參考 xikhar/papercraft 的做法）：輪廓外一圈細細的深褐色刀口線，
// 只有朝光的左上緣內側有一道淡淡的亮邊；不再用一整圈白邊（那會像貼紙）
// 紙紋小磚：只畫一次，之後每張立牌直接鋪上去（原本每張都重新點 2600 個點，舊平板很慢）
let GRAIN = null;
function grainTile() {
  if (GRAIN) return GRAIN;
  const S = 256, g = cv(S, S), c = g.getContext('2d'), r = rng(7);
  for (let a = 1; a <= 6; a++) { c.fillStyle = `rgba(90,60,30,${a * 0.01})`; for (let i = 0; i < 70; i++) c.fillRect(r() * S, r() * S, 1.6, 1.6); }
  return (GRAIN = g);
}
function sticker(src, pad = 3) {
  const W = src.width, H = src.height;
  // 1) 只取不透明的部分當輪廓（圖層的柔和陰影不算）
  const img = src.getContext('2d').getImageData(0, 0, W, H), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const on = d[i + 3] > 120; d[i] = 74; d[i + 1] = 46; d[i + 2] = 31; d[i + 3] = on ? 255 : 0; }
  const mask = cv(W, H); mask.getContext('2d').putImageData(img, 0, 0);
  // 2) 往外擴一點，就是刀口線
  const cut = cv(W, H), k = cut.getContext('2d');
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; k.drawImage(mask, Math.cos(a) * pad, Math.sin(a) * pad); }
  k.drawImage(mask, 0, 0);
  const out = cv(W, H), o = out.getContext('2d');
  o.drawImage(cut, 0, 0); o.drawImage(src, 0, 0);
  o.globalCompositeOperation = 'destination-in'; o.drawImage(cut, 0, 0); o.globalCompositeOperation = 'source-over';
  // 3) 朝光那一側的亮邊
  const lip = cv(W, H), l = lip.getContext('2d'), s = Math.max(2, pad * 0.9);
  l.drawImage(mask, 0, 0); l.globalCompositeOperation = 'destination-out'; l.drawImage(mask, s, s);
  l.globalCompositeOperation = 'source-in'; l.fillStyle = 'rgba(255,247,228,.62)'; l.fillRect(0, 0, W, H);
  o.drawImage(lip, 0, 0);
  // 紙紋
  o.save(); o.globalCompositeOperation = 'source-atop'; o.fillStyle = o.createPattern(grainTile(), 'repeat'); o.fillRect(0, 0, W, H); o.restore();
  return out;
}

const ART_CACHE = new Map();
/** 產生一張景點立牌：上方插畫、下方名牌 */
export function spotCard(type, name, color = '#c8463a', num = '') {
  const key = type + name + color + num;
  if (ART_CACHE.has(key)) return ART_CACHE.get(key);
  const W = 560, H = 700;
  const art = cv(W, H), c = art.getContext('2d');
  c.translate(24, 20); sh(c); (DRAW[type] || DRAW.park)(c, name); c.setTransform(1, 0, 0, 1, 0, 0);
  // 名牌
  sh(c);
  const fs = name.length > 7 ? 40 : 50;
  c.font = `900 ${fs}px ${SERIF}`; const tw = Math.min(c.measureText(name).width, 430);
  const bw = tw + (num ? 110 : 70), bx = (W - bw) / 2, by = 560;
  rect(c, bx, by, bw, 88, '#fffaf0', 12);
  rect(c, bx, by, bw, 10, color, 4);
  sh(c, false);
  if (num) { circ(c, bx + 50, by + 49, 26, color); txt(c, num, bx + 50, by + 50, 30, '#fff', SANS); }
  c.font = `900 ${fs}px ${SERIF}`; c.fillStyle = '#2d2a26'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(name, bx + (num ? 50 + 40 : 35) + tw / 2, by + 50, 430);
  const out = sticker(art, 4);
  ART_CACHE.set(key, out);
  return out;
}

// ---------- 小人、巴士、樹、雲 ----------
export function walkerCanvas(frame = 0) {
  const W = 220, H = 330, c0 = cv(W, H), c = c0.getContext('2d'); sh(c);
  const sw = frame ? 1 : -1;
  // 腿
  c.save(); c.translate(98, 220); c.rotate(0.25 * sw); rect(c, -11, 0, 22, 80, '#3c4a63', 8); rect(c, -14, 72, 30, 16, '#333', 6); c.restore();
  c.save(); c.translate(124, 220); c.rotate(-0.25 * sw); rect(c, -11, 0, 22, 80, '#34405a', 8); rect(c, -14, 72, 30, 16, '#333', 6); c.restore();
  // 書包
  rect(c, 128, 120, 58, 86, '#e0453a', 14);
  // 身體
  rect(c, 70, 110, 84, 120, '#f2c14e', 22);
  c.save(); c.translate(80, 130); c.rotate(0.35 * sw); rect(c, -12, 0, 22, 78, '#f2c14e', 10); circ(c, -1, 82, 11, '#f2c9a0'); c.restore();
  // 頭
  circ(c, 112, 70, 50, '#f2c9a0'); c.beginPath(); c.arc(112, 62, 52, Math.PI * 1.02, Math.PI * 1.98); c.fillStyle = '#2d2a26'; c.fill();
  // 黃帽
  c.beginPath(); c.arc(112, 52, 54, Math.PI, 0); c.fillStyle = '#ffd23f'; c.fill(); rect(c, 40, 46, 120, 14, '#f0b72a', 7);
  sh(c, false); circ(c, 96, 78, 5, '#2d2a26'); circ(c, 130, 78, 5, '#2d2a26'); circ(c, 86, 92, 7, 'rgba(255,120,120,.45)'); circ(c, 140, 92, 7, 'rgba(255,120,120,.45)');
  c.beginPath(); c.arc(113, 92, 10, 0.2, Math.PI - 0.2); c.strokeStyle = '#2d2a26'; c.lineWidth = 3; c.stroke();
  return sticker(c0, 3);
}
export function busCanvas() {
  const W = 420, H = 240, c0 = cv(W, H), c = c0.getContext('2d'); sh(c);
  rect(c, 20, 40, 380, 150, '#f2c14e', 26); rect(c, 20, 140, 380, 24, '#e0703a');
  windows(c, 50, 62, 5, 1, 56, 56, 12, 0, '#9fd0e6');
  circ(c, 100, 196, 28, '#333'); circ(c, 320, 196, 28, '#333'); circ(c, 100, 196, 12, '#bbb'); circ(c, 320, 196, 12, '#bbb');
  sh(c, false); txt(c, '石門國小 走讀專車', 210, 152, 18, '#fff');
  return sticker(c0, 3);
}
// 水上載具（紙雕風）：0 紅小船 1 竹筏 2 SUP 立槳板 3 香蕉船 4 橡皮艇；載具畫在畫布下半部，小人站／坐在上面
export function vesselCanvas(kind = 0) {
  if (kind === 0) return boatCanvas();
  const W = 520, H = 200, c0 = cv(W, H), c = c0.getContext('2d'); sh(c);
  if (kind === 1) { // 竹筏：一排竹子綁在一起
    for (let i = 0; i < 6; i++) { const x = 40 + i * 74; rect(c, x, 150, 66, 40, i % 2 ? '#c9b25a' : '#b89e48', 18); rect(c, x + 6, 156, 54, 8, 'rgba(255,255,255,.35)', 4); }
    rect(c, 30, 160, 460, 10, '#8a5a2b', 4); rect(c, 30, 182, 460, 10, '#8a5a2b', 4);
  } else if (kind === 2) { // SUP
    poly(c, [[30, 176], [60, 156], [470, 156], [498, 176], [470, 192], [60, 192]], '#37b6c9');
    rect(c, 150, 158, 220, 12, '#fff3dc', 6); rect(c, 60, 176, 400, 6, '#1f8ea0', 3);
    line(c, 410, 30, 330, 176, '#8a5a2b', 7); poly(c, [[415, 20], [452, 28], [434, 64], [398, 54]], '#e8833f');
  } else if (kind === 3) { // 香蕉船
    c.beginPath(); c.moveTo(20, 160); c.quadraticCurveTo(260, 230, 500, 150); c.quadraticCurveTo(260, 168, 20, 160); c.closePath(); c.fillStyle = '#ffd23f'; c.fill();
    c.beginPath(); c.moveTo(20, 160); c.quadraticCurveTo(260, 168, 500, 150); c.quadraticCurveTo(260, 140, 20, 160); c.fillStyle = '#f0b72a'; c.fill();
    rect(c, 18, 150, 30, 22, '#6b4a1f', 8); rect(c, 478, 140, 28, 22, '#6b4a1f', 8);
  } else { // 橡皮艇
    c.beginPath(); c.ellipse(260, 168, 240, 30, 0, 0, Math.PI * 2); c.fillStyle = '#f2994a'; c.fill();
    c.beginPath(); c.ellipse(260, 158, 232, 20, 0, 0, Math.PI * 2); c.fillStyle = '#ffb870'; c.fill();
    c.beginPath(); c.ellipse(260, 160, 190, 12, 0, 0, Math.PI * 2); c.fillStyle = '#6fa8c9'; c.fill();
  }
  return sticker(c0, 3);
}
// 小紙船：過河、過湖的路段，黃帽小同學改搭小船（紙雕風，船身遮住腿）
export function boatCanvas() {
  const W = 520, H = 200, c0 = cv(W, H), c = c0.getContext('2d'); sh(c);
  poly(c, [[24, 60], [496, 60], [430, 172], [92, 172]], '#c8463a');
  poly(c, [[44, 96], [476, 96], [458, 122], [62, 122]], '#fff3dc');
  rect(c, 12, 44, 496, 26, '#8a3a2a', 10);
  sh(c, false); circ(c, 260, 109, 9, '#c8463a'); circ(c, 190, 109, 6, '#e8833f'); circ(c, 330, 109, 6, '#e8833f');
  return sticker(c0, 3);
}
export function treeCanvas(kind = 0) {
  const c0 = cv(200, 260), c = c0.getContext('2d'); sh(c, true, 0.8); c.translate(100, 250);
  const greens = ['#5f9a55', '#4f8a5b', '#6aa35e', '#3f7a4f'];
  if (kind === 0) tree(c, 0, 0, 1.6, greens[0]);
  else if (kind === 1) pine(c, 0, 0, 2.2, greens[1]);
  else if (kind === 2) maple(c, 0, 0, 1.7, '#d9552f');
  else if (kind === 3) tree(c, 0, 0, 1.5, greens[2]);
  else pine(c, 0, 0, 2.0, greens[3]);
  return sticker(c0, 3);
}
export function houseCanvas(seed = 1) {
  const c0 = cv(240, 220), c = c0.getContext('2d'), r = rng(seed); sh(c, true, 0.8);
  const walls = ['#f3e6c8', '#e9d5b5', '#f6d3c6', '#dfe8d8', '#f1dfbf'], roofs = ['#c8463a', '#4a4f58', '#a9553f', '#2f6f9e', '#7d5a8c'];
  const w = 120 + r() * 70, x = (240 - w) / 2, h = 80 + r() * 50;
  rect(c, x, 210 - h, w, h, walls[(r() * walls.length) | 0], 3);
  if (r() < 0.5) poly(c, [[x - 10, 214 - h], [120, 150 - h], [x + w + 10, 214 - h]], roofs[(r() * roofs.length) | 0]);
  else rect(c, x - 6, 200 - h, w + 12, 16, roofs[(r() * roofs.length) | 0], 3);
  windows(c, x + 14, 226 - h, Math.max(1, Math.floor((w - 20) / 34)), Math.max(1, Math.floor((h - 30) / 40)), 22, 22, 12, 16, '#9fd0e6');
  return sticker(c0, 3);
}
export function labelCanvas(text, color = '#2d2a26', size = 64) {
  const c0 = cv(64, 64), m = c0.getContext('2d'); m.font = `900 ${size}px ${SERIF}`;
  const w = Math.ceil(m.measureText(text).width) + 60, c1 = cv(w, size + 40), c = c1.getContext('2d');
  c.font = `900 ${size}px ${SERIF}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineJoin = 'round'; c.lineWidth = 14; c.strokeStyle = 'rgba(255,250,236,.9)'; c.strokeText(text, w / 2, (size + 40) / 2);
  c.fillStyle = color; c.fillText(text, w / 2, (size + 40) / 2);
  return c1;
}
export function cloudCanvas(seed = 1) {
  const c0 = cv(360, 180), c = c0.getContext('2d'), r = rng(seed); sh(c, true, 0.6);
  for (let i = 0; i < 6; i++) circ(c, 70 + i * 44 + r() * 10, 110 - Math.sin(i / 5 * Math.PI) * 40 + r() * 10, 34 + r() * 18, '#fffdf8');
  rect(c, 40, 110, 280, 40, '#fffdf8', 20);
  return c0;
}
export function paperTexture(base = '#efe3c8', seed = 3, size = 512) {
  const c0 = cv(size, size), c = c0.getContext('2d'), r = rng(seed);
  c.fillStyle = base; c.fillRect(0, 0, size, size);
  for (let i = 0; i < 40; i++) { const x = r() * size, y = r() * size, rad = 20 + r() * 90; const g = c.createRadialGradient(x, y, 0, x, y, rad); const col = r() < 0.5 ? '90,60,30' : '255,255,255'; g.addColorStop(0, `rgba(${col},${0.04 + r() * 0.05})`); g.addColorStop(1, `rgba(${col},0)`); c.fillStyle = g; for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) { c.save(); c.translate(ox, oy); c.fillRect(x - rad, y - rad, rad * 2, rad * 2); c.restore(); } }
  for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(80,55,30,${r() * 0.08})`; c.fillRect(r() * size, r() * size, 1.4, 1.4); }
  for (let i = 0; i < 60; i++) { c.strokeStyle = `rgba(120,90,50,${0.04 + r() * 0.05})`; c.lineWidth = 1; c.beginPath(); const x = r() * size, y = r() * size; c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 40, y + (r() - 0.5) * 40); c.stroke(); }
  return c0;
}

export function waterTexture(size = 256) {
  const c0 = cv(size, size), c = c0.getContext('2d'), r = rng(21);
  c.fillStyle = '#7cc2de'; c.fillRect(0, 0, size, size);
  for (let i = 0; i < 70; i++) {
    const x = r() * size, y = r() * size, w = 12 + r() * 30;
    c.strokeStyle = r() < 0.7 ? 'rgba(255,255,255,.45)' : 'rgba(40,110,150,.25)'; c.lineWidth = 2; c.lineCap = 'round';
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) { c.beginPath(); c.moveTo(x + ox, y + oy); c.quadraticCurveTo(x + ox + w / 2, y + oy - 4, x + ox + w, y + oy); c.stroke(); }
  }
  for (let i = 0; i < 2500; i++) { c.fillStyle = `rgba(30,60,90,${r() * 0.06})`; c.fillRect(r() * size, r() * size, 1.4, 1.4); }
  return c0;
}

// ---------- 摺盒房子的印刷面（透天厝、紅瓦屋）----------
const HOUSE_CACHE = new Map();
/** 回傳一間房子各面的貼圖：front 有門、side 只有窗、roof 瓦片；flat=true 是平頂透天厝 */
export function houseFaces(seed = 1) {
  if (HOUSE_CACHE.has(seed)) return HOUSE_CACHE.get(seed);
  const r = rng(seed * 7919 + 3);
  const flat = r() < 0.6, floors = flat ? 2 + (r() < 0.45 ? 1 : 0) : 1;
  const walls = flat ? ['#efe4cf', '#e6d9c2', '#f2dccb', '#dfe3d6', '#ecd8b8'] : ['#f1e2c4', '#ead6b3', '#f4e7cf'];
  const wall = walls[(r() * walls.length) | 0];
  const trim = flat ? ['#b9644a', '#5e7e9a', '#8a9a6a', '#a07a52'][(r() * 4) | 0] : '#9a4a33';
  const face = (w, h, door) => {
    const c0 = cv(w, h), c = c0.getContext('2d');
    c.fillStyle = wall; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(90,60,30,${r() * 0.07})`; c.fillRect(r() * w, r() * h, 1.5, 1.5); }
    const fh = h / floors;
    for (let f = 0; f < floors; f++) {
      const y0 = h - (f + 1) * fh;
      if (f > 0) { sh(c, true, 0.5); rect(c, 0, y0 + fh - 8, w, 8, trim); sh(c, false); }       // 樓層之間的飾帶
      const groundDoor = door && f === 0;
      if (groundDoor) {
        sh(c, true, 0.6);
        rect(c, w * 0.3, y0 + fh * 0.32, w * 0.4, fh * 0.68, flat ? '#8f9aa3' : '#7a4a2e', 3);     // 鐵捲門／木門
        sh(c, false);
        if (flat) for (let k = 1; k < 7; k++) line(c, w * 0.31, y0 + fh * 0.32 + k * fh * 0.095, w * 0.69, y0 + fh * 0.32 + k * fh * 0.095, 'rgba(50,60,70,.35)', 2);
        else circ(c, w * 0.62, y0 + fh * 0.68, 4, '#e8c060');
      } else {
        const n = w > 200 ? 2 : 1, ww = w * (n === 2 ? 0.26 : 0.36), wh = fh * 0.42;
        for (let k = 0; k < n; k++) {
          const x = n === 2 ? w * (0.16 + k * 0.42) : (w - ww) / 2, y = y0 + fh * 0.26;
          sh(c, true, 0.5); rect(c, x - 5, y - 5, ww + 10, wh + 10, '#fbf6ea', 3); sh(c, false);
          rect(c, x, y, ww, wh, '#8fc3dc', 2); line(c, x + ww / 2, y, x + ww / 2, y + wh, '#fbf6ea', 4);
          if (flat && f > 0) for (let b = 0; b < 4; b++) line(c, x - 4, y + wh * (0.55 + b * 0.15), x + ww + 4, y + wh * (0.55 + b * 0.15), 'rgba(60,50,40,.55)', 2); // 鐵窗
        }
      }
    }
    if (flat) { rect(c, 0, 0, w, 10, trim); }                                                       // 女兒牆壓頂
    return c0;
  };
  const roof = (() => {
    const c0 = cv(256, 256), c = c0.getContext('2d'), base = ['#b9462f', '#a9553f', '#c0583a'][(r() * 3) | 0];
    c.fillStyle = base; c.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) for (let x = (y / 32) % 2 ? -16 : 0; x < 256; x += 32) {     // 一排排瓦片
      sh(c, true, 0.45); c.beginPath(); c.arc(x + 16, y + 26, 16, 0, Math.PI); c.fillStyle = shade(base, 0.08 + r() * 0.06); c.fill(); sh(c, false);
    }
    return c0;
  })();
  const top = (() => {                                                                              // 平頂：水泥色、水塔
    const c0 = cv(128, 128), c = c0.getContext('2d'); c.fillStyle = '#d8d0c0'; c.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 500; i++) { c.fillStyle = `rgba(80,70,60,${r() * 0.08})`; c.fillRect(r() * 128, r() * 128, 1.5, 1.5); }
    c.strokeStyle = trim; c.lineWidth = 10; c.strokeRect(0, 0, 128, 128); return c0;
  })();
  const res = { flat, floors, wall, trim, front: face(256, 96 * floors + 40, true), side: face(200, 96 * floors + 40, false), roof, top };
  HOUSE_CACHE.set(seed, res);
  return res;
}

// ---------- 紙雕魚：大頭鰱（0）、草魚（1）、烏鰡（2）；側面、頭朝右 ----------
const FISH_ART = new Map();
export function fishCanvas(kind = 0) {
  if (FISH_ART.has(kind)) return FISH_ART.get(kind);
  const W = 400, H = 200, c0 = cv(W, H), c = c0.getContext('2d');
  const P = [
    { body: '#9fb2bb', back: '#6f8794', belly: '#eef2f0', fin: '#7f97a3', head: 1.35, len: 1.0, tall: 1.05 },   // 大頭鰱：頭特別大
    { body: '#a7ad62', back: '#7d8740', belly: '#efe9c8', fin: '#8f8a4a', head: 0.95, len: 1.12, tall: 0.82 }, // 草魚：長長的
    { body: '#5b6670', back: '#363e47', belly: '#9aa3a8', fin: '#454d55', head: 1.0, len: 1.06, tall: 0.92 },  // 烏鰡：深黑色
  ][kind] || null;
  const p = P || { body: '#9fb2bb', back: '#6f8794', belly: '#eef2f0', fin: '#7f97a3', head: 1, len: 1, tall: 1 };
  const cx = 205, cy = 104, rx = 118 * p.len, ry = 52 * p.tall;
  sh(c);
  // 尾鰭（分叉）
  poly(c, [[cx - rx + 14, cy], [cx - rx - 62, cy - 52], [cx - rx - 40, cy], [cx - rx - 62, cy + 52]], p.fin);
  // 背鰭、腹鰭
  poly(c, [[cx - 30, cy - ry + 6], [cx - 6, cy - ry - 34], [cx + 30, cy - ry + 2]], p.fin);
  poly(c, [[cx - 40, cy + ry - 8], [cx - 22, cy + ry + 22], [cx - 2, cy + ry - 6]], p.fin);
  // 身體：一層背色、一層身體、一層肚子（像疊起來的色紙）
  ell(c, cx, cy, rx, ry, p.back);
  sh(c, true, 0.6);
  c.save(); c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); c.clip();
  ell(c, cx, cy + ry * 0.28, rx * 1.02, ry * 0.85, p.body);
  ell(c, cx + 8, cy + ry * 0.78, rx * 0.9, ry * 0.5, p.belly);
  sh(c, false);
  // 鱗片：一排排小弧線
  c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 2.2;
  for (let x = cx - rx * 0.6; x < cx + rx * 0.35; x += 18) for (let y = cy - ry * 0.55; y < cy + ry * 0.5; y += 18) {
    c.beginPath(); c.arc(x + ((y / 18) % 2) * 9, y, 9, -1.1, 1.1); c.stroke();
  }
  // 頭（大頭鰱比較大）
  sh(c, true, 0.5);
  const hx = cx + rx * 0.62, hr = ry * 0.86 * p.head;
  ell(c, hx, cy + 2, hr * 0.9, hr, shade(p.body, -0.08));
  c.restore();
  sh(c, false);
  // 鰓蓋線、眼睛、嘴
  c.strokeStyle = 'rgba(40,30,20,.35)'; c.lineWidth = 3; c.beginPath(); c.arc(hx - hr * 0.35, cy + 2, hr * 0.75, -1.1, 1.1); c.stroke();
  const ex = cx + rx * (kind === 0 ? 0.74 : 0.8), ey = cy + (kind === 0 ? 10 : -6);
  circ(c, ex, ey, 11, '#fffaf0'); circ(c, ex + 2, ey, 6, '#2d2a26'); circ(c, ex + 4, ey - 2, 2, '#fff');
  c.strokeStyle = '#4a2e1f'; c.lineWidth = 3; c.beginPath(); c.moveTo(cx + rx - 4, cy + 12); c.quadraticCurveTo(cx + rx - 14, cy + 20, cx + rx - 24, cy + 16); c.stroke();
  // 胸鰭（貼在身上的一小片）
  sh(c, true, 0.5); poly(c, [[cx + rx * 0.3, cy + 16], [cx + rx * 0.05, cy + 34], [cx + rx * 0.28, cy + 40]], p.fin);
  const out = sticker(c0, 3);
  FISH_ART.set(kind, out);
  return out;
}
