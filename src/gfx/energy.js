// Energy visuals: charge orbs, beams, tractor lightning and the fade sphere.
import * as THREE from 'three/webgpu';
import { Fn, uniform, float, vec3, abs, dot, normalView, positionViewDirection, positionLocal, sin, pow, uv, smoothstep, max, mix, fract } from 'three/tsl';
import { U } from './materials.js';
import { segmentMatrix } from './mech.js';

const orbGeo = new THREE.IcosahedronGeometry(1, 3);
export function createOrb(color) {
  const col = uniform(new THREE.Color(...color)), k = uniform(1);
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const f = abs(dot(normalView, positionViewDirection));
  const swirl = sin(positionLocal.x.mul(9).add(U.time.mul(11))).mul(sin(positionLocal.y.mul(8).sub(U.time.mul(8)))).mul(sin(positionLocal.z.mul(10).add(U.time.mul(6)))).mul(0.5).add(0.75);
  m.colorNode = col.mul(pow(f, 2.2)).mul(swirl).mul(1.6).add(vec3(1).mul(pow(f, 9)).mul(1.4)).mul(k);
  const mesh = new THREE.Mesh(orbGeo, m);
  mesh.frustumCulled = false; mesh.renderOrder = 14; mesh.visible = false;
  return { mesh, col, k };
}

const tube = new THREE.CylinderGeometry(1, 1, 1, 10, 14, true).rotateX(Math.PI / 2).translate(0, 0, -0.5);
const _up = new THREE.Vector3(0.1, 1, 0), _m = new THREE.Matrix4(), _s = new THREE.Vector3();
/** jag > 0 turns the beam into crackling lightning. */
export function createBeam(color, { jag = 0 } = {}) {
  const k = uniform(0), col = uniform(new THREE.Color(...color));
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
  const z = positionLocal.z;
  if (jag) {
    const env = sin(z.mul(-Math.PI)), n = (f, s) => sin(z.mul(f).add(U.time.mul(s)));
    m.positionNode = positionLocal.add(vec3(n(19, 47).add(n(43, -71).mul(0.6)), n(23, -53).add(n(37, 83).mul(0.6)), 0).mul(env).mul(jag));
  }
  const f = abs(dot(normalView, positionViewDirection)), flow = sin(z.mul(30).add(U.time.mul(40))).mul(0.2).add(0.85);
  m.colorNode = col.mul(pow(f, 1.4)).mul(flow).mul(1.7).add(vec3(1).mul(pow(f, 5)).mul(1.5)).mul(k);
  const mesh = new THREE.Mesh(tube, m);
  mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; mesh.renderOrder = 15; mesh.visible = false;
  return {
    mesh, k, col,
    set(a, b, r) { segmentMatrix(mesh.matrix, a, b, _up, 1); mesh.matrix.scale(_s.set(r, r, 1)); mesh.matrixWorldNeedsUpdate = true; mesh.visible = true; },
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
