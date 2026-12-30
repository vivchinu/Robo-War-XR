// The pilot's cockpit in pilot space (origin = eye point, -Z forward, metres, true human scale).
// The cab itself is modelled and lit in Blender (art/blender/cockpit.py). This file adds what moves or lives: controls, screens, dials, glass, monitor arms, shield.
import * as THREE from 'three/webgpu';
import { uniform, uniformArray, vec2, vec3, float, mix, uv, smoothstep, abs, length, Fn, sin, step, fract, atan, dot, max, mod, texture, floor, exp, clamp, vec4, acos, select } from 'three/tsl';
import { Builder } from './builder.js';
import { createUber, U } from './materials.js';
import { createDropTexture, createCrackTexture } from './textures.js';
import { ServiceArm } from './arm.js';
import { createRigidMesh, createRigidSkeleton } from './mech.js';
import { FONT, FONT_TITLE, fitText } from './hud.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), MAX_BLIPS = 10;

/** Dims a geometry's sky light, for parts that hang inside the cabin. */
function indoors(g, k) { const c = g.clone(), a = c.attributes.color; for (let i = 0; i < a.count; i++) a.setW(i, a.getW(i) * k); return c; }

/** Canvas the screens sample for their lettering; redrawn only when the key changes. */
class Lettering {
  constructor(w, h) { this.c = document.createElement('canvas'); this.c.width = w; this.c.height = h; this.x = this.c.getContext('2d'); this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.generateMipmaps = true; this.tex.minFilter = THREE.LinearMipmapLinearFilter; this.tex.anisotropy = 4; }
  set(key, draw) { if (key === this.key) return; this.key = key; const { x, c } = this; x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.textBaseline = 'middle'; x.textAlign = 'left'; draw(x, c.width, c.height); this.tex.needsUpdate = true; }
}

export function createCockpit(detail, assets) {
  const group = new THREE.Group(), shaker = new THREE.Group(); group.add(shaker);
  const alarm = uniform(0), power = uniform(1), screens = uniform(1), cabin = uniform(1), T = U.time;

  // ---- the cab, lit by its light map: warm lamps and cyan strips in normal running, red in an alarm
  const model = assets.cockpit, spec = model.meta.controls, BONES = 9, TAGS = 10, pulse = sin(T.mul(9)).mul(0.3).add(0.85);
  const lamps = (lm) => { const l = lm.rgb.mul(lm.rgb).mul(model.meta.lightMax); return mix(l.mul(power).mul(mix(vec3(0.05, 0.09, 0.13), vec3(1.7), cabin)), vec3(2.6, 0.16, 0.05).mul(dot(l, vec3(0.4))).mul(pulse), clamp(alarm, 0, 1).mul(0.85)); };
  const tags = uniformArray(new Array(TAGS).fill(1), 'float'), lift = uniformArray(new Array(BONES).fill(0), 'float');
  const look = { soft: true, wet: 0, detailScale: 2.2, shade: 0.06, maps: { uvScale: 1, light: model.light }, light: lamps, tags, glow: mix(vec3(power), vec3(1.5, 0.3, 0.2).mul(pulse), clamp(alarm, 0, 1).mul(0.6)) };
  const hull = new THREE.Mesh(model.lods[0], createUber(detail, look)); hull.frustumCulled = false; shaker.add(hull);
  // moving parts: one mesh, one bone per control
  const rig = createRigidSkeleton(BONES), parts = createRigidMesh(model.lods[1], createUber(detail, { ...look, lift }), rig), _r = new THREE.Matrix4(), _o = V(); shaker.add(parts);
  const turn = (bone, pivot, rx, ry = 0, y = 0) => { const m = rig.bones[bone].matrixWorld; _o.set(...pivot); m.makeRotationX(rx); if (ry) m.multiply(_r.makeRotationY(ry)); m.setPosition(_o.clone().sub(_o.applyMatrix4(m))); if (y) m.elements[13] += y; return m; };
  /** Draws the controls as they stand. c: Controls (src/game/controls.js). lights: brightness for the vent lamp. */
  const pose = (c, vent) => {
    turn(spec.power.bone, spec.power.pivot, c.power.angle); turn(spec.vent.bone, spec.vent.pivot, c.vent.angle); rig.bones[spec.horn.bone].matrixWorld.makeTranslation(c.horn.pos.x - c.horn.home.x, c.horn.pos.y - c.horn.home.y, c.horn.pos.z - c.horn.home.z);
    c.switches.list.forEach((s, i) => { turn(s.bone, spec.switches[i].pivot, s.angle, 0, -s.dip * 0.002); tags.array[s.tag] = s.on ? 1 + s.glow : 0.06 + s.glow * 0.5; lift.array[s.bone] = s.glow * 0.5; });
    for (let i = 0; i < 3; i++) tags.array[spec.power.tag + i] = c.power.stop === i ? 1.5 : 0.07; tags.array[spec.vent.tag] = vent; tags.array[9] = cabin.value;
    lift.array[spec.power.bone] = c.power.glow; lift.array[spec.vent.bone] = c.vent.glow; lift.array[spec.horn.bone] = c.horn.glow;
  };

  // ---- two live dials: hull integrity and energy
  const lensGlare = (q) => smoothstep(0.35, 0, abs(q.x.add(q.y.mul(0.6)).add(0.55))).mul(smoothstep(1, 0.7, length(q))).mul(0.035);
  const dial = (value, color, word) => {
    const L = new Lettering(256, 256); L.set(word, (x, w) => { x.textAlign = 'center'; x.fillStyle = '#fff'; x.font = `700 40px ${FONT}`; x.fillText(word, w / 2, 196); });
    const m = new THREE.MeshBasicNodeMaterial({ fog: false });
    m.colorNode = Fn(() => {
      const q = uv().sub(0.5).mul(2).toVar(), r = length(q), a = atan(q.x, q.y).div(Math.PI).toVar(); // -1..1, 0 = up
      const f = a.div(0.75).mul(0.5).add(0.5).toVar(), on = step(0, f).mul(step(f, 1));
      const minor = step(0.84, r).mul(step(r, 0.92)).mul(step(fract(f.mul(40).add(0.5)).sub(0.5).abs(), 0.09)), major = step(0.76, r).mul(step(r, 0.93)).mul(step(fract(f.mul(10).add(0.5)).sub(0.5).abs(), 0.04));
      const arc = smoothstep(0.52, 0.54, r).mul(smoothstep(0.7, 0.68, r)).mul(on), lit = arc.mul(step(f, value)).mul(step(0.16, fract(f.mul(24))));
      const needle = smoothstep(0.022, 0.008, abs(f.sub(value)).mul(r)).mul(step(r, 0.8)).mul(step(0.16, r)), hub = smoothstep(0.17, 0.15, r);
      const face = vec3(0.006, 0.01, 0.014).add(vec3(0.02, 0.05, 0.065).mul(smoothstep(1, 0.2, r)).mul(0.5));
      return face.add(vec3(0.7, 0.85, 0.95).mul(max(minor.mul(0.5), major).mul(on))).add(color.mul(lit).mul(1.2)).add(color.mul(arc).mul(0.05)).add(vec3(1.7, 0.4, 0.08).mul(needle)).add(vec3(0.12, 0.13, 0.14).mul(hub))
        .add(texture(L.tex, uv()).rgb.mul(vec3(0.5, 0.65, 0.72))).mul(power.mul(0.92).add(0.08)).add(lensGlare(q));
    })();
    return new THREE.Mesh(new THREE.CircleGeometry(0.0855, 40), m);
  };
  const uHull = uniform(1), uEnergy = uniform(1), uOver = uniform(0);
  const hullColor = mix(vec3(1, 0.1, 0.03), vec3(0.15, 0.95, 0.45), smoothstep(0.2, 0.6, uHull));
  const dl = dial(uHull, hullColor, 'HULL'), dr = dial(uEnergy, vec3(0.12, 0.7, 1), 'ENERGY');
  dl.position.set(-0.6, -0.262, -0.6325); dr.position.set(0.6, -0.262, -0.6325); dl.rotation.set(-0.25, 0.35, 0, 'YXZ'); dr.rotation.set(-0.25, -0.35, 0, 'YXZ'); shaker.add(dl, dr);

  // ---- overdrive meter on the grab bar
  const om = new THREE.MeshBasicNodeMaterial({ fog: false });
  om.colorNode = Fn(() => {
    const x = uv().x, cell = step(0.14, fract(x.mul(30))).mul(step(0.12, uv().y)).mul(step(uv().y, 0.88)), lit = step(x, uOver).mul(cell), full = step(0.995, uOver);
    return vec3(0.012, 0.011, 0.008).add(vec3(0.05, 0.03, 0.008).mul(cell)).add(mix(vec3(1.1, 0.35, 0.04), vec3(1.6, 0.9, 0.16), x).mul(lit).mul(mix(float(0.8), sin(T.mul(12)).mul(0.5).add(1.3), full))).mul(power);
  })();
  const over = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.017), om); over.position.set(0, -0.3508, -0.6378); over.rotation.x = -1.0; over.translateZ(0.0035); shaker.add(over);

  // ---- screens. All share one look: scan lines, a rolling refresh band, and a switch-on sweep.
  const crt = (c, on) => { const y = uv().y; return c.mul(sin(y.mul(420)).mul(0.1).add(0.9)).mul(smoothstep(0.12, 0, abs(fract(y.add(T.mul(0.13))).sub(0.5))).mul(0.12).add(1)).mul(step(abs(y.sub(0.5)), on.mul(0.52))).mul(mix(float(6), float(1), smoothstep(0.1, 0.7, on))).add(vec3(0.008, 0.012, 0.016)); };
  const screen = (w, h, color, on) => { const m = new THREE.MeshBasicNodeMaterial({ fog: false }); m.colorNode = Fn(() => crt(color(), on))(); return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); };
  const red = vec3(1.5, 0.22, 0.05), cyan = vec3(0.12, 0.75, 1.05), amber = vec3(1.3, 0.62, 0.08);

  // Main display: forward radar on the left, reactor trace and status words on the right
  const blips = uniformArray(Array.from({ length: MAX_BLIPS }, () => new THREE.Vector4(0, -99, 0, 0)), 'vec4'), uThreat = uniform(0), uLoad = uniform(0.3), uTarget = uniform(1);
  const mainText = new Lettering(1024, 466), mainScreen = screen(0.345, 0.157, () => {
    const p = uv().mul(vec2(2.197, 1)).toVar(), q = p.sub(vec2(0.62, 0.07)).toVar(), r = length(q).toVar(), a = atan(q.x, q.y).toVar();
    const fan = step(abs(a), 0.98).mul(step(r, 0.86)), near = (v, w) => smoothstep(w, 0, abs(r.sub(v)));
    const grid = near(0.29, 0.006).add(near(0.57, 0.006)).add(near(0.85, 0.009)).mul(0.6).add(smoothstep(0.012, 0, abs(abs(a).sub(0.97)).mul(r)).mul(0.7)).add(smoothstep(0.006, 0, abs(q.x)).mul(0.25)).mul(fan);
    const sw = sin(T.mul(1.5)).mul(0.97), trail = a.sub(sw).mul(sin(T.mul(1.5).add(Math.PI / 2)).sign().negate()), sweep = smoothstep(0.6, 0, trail).mul(step(0, trail)).mul(0.35).mul(fan);
    let c = cyan.mul(grid.add(sweep).add(fan.mul(0.035)));
    for (let i = 0; i < MAX_BLIPS; i++) { const b = blips.element(i), d = length(q.sub(b.xy)); c = c.add(mix(vec3(0.25, 0.7, 0.9), red, b.w).mul(b.z.mul(smoothstep(mix(float(0.02), float(0.04), b.w), 0, d).mul(1.6).add(b.w.mul(smoothstep(0.012, 0, abs(d.sub(fract(T.mul(1.2)).mul(0.13)))).mul(float(1).sub(fract(T.mul(1.2))))))))); }
    const x = p.x.sub(1.28).div(0.84), inB = step(0, x).mul(step(x, 1)), y = p.y.sub(0.27);
    const wave = sin(x.mul(34).sub(T.mul(9))).mul(0.45).add(sin(x.mul(79).sub(T.mul(17))).mul(0.35)).add(sin(x.mul(13).add(T.mul(4))).mul(0.3)).mul(uLoad).mul(0.13).mul(sin(x.mul(Math.PI)));
    c = c.add(mix(cyan, red, uThreat).mul(smoothstep(0.03, 0, abs(y.sub(wave))).mul(inB).mul(1.3))).add(cyan.mul(smoothstep(0.006, 0, abs(y)).mul(inB).mul(0.2)));
    return c.add(texture(mainText.tex, uv()).rgb.mul(1.15));
  }, screens);
  mainScreen.position.set(0, -0.53, -0.612); mainScreen.rotation.x = -0.42; mainScreen.translateZ(0.0095); shaker.add(mainScreen);

  // Left arm: target analysis. Right arm: this robot's systems.
  const targetText = new Lettering(768, 480), uWind = uniform(0);
  const targetScreen = () => screen(0.2, 0.125, () => {
    const p = uv(), bar = step(0.06, p.x).mul(step(p.x, 0.94)).mul(step(0.47, p.y)).mul(step(p.y, 0.55)), f = p.x.sub(0.06).div(0.88), x = f.mul(6.283);
    const hp = bar.mul(step(f, uTarget)).mul(step(0.12, fract(f.mul(22)))), w = sin(x.mul(3).add(T.mul(6))).mul(sin(x.mul(7).sub(T.mul(9)))).mul(mix(float(0.02), float(0.14), uWind)).add(0.22);
    const trace = smoothstep(0.02, 0, abs(p.y.sub(w))).mul(step(0.06, p.x)).mul(step(p.x, 0.94));
    return texture(targetText.tex, p).rgb.mul(1.2).add(red.mul(hp).mul(0.9)).add(red.mul(bar).mul(0.05)).add(mix(amber, red, uWind).mul(trace).mul(uWind.mul(1.2).add(0.7))).add(red.mul(uWind).mul(smoothstep(0.42, 0.5, max(abs(p.x.sub(0.5)), abs(p.y.sub(0.5))))).mul(1.2));
  }, screens);
  const sysText = new Lettering(768, 480), sys = uniformArray([0, 0, 0, 0, 0, 0], 'float');
  sysText.set('sys', (x, w, h) => { x.fillStyle = '#cfe6f2'; x.font = `48px ${FONT_TITLE}`; x.fillText('SYSTEMS', 46, 50); x.font = `700 33px ${FONT}`; x.fillStyle = '#8fb4c6'; ['L ARM', 'R ARM', 'CORE', 'GUARD', 'DRIVE', 'LINK'].forEach((t, i) => { x.textAlign = 'center'; x.fillText(t, w * (0.06 + (i + 0.5) * 0.147), h - 40); }); });
  const sysScreen = () => screen(0.2, 0.125, () => {
    const p = uv(), i = p.x.sub(0.06).div(0.147), k = floor(i), inX = step(0, i).mul(step(i, 6)).mul(step(0.22, fract(i))).mul(step(fract(i), 0.78)), y = p.y.sub(0.19).div(0.58);
    const v = sys.element(clamp(k, 0, 5).toInt()), cell = inX.mul(step(0, y)).mul(step(y, 1)).mul(step(0.24, fract(y.mul(14))));
    const col = mix(cyan, amber, smoothstep(0.6, 0.8, y)).mul(step(y, v).mul(0.95).add(0.07));
    return texture(sysText.tex, p).rgb.add(col.mul(cell));
  }, screens);

  // Monitor arms: small KUMA arms bolted to the header, each holding a screen
  const mb = new Builder(), dk = { color: 0x1b1e23, rough: 0.5, metal: 0.45 }, yl = { color: 0xdf970d, rough: 0.4, metal: 0.12 };
  mb.box([0.224, 0.149, 0.016], [0, 0, -0.011], { ...dk, bevel: 0.007 }); mb.box([0.13, 0.09, 0.02], [0, 0, -0.026], { ...dk, bevel: 0.006 }); mb.box([0.19, 0.008, 0.02], [0, 0.0745, -0.008], { ...yl, bevel: 0.003 }); mb.box([0.19, 0.008, 0.02], [0, -0.0745, -0.008], { ...yl, bevel: 0.003 });
  for (const x of [-1, 1]) { mb.box([0.006, 0.12, 0.012], [x * 0.107, 0, -0.002], { color: 0x8a9096, rough: 0.3, metal: 0.9, bevel: 0.002 }); mb.box([0.012, 0.004, 0.004], [x * 0.08, -0.0745, 0.0035], { color: x > 0 ? 0x39c6ff : 0xffa21a, emissive: 0.9, bevel: 0 }); }
  const frameGeo = indoors(mb.build(), 0.45), armGeo = indoors(assets.kuma.lods[1], 0.4), inside = { wet: 0, shade: 0.12, detailScale: 3 };
  const frameMat = createUber(detail, inside), armMat = createUber(detail, { ...inside, maps: { ...assets.kuma.maps, uvScale: 0.012 } });
  const monitors = [-1, 1].map((s) => {
    const root = new THREE.Matrix4().makeRotationY(s > 0 ? 0.5 : Math.PI - 0.5).setPosition(s * 0.52, 0.462, -0.47), arm = new ServiceArm(armGeo, armMat, root, 0.0115); arm.mesh.frustumCulled = false;
    const solve = (to) => { arm.speed = 40; for (let i = 0; i < 160; i++) arm.reach(to, 0.05, 1); return [...arm.angles]; };
    const home = V(s * 0.475, 0.155, -0.545), stowed = solve(V(s * 0.6, 0.31, -0.3)), ready = solve(home);
    const holder = new THREE.Group(), face = s < 0 ? targetScreen() : sysScreen(); face.position.z = 0.0006; holder.add(new THREE.Mesh(frameGeo, frameMat), face); shaker.add(arm.mesh, holder);
    return { arm, holder, stowed, ready, home, k: 1, moving: true };
  });
  const eye = V(), up = V(0, 1, 0), _d = V(), _mm = new THREE.Matrix4();
  const aim = (m) => { _d.subVectors(eye, m.arm.tip).normalize(); m.holder.position.copy(m.arm.tip).addScaledVector(_d, 0.036); m.holder.quaternion.setFromRotationMatrix(_mm.lookAt(eye, m.arm.tip, up)); };

  // ---- canopy glass with rain and, as the hull fails, cracks
  const gg = new THREE.BufferGeometry(), gp = [], gu = [], gi = [], pane = (P, U2) => { const o = gp.length / 3; P.forEach((p, i) => { gp.push(...p); gu.push(...U2[i]); }); gi.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  pane([[-0.76, -0.46, -0.728], [0.76, -0.46, -0.728], [0.635, 0.5, -0.592], [-0.635, 0.5, -0.592]], [[0, 0], [1.52, 0], [1.4, 1], [0.12, 1]]);
  for (const s of [-1, 1]) pane([[s * 0.785, -0.42, -0.7], [s * 0.8, -0.42, 0.42], [s * 0.69, 0.5, 0.4], [s * 0.645, 0.5, -0.57]], [[2, 0], [3.1, 0], [3.1, 1], [2.1, 1]]);
  gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute(gu, 2)); gg.setIndex(gi);
  const drops = createDropTexture(), cracks = createCrackTexture(), uCrack = uniform(0), uRain = uniform(1), uWipe = uniform(new THREE.Vector2(9, 1)), uWipeOn = uniform(1), SWEEP = { angle: 1.5, time: 0.95, every: 4.4 };
  let wipeT = 3, wipeDir = 1;
  /** The blade crosses the windscreen now and then. Drops gather again behind it. */
  const wiper = (dt, on) => {
    uWipeOn.value += ((on ? 1 : 0) - uWipeOn.value) * Math.min(1, dt * (on ? 3 : 0.35)); if (on || wipeT < SWEEP.time) wipeT += dt; if (on && wipeT > SWEEP.every) { wipeT = 0; wipeDir = -wipeDir; }
    const k = Math.min(1, wipeT / SWEEP.time), a = -wipeDir * SWEEP.angle * Math.cos(k * Math.PI); uWipe.value.set(wipeT, wipeDir);
    const m = rig.bones[spec.wiper.bone].matrixWorld, q = spec.wiper.tilt; _o.set(...spec.wiper.pivot); m.makeRotationX(q).multiply(_r.makeRotationZ(-a)).multiply(_r.makeRotationX(-q)); m.setPosition(_o.clone().sub(_o.applyMatrix4(m))); return k < 1;
  };
  const glassMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const water = Fn(() => {
    const p = uv(), front = step(p.x, 1.6), c = p.sub(vec2(0.76, 0.52)).mul(vec2(1, 1.15));
    // Seconds since the blade last passed this spot: its angle over time is a cosine, so the moment it passed is an arc cosine
    const w = vec2(p.x.sub(0.76), p.y.mul(0.97).sub(0.03)).toVar(), passed = acos(clamp(atan(w.x, w.y).mul(uWipe.y).negate().div(SWEEP.angle), -1, 1)).mul(SWEEP.time / Math.PI), age0 = uWipe.x.sub(passed).toVar();
    const since = select(age0.lessThan(0), age0.add(SWEEP.every), age0), dry = float(1).sub(uWipeOn.mul(smoothstep(0.76, 0.735, length(w))).mul(smoothstep(4.6, 0.3, since)));
    const clear = mix(float(0.62), smoothstep(0.2, 0.62, length(c)).mul(0.6).add(0.34).mul(dry), front); // even without wipers the middle stays thin enough to fight through
    const A = texture(drops, p.mul(3.1)).toVar(), age = fract(A.w.mul(7).add(T.mul(0.09))), ma = A.z.mul(smoothstep(0, 0.08, age)).mul(smoothstep(1, 0.6, age));
    const col = floor(p.x.mul(26)), h = fract(sin(col.mul(91.7)).mul(437.5)), B = texture(drops, vec2(p.x.mul(2.3), p.y.mul(0.8).add(T.mul(h.mul(0.22).add(0.07))).add(h))).toVar(), mb2 = B.z.mul(step(0.55, h));
    const pick = step(ma, mb2), n = mix(A.xy, B.xy, pick).mul(2).sub(1), m = max(ma, mb2.mul(0.9)).mul(clear).mul(uRain);
    const look = mix(vec3(0.62, 0.7, 0.78), vec3(0.03, 0.04, 0.05), smoothstep(-0.5, 0.6, n.y)).add(vec3(1.2).mul(smoothstep(0.55, 0.95, dot(n, vec2(-0.45, 0.75))))).add(vec3(0.9, 0.35, 0.08).mul(smoothstep(0.4, 0, length(n))).mul(front).mul(0.25));
    const k = texture(cracks, vec2(p.x.div(1.52), p.y)), crack = k.x.mul(step(k.y, uCrack)).mul(front);
    const sheen = smoothstep(0.1, 0, abs(p.x.mul(0.8).sub(p.y.mul(0.5)).sub(0.12))).mul(0.018).mul(front);
    return vec4(mix(look, vec3(0.8, 0.9, 1), step(m.mul(0.42), crack)), max(m.mul(0.42), crack.mul(0.8)).add(sheen));
  })().toVar();
  glassMat.colorNode = water.rgb; glassMat.opacityNode = water.a;
  const glass = new THREE.Mesh(gg, glassMat); glass.frustumCulled = false; glass.renderOrder = 8; shaker.add(glass);

  // ---- shield dome, shown while guarding
  const sm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const uShield = uniform(0), uShieldHit = uniform(0), uParry = uniform(0), uHitAt = uniform(new THREE.Vector2(0.5, 0.5));
  sm.colorNode = Fn(() => {
    const p = vec2(uv().x.mul(26), uv().y.mul(15)).toVar();
    // hexagon distance field
    const s = vec2(1, 1.7320508), a = mod(p, s).sub(s.mul(0.5)), h = mod(p.add(s.mul(0.5)), s).sub(s.mul(0.5));
    const g = mix(h, a, step(dot(a, a), dot(h, h))).abs().toVar();
    const edge = smoothstep(0.4, 0.5, max(dot(g, vec2(0.5, 0.8660254)), g.x));
    const fade = smoothstep(0, 0.28, uv().x).mul(smoothstep(1, 0.72, uv().x)).mul(smoothstep(0, 0.3, uv().y)).mul(smoothstep(1, 0.7, uv().y));
    const wave = sin(uv().y.mul(18).sub(T.mul(5))).mul(0.2).add(0.8), c = mix(vec3(0.1, 0.55, 1), vec3(1.4, 1.0, 0.3), uParry);
    // a hit sends a ripple through the cells from where it landed
    const d = length(uv().sub(uHitAt).mul(vec2(1.6, 1))), ripple = exp(d.sub(float(1).sub(uShieldHit).mul(0.8)).mul(9).pow(2).negate());
    return c.mul(edge.mul(0.36).mul(wave).add(0.045).add(uShieldHit.mul(edge.mul(0.7).add(0.05))).add(ripple.mul(uShieldHit).mul(edge.mul(2).add(0.25)))).mul(fade).mul(uShield);
  })();
  const shield = new THREE.Mesh(new THREE.SphereGeometry(1.25, 24, 14, Math.PI * 1.2, Math.PI * 0.6, Math.PI * 0.28, Math.PI * 0.42), sm);
  shield.renderOrder = 20; shield.visible = false; group.add(shield);

  // ---- updates
  const put = (i, x, z, hot) => { const b = blips.array[i], d = Math.hypot(x, z), r = Math.sqrt(Math.min(1, d / 48)) * 0.85, a = Math.atan2(x, -z), on = Math.abs(a) < 0.95 && d < 48 ? 1 : 0; b.set(Math.sin(a) * r, Math.cos(a) * r, on, hot); };
  const status = (state, color, mode) => mainText.set(state + mode, (x) => {
    x.fillStyle = '#7fd3ef'; x.font = `700 34px ${FONT}`; x.fillText('RADAR', 26, 40); x.textAlign = 'right'; x.fillText('48 m', 548, 40); x.textAlign = 'left';
    x.fillStyle = '#8fb4c6'; x.fillText('REACTOR', 598, 252); x.fillStyle = color; fitText(x, state, FONT_TITLE, 74, 390); x.fillText(state, 598, 92); x.fillRect(598, 142, 390, 5);
    x.fillStyle = '#5b7482'; x.font = `500 32px ${FONT}`; x.fillText(mode, 598, 178);
  });
  const target = (name, note, color) => targetText.set(name + note, (x, w) => { x.fillStyle = '#ff9a5a'; x.font = `700 36px ${FONT}`; x.fillText('TARGET', 46, 48); x.fillStyle = '#fff'; fitText(x, name, FONT_TITLE, 84, w - 92); x.fillText(name, 46, 126); x.fillStyle = color; x.textAlign = 'right'; x.font = `700 40px ${FONT}`; x.fillText(note, w - 46, 48); });
  status('READY', '#5fe0ff', ''); target('NO CONTACT', '', '#8fa3b0');

  /** Per-frame animation. unfold 0..1 folds the monitor arms away or brings them out. */
  const update = (dt, unfold = 1) => {
    for (const m of monitors) {
      const want = unfold > 0.5 ? 1 : 0; if (m.k === want && !m.moving) continue;
      m.k = THREE.MathUtils.damp(m.k, want, 3.2, dt); if (Math.abs(m.k - want) < 0.002) { m.k = want; m.moving = false; } else m.moving = true;
      for (let i = 0; i < m.ready.length; i++) { const lag = Math.min(1, Math.max(0, m.k * 1.5 - i * 0.07)), e = lag * lag * (3 - 2 * lag); m.arm.angles[i] = m.stowed[i] + (m.ready[i] - m.stowed[i]) * e; } m.arm.solve(); aim(m);
    }
  };
  /** Puts a monitor somewhere new. The arm follows at once, and unfolds to there from then on. */
  const place = (i, p, dt) => { const m = monitors[i]; if (m.moving || (m.arm.tip.distanceToSquared(p) < 1e-7)) return; m.arm.speed = 14; m.arm.reach(p, dt, 4); m.ready = [...m.arm.angles]; aim(m); };
  update(0);
  return { spec, pose, place, cabin, uWipe, uWipeOn, wiper, group, shaker, hull, glass, monitors, alarm, power, screens, uHull, uEnergy, uOver, uThreat, uLoad, uTarget, uWind, uCrack, uRain, sys, put, status, target, update, shield, uShield, uShieldHit, uParry, uHitAt };
}
