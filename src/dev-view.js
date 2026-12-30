// Development viewer for models: /dev.html  (robots in a row, hands, cockpit). Not in the build.
import * as THREE from 'three/webgpu';
import { createRenderer } from './core.js';
import { createDetailTexture, createAsphaltTexture, createSky } from './gfx/textures.js';
import { createUber, U } from './gfx/materials.js';
import { createWorld } from './gfx/world.js';
import { CarSystem } from './gfx/cars.js';
import { Effects } from './gfx/fx.js';
import { buildMech, buildSiegeHeadGeometry, createRigidMesh, createRigidSkeleton, MechPoser, createPose, rigFromModel, BONES, STYLES } from './gfx/mech.js';
import { loadAssets } from './gfx/assets.js';

const canvas = document.querySelector('canvas');
const core = await createRenderer(canvas), assets = await loadAssets();
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 400);
const detail = createDetailTexture(), asphalt = createAsphaltTexture(), { sky, env } = createSky();
const uber = createUber(detail), uberMirror = createUber(detail, { mirror: true }), car = createUber(detail, { instancedPaint: true, wet: 0.3 });
const world = createWorld(scene, { detail, asphalt, sky, env, uber, uberMirror });
const cars = new CarSystem(car, createUber(detail, { instancedPaint: true, mirror: true })); scene.add(cars.group);
const fx = new Effects(scene, detail, car), bots = {};
const add = (id, geos, mats, rig, x) => {
  const sk = createRigidSkeleton(BONES), poser = new MechPoser(rig), pose = createPose(), root = new THREE.Matrix4().makeRotationY(Math.PI).setPosition(x, 0, -7);
  geos.forEach((g, i) => scene.add(createRigidMesh(g, mats[i], sk))); bots[id] = { poser, pose, root, sk, geos };
};
Object.keys(STYLES).forEach((s, i) => add(s, [buildMech(s)], [uber], undefined, (i - 1.5) * 4.2));
const M5 = assets.mark5, rig5 = rigFromModel(M5.meta);
add('mark5', [M5.lods[0], buildSiegeHeadGeometry()], [createUber(detail, { maps: M5.maps }), uber], rig5, 14);
window.dev = { camera, scene, world, fx, cars, THREE, core, U, bots, assets, rig5, tick: null, auto: true, look(px, py, pz, tx, ty, tz, fov = 60) { camera.position.set(px, py, pz); camera.lookAt(tx, ty, tz); camera.fov = fov; camera.updateProjectionMatrix(); } };
dev.look(0, 4.3, 6, 0, 3.4, -10);
core.renderer.setPixelRatio(1);
const size = () => { core.renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }; size(); addEventListener('resize', size);
dev.frame = (dt = 0) => { U.time.value += dt; dev.tick?.(dt); for (const b of Object.values(bots)) { b.poser.solve(b.pose); b.poser.write(b.sk, b.root); } cars.update(dt); fx.update(dt); core.render(scene, camera); };
let last = performance.now();
core.renderer.setAnimationLoop(() => { const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; if (dev.auto) dev.frame(dt); });
dev.ready = true;
