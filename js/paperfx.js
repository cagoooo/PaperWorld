// 紙雕效果：彈簧立起、移軸鏡頭
// FlapSpring 改寫自 xikhar/papercraft（assets/lib/paper-motion.js）
// MIT License, Copyright (c) 2026 Shikhar — https://github.com/xikhar/papercraft
import * as THREE from 'three';

/** 紙片立起的彈簧：快速立起、多翻過去一點、抖兩三下後停住（約 1 秒）；倒下比較慢，落地輕輕彈一下。p=0 平躺、p=1 站好 */
export class FlapSpring {
  constructor({ p = 0, size = 0.4, jitter = 0 } = {}) {
    const t = Math.min(1, Math.max(0, (size - 0.12) / 0.58));
    const fs = (1.14 + (0.88 - 1.14) * t) * (1 + jitter * 0.03), wob = 1 + t;
    Object.assign(this, {
      p, v: 0, target: p, locked: p >= 1, atRest: true,
      kUp: 62 * fs * fs, cUp: 5 * fs * (1 - 0.5 * t),
      wL: 2 * Math.PI * 4.5 * (1 + jitter * 0.03), zL: 0.04 / Math.sqrt(wob), dragL: 3.5 / Math.sqrt(wob), fricL: 2.2 * fs * (1 + 0.8 * t),
      kDn: 10 * fs * fs, cDn: 4.5 * fs, gDn: 5 * fs * fs, antic: 1.2 * fs, rest: 0.25, minBounce: 0.5 * fs,
    });
  }
  reset(p = 0) { Object.assign(this, { p, v: 0, target: p, locked: p >= 1, atRest: true }); return this; }
  set(target) {
    if (target === this.target) return;
    if (target === 0 && this.atRest && this.p >= 1) this.v = this.antic;
    this.target = target; this.atRest = false; if (target === 0) this.locked = false;
  }
  step(dt) {
    const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
    for (let i = 0; i < n && !this.atRest; i++) {
      let a;
      if (this.target === 1) {
        if (!this.locked && this.p >= 1) this.locked = true;
        a = this.locked
          ? -this.wL * this.wL * (this.p - 1) - (2 * this.zL * this.wL + this.dragL * Math.abs(this.v) + this.fricL / (Math.abs(this.v) + 0.05)) * this.v
          : this.kUp * (1 - this.p) - this.cUp * this.v;
      } else {
        a = -this.kDn * this.p - this.cDn * this.v - this.gDn;
        if (this.v > 0) a -= this.cUp * this.v * Math.min(1, this.p);
        if (this.p > 1) a -= this.wL * this.wL * (this.p - 1) + 2 * this.zL * this.wL * this.v;
      }
      this.v += a * h; this.p += this.v * h;
      if (this.p <= 0 && this.target === 0) { this.p = 0; this.v = this.v < -this.minBounce ? -this.v * this.rest : 0; if (this.v === 0) this.atRest = true; }
      if (this.target === 1 && Math.abs(this.p - 1) < 0.002 && Math.abs(this.v) < 0.024) { this.p = 1; this.v = 0; this.atRest = true; }
    }
    return this.p;
  }
}

/**
 * 移軸鏡頭：畫面中間一條清楚的帶子，上下慢慢變模糊，像拍真的紙模型；另加一點暖色暗角與紙紋顆粒。
 * 背景天空是網頁 CSS，所以這裡保留透明度（輸出預乘 alpha）。
 */
export function createLens(renderer, { band = 0.17, ramp = 0.32, maxBlur = 13, nearGain = 1.5, vignette = 0.16, grain = 0.018 } = {}) {
  const gl2 = renderer.capabilities.isWebGL2;
  const mk = (ms) => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: ms && gl2 ? 4 : 0, depthBuffer: !!ms });
  const rtScene = mk(true), rtH = mk(false);
  const quadGeo = new THREE.BufferGeometry();
  quadGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const vert = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const blurFrag = (final) => `
    precision highp float;
    uniform sampler2D tSrc; uniform vec2 dir; uniform vec2 texel; uniform float focusY, band, ramp, maxBlur, nearGain, vignette, grain, time; uniform bool premulIn;
    varying vec2 vUv;
    float radiusAt(float y){ float d = y - focusY; float k = smoothstep(band, band + ramp, abs(d)); return maxBlur * k * (d < 0.0 ? nearGain : 1.0); }
    vec3 toSRGB(vec3 c){ c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
    void main(){
      float r = min(radiusAt(vUv.y), maxBlur * nearGain);
      vec4 acc = vec4(0.0); float wsum = 0.0;
      for (int i = -6; i <= 6; i++) {
        float fi = float(i); float w = exp(-fi * fi / 18.0);
        vec4 s = texture2D(tSrc, vUv + dir * texel * fi * (r / 6.0));
        if (premulIn) s.rgb *= s.a;           // 第一次讀場景：先預乘，透明的地方不會把黑色抹進來
        acc += s * w; wsum += w;
      }
      acc /= wsum;
      ${final ? `
        vec3 c = acc.a > 0.001 ? acc.rgb / acc.a : vec3(0.0);
        vec2 q = vUv - 0.5; float v = smoothstep(0.35, 0.85, length(q * vec2(1.25, 1.0)));
        c = mix(c, c * vec3(0.78, 0.66, 0.55), v * vignette);
        c = toSRGB(c);
        c += (hash(vUv * 917.0) - 0.5) * grain;
        gl_FragColor = vec4(c * acc.a, acc.a);` : 'gl_FragColor = acc;'}
    }`;
  const uni = () => ({ tSrc: { value: null }, dir: { value: new THREE.Vector2() }, texel: { value: new THREE.Vector2() }, focusY: { value: 0.5 }, band: { value: band }, ramp: { value: ramp }, maxBlur: { value: maxBlur }, nearGain: { value: nearGain }, vignette: { value: vignette }, grain: { value: grain }, time: { value: 0 }, premulIn: { value: true } });
  const matH = new THREE.ShaderMaterial({ uniforms: uni(), vertexShader: vert, fragmentShader: blurFrag(false), depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  const matV = new THREE.ShaderMaterial({ uniforms: uni(), vertexShader: vert, fragmentShader: blurFrag(true), depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  matV.uniforms.premulIn.value = false;
  const quad = new THREE.Mesh(quadGeo, matH); quad.frustumCulled = false;
  const qScene = new THREE.Scene(); qScene.add(quad); const qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new THREE.Vector2();
  let focusY = 0.5, enabled = true;
  function setSize() {
    renderer.getDrawingBufferSize(size);
    rtScene.setSize(size.x, size.y); rtH.setSize(size.x, size.y);
    const scale = size.y / 1080;            // 模糊半徑以 1080p 為準，換算成這個畫面的像素
    for (const m of [matH, matV]) { m.uniforms.texel.value.set(1 / size.x, 1 / size.y); m.uniforms.maxBlur.value = maxBlur * scale; }
  }
  setSize();
  return {
    get enabled() { return enabled; }, set enabled(v) { enabled = !!v; },
    setSize,
    /** 清楚帶子的位置：0 = 畫面底、1 = 畫面頂 */
    focus(y, dt = 1) { focusY += (Math.min(0.85, Math.max(0.15, y)) - focusY) * Math.min(1, dt * 3); },
    render(scene, camera, t = 0) {
      if (!enabled) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      renderer.setRenderTarget(rtScene); renderer.clear(); renderer.render(scene, camera);
      matH.uniforms.tSrc.value = rtScene.texture; matH.uniforms.dir.value.set(1, 0); matH.uniforms.focusY.value = focusY;
      quad.material = matH; renderer.setRenderTarget(rtH); renderer.render(qScene, qCam);
      matV.uniforms.tSrc.value = rtH.texture; matV.uniforms.dir.value.set(0, 1); matV.uniforms.focusY.value = focusY; matV.uniforms.time.value = t % 100;
      quad.material = matV; renderer.setRenderTarget(null); renderer.render(qScene, qCam);
    },
  };
}
