// Development viewer for models: /dev.html?m=rivet
import * as THREE from 'three/webgpu';
import { createRenderer } from './core.js';
import { createDetailTexture, createAsphaltTexture, createSky } from './gfx/textures.js';
import { createUber, U } from './gfx/materials.js';
import { createWorld } from './gfx/world.js';
import { CarSystem } from './gfx/cars.js';
import { Effects } from './gfx/fx.js';
import { buildMech, createRigidMesh, createRigidSkeleton, MechPoser, createPose, BONES, STYLES } from './gfx/mech.js';
import { HandRig } from './gfx/hands.js';
import { createJointSet, poseHand, POSES } from './xr/syntheticHand.js';

const canvas = document.querySelector('canvas');
const core = await createRenderer(canvas);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 400);
const t0 = performance.now();
const detail = createDetailTexture(), asphalt = createAsphaltTexture(), { sky, env } = createSky();
const uber = createUber(detail), uberMirror = createUber(detail, { mirror: true });
const car = createUber(detail, { instancedPaint: true, wet: 0.3 }), carMirror = createUber(detail, { instancedPaint: true, mirror: true });
const world = createWorld(scene, { detail, asphalt, sky, env, uber, uberMirror });
const cars = new CarSystem(car, carMirror); scene.add(cars.group);
const fx = new Effects(scene, detail, car);
console.log('built in', performance.now() - t0, 'yard tris', world.triangles);
const poser = new MechPoser(), pose = createPose();
Object.keys(STYLES).forEach((s, i) => {
  const sk = createRigidSkeleton(BONES), g = buildMech(s);
  const m = createRigidMesh(g, uber, sk), r = createRigidMesh(g, uberMirror, sk); r.scale.y = -1; r.renderOrder = -20;
  scene.add(m, r);
  poser.solve(pose); poser.write(sk, new THREE.Matrix4().makeRotationY(Math.PI).setPosition((i - 1.5) * 4.2, 0, -7));
});
const J = createJointSet();
[['glove', 1, 0], ['robot', 4.6, 2]].forEach(([k, s]) => ['left', 'right'].forEach((h, i) => {
  const rig = new HandRig(k, h, uber); const w = new THREE.Vector3((i ? 1 : -1) * 0.11 * s, k === 'glove' ? 0 : 0.6, k === 'glove' ? -0.35 : -2.2);
  poseHand(J, h, new THREE.Vector3(), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.9, 0, 0)), i ? POSES.fist : POSES.open);
  rig.update(J, w, s, new THREE.Vector3((i ? 1 : -1) * 1.7, -0.7, 0.2)); rig.mesh.position.set(0, 4.3, 0); rig.mesh.updateMatrixWorld(); scene.add(rig.mesh);
}));
window.dev = { camera, scene, world, fx, cars, THREE, core, U, look(px, py, pz, tx, ty, tz, fov = 60) { camera.position.set(px, py, pz); camera.lookAt(tx, ty, tz); camera.fov = fov; camera.updateProjectionMatrix(); } };
dev.look(0, 4.3, 6, 0, 3.4, -10);
let last = performance.now(); dev.frames = [];
core.renderer.setPixelRatio(1); core.renderer.setSize(innerWidth, innerHeight);
addEventListener('resize', () => { core.renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
core.renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; dev.frames.push(dt); if (dev.frames.length > 120) dev.frames.shift();
  U.time.value += dt; cars.update(dt); fx.update(dt); core.render(scene, camera);
});
