// Energy visuals: charge orbs with their vortex, plasma trails, the overdrive beam, tractor lightning and the fade sphere.
import * as THREE from 'three/webgpu';
import { Fn, uniform, float, vec3, abs, dot, normalView, positionViewDirection, positionLocal, sin, cos, pow, uv, smoothstep, mix, fract, atan, length, exp, attribute, normalize, cross, cameraPosition, modelWorldMatrix, vec4 } from 'three/tsl';
import { quad } from './world.js';
import { U } from './materials.js';
import { segmentMatrix } from './mech.js';

const additive = (o = {}) => new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, ...o });
const orbGeo = new THREE.IcosahedronGeometry(1, 4), planeGeo = new THREE.PlaneGeometry(1, 1), T = U.time;

/** Camera-facing flare that sits on an object: soft core, slow rays and a long horizontal streak. */
function flareMaterial(col, k, size) {
  const m = additive();
  m.positionNode = Fn(() => { // built in world space around the parent's centre, so the parent's scale does not matter
    const c = modelWorldMatrix.mul(vec4(0, 0, 0, 1)).xyz.toVar(), toCam = normalize(cameraPosition.sub(c)), right = normalize(cross(vec3(0, 1, 0), toCam)), up = cross(toCam, right);
    return right.mul(positionLocal.x).add(up.mul(positionLocal.y)).mul(size).add(toCam.mul(0.12));
  })();
  m.colorNode = Fn(() => {
    const q = uv().sub(0.5).mul(2).toVar(), d = length(q).toVar(), a = atan(q.y, q.x);
    const rays = pow(abs(sin(a.mul(4).add(T.mul(0.9)))), 14).add(pow(abs(sin(a.mul(3).sub(T.mul(1.4)))), 20)).mul(smoothstep(0.95, 0.08, d)).mul(0.5);
    return col.mul(pow(smoothstep(1, 0, d), 3).mul(0.55).add(rays.mul(0.5)).add(exp(abs(q.y).mul(-38)).mul(smoothstep(1, 0, abs(q.x))).mul(0.45))).mul(k);
  })();
  return m;
}

export function createOrb(color) {
  const col = uniform(new THREE.Color(...color)), k = uniform(1), m = additive();
  const f = abs(dot(normalView, positionViewDirection)), p = positionLocal;
  // Two shells of plasma filaments turning against each other
  const vein = (s, t) => pow(float(1).sub(abs(sin(p.x.mul(s).add(sin(p.y.mul(s * 0.8).add(T.mul(t))).mul(1.7)).add(p.z.mul(s * 0.6)).add(T.mul(t * 0.7))))), 7);
  const plasma = vein(5, 5).add(vein(8, -7).mul(0.7)).add(0.16), rim = pow(float(1).sub(f), 2.4);
  m.colorNode = col.mul(plasma.mul(1.3).add(rim)).mul(smoothstep(0, 0.25, f)).add(vec3(1).mul(pow(f, 9)).mul(1.1)).mul(k);
  const mesh = new THREE.Mesh(orbGeo, m); mesh.frustumCulled = false; mesh.renderOrder = 14; mesh.visible = false;
  const size = uniform(1), halo = new THREE.Mesh(planeGeo, flareMaterial(col, k.mul(0.5), size)); halo.frustumCulled = false; halo.renderOrder = 13; mesh.add(halo);
  return { mesh, col, k, size };
}

/** Motes spiralling into a point while energy gathers there. */
export function createVortex(color, n = 30) {
  const col = uniform(new THREE.Color(...color)), k = uniform(0), seed = new Float32Array(n * 4); for (let i = 0; i < n; i++) seed.set([Math.random() * 6.283, Math.random() * 2 - 1, Math.random(), 0.7 + Math.random() * 0.8], i * 4);
  const m = additive(), s = attribute('seed', 'vec4'), age = fract(T.mul(s.w).add(s.z)), r = pow(float(1).sub(age), 1.4);
  const at = (a2) => { const R = pow(float(1).sub(a2), 1.4).mul(1.15).add(0.05), a = s.x.add(a2.mul(5)); return vec3(cos(a).mul(R), sin(a).mul(R), s.y.mul(R).mul(0.7)); };
  m.positionNode = Fn(() => {
    const p0 = at(age).toVar(), p1 = at(age.sub(0.05)).toVar(), dir = p0.sub(p1), c = modelWorldMatrix.mul(vec4(p0, 1)).xyz, side = normalize(cross(dir, cameraPosition.sub(c)));
    return mix(p1, p0, positionLocal.y.add(0.5)).add(side.mul(positionLocal.x.mul(0.05).mul(float(1).sub(age.mul(0.5)))));
  })();
  m.colorNode = mix(col, vec3(1), age.mul(0.5)).mul(smoothstep(0.5, 0, abs(uv().x.sub(0.5)))).mul(uv().y).mul(smoothstep(0, 0.25, age)).mul(k).mul(2.4).mul(r.mul(0.5).add(0.6));
  const mesh = new THREE.Mesh(quad(n, { seed: [seed, 4] }), m); mesh.frustumCulled = false; mesh.renderOrder = 15; mesh.visible = false;
  return { mesh, k, col };
}

const tube = new THREE.CylinderGeometry(1, 1, 1, 14, 18, true).rotateX(Math.PI / 2).translate(0, 0, -0.5);
const _up = new THREE.Vector3(0.1, 1, 0), _s = new THREE.Vector3();
/** jag > 0 turns the beam into crackling lightning. taper < 1 narrows the far end, for trails. helix adds bands that wind around it. */
export function createBeam(color, { jag = 0, taper = 1, helix = 0 } = {}) {
  const k = uniform(0), col = uniform(new THREE.Color(...color)), len = uniform(1), m = additive({ side: THREE.DoubleSide });
  const z = positionLocal.z, along = z.negate();
  if (jag || taper !== 1) {
    const env = sin(z.mul(-Math.PI)), n = (f, s) => sin(z.mul(f).add(T.mul(s))), wide = mix(float(1), float(taper), along);
    m.positionNode = positionLocal.mul(vec3(wide, wide, 1)).add(vec3(n(19, 47).add(n(43, -71).mul(0.6)), n(23, -53).add(n(37, 83).mul(0.6)), 0).mul(env).mul(jag));
  }
  const f = abs(dot(normalView, positionViewDirection)), run = along.mul(len), flow = sin(run.mul(5).sub(T.mul(40))).mul(0.2).add(0.85);
  let c = col.mul(pow(f, 1.6)).mul(flow).mul(1.25).add(vec3(1).mul(pow(f, 7)).mul(1.2));
  if (helix) { const a = atan(positionLocal.y, positionLocal.x), band = (n, s, t) => pow(sin(a.mul(n).add(run.mul(s)).sub(T.mul(t))).mul(0.5).add(0.5), 7); c = col.mul(band(2, 2.4, 34).add(band(3, -1.7, 27).mul(0.7))).mul(helix).add(col.mul(pow(float(1).sub(f), 2)).mul(0.35)); }
  if (taper !== 1) c = c.mul(pow(float(1).sub(along), 1.6));
  m.colorNode = c.mul(k);
  const mesh = new THREE.Mesh(tube, m); mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; mesh.renderOrder = 15; mesh.visible = false;
  return {
    mesh, k, col,
    set(a, b, r) { len.value = a.distanceTo(b); segmentMatrix(mesh.matrix, a, b, _up, 1); mesh.matrix.scale(_s.set(r, r, 1)); mesh.matrixWorldNeedsUpdate = true; mesh.visible = true; },
    hide() { mesh.visible = false; },
  };
}

/** The overdrive beam: white-hot core, winding outer bands, a crackling sheath and a flare at each end. */
export function createOverdrive(color) {
  const parts = [createBeam(color), createBeam(color, { helix: 2.2 }), createBeam([1, 0.42, 0.06], { jag: 0.5 })], wide = [1, 1.75, 0.55], mesh = new THREE.Group(), k = uniform(0), col = uniform(new THREE.Color(...color)), size = uniform(1);
  const flares = [0, 1].map((i) => { const f = new THREE.Mesh(planeGeo, flareMaterial(col, k, size.mul(i ? 1.5 : 0.75))); f.frustumCulled = false; f.renderOrder = 16; mesh.add(f); return f; });
  for (const p of parts) { p.mesh.visible = true; mesh.add(p.mesh); } mesh.visible = false;
  return {
    mesh, k,
    set(a, b, r) { parts.forEach((p, i) => { p.set(a, b, r * wide[i]); p.k.value = k.value; }); flares[0].position.copy(a); flares[1].position.copy(b); size.value = r * 8; mesh.visible = true; },
    hide() { mesh.visible = false; },
  };
}

export function createFade() {
  const k = uniform(1), m = new THREE.MeshBasicNodeMaterial({ color: 0x000000, transparent: true, depthTest: false, depthWrite: false, side: THREE.BackSide, fog: false });
  m.opacityNode = k;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 10), m);
  mesh.renderOrder = 1000; mesh.frustumCulled = false;
  return { mesh, k };
}
