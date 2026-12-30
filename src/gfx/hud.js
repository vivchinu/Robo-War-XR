// Holographic HUD: canvas text panels (redrawn only when their text changes), shader bars, threat ring, poke buttons.
import * as THREE from 'three/webgpu';
import { texture, uniform, uv, vec3, vec4, float, step, smoothstep, fract, mix, Fn, length, abs, atan, sin, max } from 'three/tsl';
import { U } from './materials.js';

export const FONT_TITLE = '"Saira Stencil One", "Arial Narrow", sans-serif';
export const FONT = '"Saira Semi Condensed", "Roboto Condensed", "Arial Narrow", sans-serif';

export async function loadFonts() {
  await Promise.all([document.fonts.load(`40px ${FONT_TITLE}`), document.fonts.load(`500 40px ${FONT}`), document.fonts.load(`700 40px ${FONT}`)]).catch(() => {});
}

export class TextPanel {
  constructor(w, h, { px = 900, order = 40, overlay = false } = {}) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.round(w * px); this.canvas.height = Math.round(h * px);
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.generateMipmaps = true; this.tex.minFilter = THREE.LinearMipmapLinearFilter; this.tex.anisotropy = 4;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: !overlay, fog: false, toneMapped: true });
    this.opacity = uniform(1);
    const t = texture(this.tex);
    m.colorNode = t.rgb; m.opacityNode = t.a.mul(this.opacity);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    this.mesh.renderOrder = order; this.mesh.frustumCulled = false;
    this.key = null; this.target = 1;
  }
  /** draw(ctx, w, h) runs only when `key` differs from the last call. */
  set(key, draw) {
    if (key === this.key) return;
    this.key = key;
    const { ctx, canvas } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    draw(ctx, canvas.width, canvas.height);
    this.tex.needsUpdate = true;
  }
  show(on) { this.target = on ? 1 : 0; }
  update(dt) { const o = this.opacity; o.value += (this.target - o.value) * Math.min(1, dt * 10); this.mesh.visible = o.value > 0.02; }
}

export function fitText(ctx, text, font, size, maxWidth, weight = '') {
  do { ctx.font = `${weight} ${size}px ${font}`.trim(); if (ctx.measureText(text).width <= maxWidth) break; size -= 2; } while (size > 12);
  return size;
}
export function wrapText(ctx, text, maxWidth) {
  const lines = []; let line = '';
  for (const w of text.split(' ')) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxWidth && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  return lines;
}
export function plate(ctx, x, y, w, h, { fill = 'rgba(8,14,20,0.82)', stroke = 'rgba(90,205,255,0.9)', cut = 18, lw = 3 } = {}) {
  ctx.beginPath(); ctx.moveTo(x + cut, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - cut); ctx.lineTo(x + w - cut, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + cut); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.stroke(); }
}

export function createBar(w, h, color, { segments = 20, flip = false } = {}) {
  const value = uniform(1), lag = uniform(1), col = uniform(new THREE.Color(...color));
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  const x = flip ? float(1).sub(uv().x) : uv().x;
  const skew = x.add(uv().y.sub(0.5).mul(h / w));
  m.colorNode = Fn(() => {
    const cell = step(0.09, fract(skew.mul(segments))), on = step(skew, value), late = step(skew, lag).mul(float(1).sub(on));
    return col.mul(on.mul(1.25)).add(vec3(1.4, 1.2, 0.9).mul(late)).mul(cell).add(vec3(0.012, 0.018, 0.024));
  })();
  m.opacityNode = step(0, skew).mul(step(skew, 1)).mul(max(step(skew, lag), 0.55));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  mesh.renderOrder = 41; mesh.frustumCulled = false;
  return { mesh, value, lag, col, set(v, dt) { value.value = v; lag.value = v > lag.value ? v : Math.max(v, lag.value - dt * 0.35); } };
}

/** Closing ring that shows where and when an enemy strike will land. */
export function createThreatRing() {
  const progress = uniform(0), col = uniform(new THREE.Color(1, 0.35, 0.05)), alpha = uniform(0);
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  m.colorNode = Fn(() => {
    const q = uv().sub(0.5).mul(2).toVar(), r = length(q).toVar(), a = atan(q.x, q.y).div(Math.PI * 2).add(0.5);
    const target = smoothstep(0.03, 0.008, abs(r.sub(0.42)));
    const closing = smoothstep(0.05, 0.01, abs(r.sub(mix(float(0.95), float(0.42), progress)))).mul(step(0.18, fract(a.mul(12).add(U.time.mul(0.4)))));
    const cross = step(max(abs(q.x), abs(q.y)), 0.42).mul(smoothstep(0.02, 0.006, max(abs(q.x), abs(q.y)).sub(0.3).abs())).mul(step(0.18, abs(q.x))).mul(step(0.18, abs(q.y)));
    return col.mul(target.mul(0.8).add(closing.mul(1.6)).add(cross.mul(0.7))).mul(alpha).mul(mix(float(0.7), float(1.6), progress));
  })();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), m);
  mesh.renderOrder = 42; mesh.frustumCulled = false;
  return { mesh, progress, col, alpha };
}

const _v = new THREE.Vector3(), _inv = new THREE.Matrix4();

/** Physical-feeling button pressed with an index fingertip. */
export class PokeButton {
  constructor(label, { w = 0.2, h = 0.085, accent = '#ffb01c', sub = '' } = {}) {
    this.w = w; this.h = h; this.accent = accent; this.label = label; this.sub = sub;
    this.group = new THREE.Group();
    this.panel = new TextPanel(w, h, { px: 1800, order: 44, overlay: false });
    this.group.add(this.panel.mesh);
    this.press = 0; this.hover = 0; this.armed = false; this.cooldown = 0.6; this.enabled = false; this.onPress = null;
    this.visible = 0;
    this.render();
  }
  setLabel(label, sub = '') { this.label = label; this.sub = sub; this.render(); }
  render() {
    const st = this.press > 0.5 ? 2 : this.hover > 0.3 ? 1 : 0;
    this.panel.set(`${this.label}|${this.sub}|${st}`, (c, w, h) => {
      plate(c, 5, 5, w - 10, h - 10, { fill: st === 2 ? this.accent : st === 1 ? 'rgba(52,40,14,0.96)' : 'rgba(12,16,21,0.94)', stroke: this.accent, cut: 22, lw: 5 });
      c.fillStyle = st === 2 ? '#0b0d10' : '#fff';
      fitText(c, this.label, FONT_TITLE, h * 0.42, w * 0.84); c.fillText(this.label, w / 2, h * (this.sub ? 0.4 : 0.53));
      if (this.sub) { fitText(c, this.sub, FONT, h * 0.2, w * 0.84, '500'); c.fillStyle = st === 2 ? '#0b0d10' : '#b9c6cf'; c.fillText(this.sub, w / 2, h * 0.74); }
    });
  }
  /** tips: fingertip positions in the button's parent space. Returns true on the frame it is pressed. */
  update(tips, dt) {
    this.visible += ((this.enabled ? 1 : 0) - this.visible) * Math.min(1, dt * 9);
    this.panel.opacity.value = this.visible; this.group.visible = this.visible > 0.02;
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (!this.enabled) { this.armed = false; this.press = this.hover = 0; this.panel.mesh.position.z = 0; return false; }
    this.group.updateMatrix(); _inv.copy(this.group.matrix).invert();
    let hover = 0, depth = 0, fired = false;
    for (const t of tips) {
      if (!t) continue;
      _v.copy(t).applyMatrix4(_inv);
      if (Math.abs(_v.x) > this.w / 2 + 0.012 || Math.abs(_v.y) > this.h / 2 + 0.012 || _v.z > 0.09 || _v.z < -0.09) continue;
      hover = Math.max(hover, 1 - Math.max(0, _v.z) / 0.09);
      if (_v.z > 0.006) this.armed = true;
      depth = Math.max(depth, Math.min(1, -(_v.z - 0.004) / 0.018));
    }
    if (hover === 0) this.armed = false;
    if (depth >= 1 && this.armed && this.cooldown === 0) { this.armed = false; this.cooldown = 0.7; fired = true; }
    this.hover = hover; this.press = Math.max(depth, this.cooldown > 0.5 ? 1 : 0);
    this.panel.mesh.position.z = -Math.max(0, depth) * 0.014;
    this.render();
    if (fired && this.onPress) this.onPress();
    return fired;
  }
}
