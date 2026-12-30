import '@fontsource/saira-stencil-one/400.css';
import '@fontsource/saira-semi-condensed/500.css';
import '@fontsource/saira-semi-condensed/700.css';
import './style.css';
import * as THREE from 'three/webgpu';
import { createRenderer } from './core.js';
import { createDetailTexture, createAsphaltTexture, createSky } from './gfx/textures.js';
import { createUber } from './gfx/materials.js';
import { createWorld } from './gfx/world.js';
import { CarSystem } from './gfx/cars.js';
import { Effects } from './gfx/fx.js';
import { loadFonts } from './gfx/hud.js';
import { loadAssets } from './gfx/assets.js';
import { GameAudio } from './audio/audio.js';
import { Game } from './game/game.js';
import { createLoadingRoom } from './xr/loading.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const ui = { root: $('#ui'), vr: $('#enter-vr'), desk: $('#enter-desktop'), status: $('#status'), keys: $('#keys'), mute: $('#mute') };

if (import.meta.env.DEV && params.has('emulate')) await (await import('./dev-emulator.js')).install(params);

async function boot() {
  const canvas = $('#view');
  const core = await createRenderer(canvas);
  const [assets] = await Promise.all([loadAssets(), loadFonts()]);
  const { renderer } = core;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.04, 420);
  const detail = createDetailTexture(), asphalt = createAsphaltTexture(), { sky, env } = createSky();
  const world = createWorld(scene, { detail, asphalt, sky, env, uber: createUber(detail), uberMirror: createUber(detail, { mirror: true }) });
  const carMat = createUber(detail, { instancedPaint: true, wet: 0.12 });
  const cars = new CarSystem(carMat, createUber(detail, { instancedPaint: true, mirror: true })); scene.add(cars.group);
  const fx = new Effects(scene, detail, carMat), audio = new GameAudio();
  cars.onLand = (c, v) => { fx.puff(c.pos, 3, { size: 0.9 }); audio.play('heavy', { gain: Math.min(0.8, v * 0.07), pos: c.pos.clone().setY(c.pos.y - 4.3) }); audio.play('clang', { gain: 0.25, rate: 0.6 }); };
  const game = new Game({ scene, camera, world, cars, fx, audio, detail, assets });

  await game.prewarm(() => core.compile(scene, camera));

  const room = createLoadingRoom();
  let mode = 'attract', session = null, last = performance.now(), hidden = false, loading = null; // loading: resolves once the room has been on show for a few frames
  const resize = () => { if (renderer.xr.isPresenting) return; renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
  addEventListener('resize', resize); resize();

  // ---- VR
  const sessionInit = { requiredFeatures: ['local-floor', ...(core.webgpu ? ['webgpu'] : [])], optionalFeatures: ['hand-tracking', 'layers'] };
  async function enterVR() {
    ui.vr.disabled = true;
    try {
      audio.start().catch((e) => console.warn('Audio unavailable:', e));
      session = await navigator.xr.requestSession('immersive-vr', sessionInit);
      session.addEventListener('end', leave);
      session.addEventListener('visibilitychange', () => { hidden = session?.visibilityState !== 'visible'; if (hidden) { game.pause(); audio.suspend(); } else audio.resume(); });
      camera.fov = 90; mode = 'xr'; game.input.mode = 'xr'; ui.root.hidden = true;
      let shown; const visible = new Promise((r) => { shown = r; }); room.reset(); loading = { frames: 0, shown };
      await renderer.xr.setSession(session);
      renderer.xr.setFoveation(0.8);
      const want = params.has('hz') ? +params.get('hz') : 72;
      if (session.supportedFrameRates && [...session.supportedFrameRates].includes(want)) session.updateTargetFrameRate?.(want).catch(() => {});
      renderer.xr.getReferenceSpace()?.addEventListener?.('reset', () => { game.needCalibrate = true; });
      // The headset needs its own version of every shader. Build them while the loading room is on show, then start.
      const mine = session; await visible; if (session === mine) await game.prewarm(() => core.compile(scene, camera, (e) => room.progress(e.loaded / e.total)));
      if (session !== mine) return; // the player left while it was loading
      loading = null; game.enterPlay();
    } catch (e) {
      console.error(e); setStatus(`VR could not start: ${e.message}`, true); if (session) session.end().catch(() => {}); else if (mode === 'xr') leave();
    }
    ui.vr.disabled = false;
  }
  function leave() {
    loading?.shown(); loading = null; session = null; mode = 'attract'; hidden = false; ui.root.hidden = false; ui.keys.hidden = true; game.input.unbindDesktop(); game.enterAttract(); document.exitPointerLock?.(); camera.fov = 62; audio.suspend(); setTimeout(resize, 50);
  }

  // ---- desktop
  function enterDesktop() {
    audio.start().catch(() => {}); mode = 'desktop'; ui.root.hidden = true; ui.keys.hidden = false; camera.fov = 78; resize(); game.input.mode = 'desktop'; game.input.bindDesktop(canvas); game.enterPlay();
  }
  addEventListener('keydown', (e) => {
    if (mode !== 'desktop') return;
    if (e.code === 'Escape') return leave();
    if (game.cinema.active) { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); game.cinema.skip(); } return; }
    if (e.code === 'Enter') return void game.pressButton(0);
    const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code); if (n >= 0) game.pressButton(n);
    const control = { KeyG: 'power', KeyV: 'vent', KeyH: 'horn' }[e.code]; if (control && !e.repeat) game.controls.operate(control);
    if (e.code === 'KeyP') game.paused ? game.resume() : game.pause();
  });

  ui.vr.addEventListener('click', enterVR); ui.desk.addEventListener('click', enterDesktop);
  ui.mute.addEventListener('click', () => { audio.setMuted(!audio.muted); ui.mute.textContent = audio.muted ? 'Sound off' : 'Sound on'; });

  function setStatus(text, bad = false) { ui.status.textContent = text; ui.status.classList.toggle('bad', bad); }
  const api = core.webgpu ? 'WebGPU' : 'WebGL 2';
  if (core.vrSupported) { ui.vr.disabled = false; setStatus(core.webgpu ? 'Headset ready. Rendering with WebGPU.' : 'Headset ready. This browser has no WebGPU for VR yet, so it will use WebGL 2.'); }
  else if (!isSecureContext) setStatus('VR needs a secure page. Open this over https, or as localhost through USB.', true);
  else { ui.vr.disabled = true; setStatus(`No headset found in this browser. Open this page in Meta Quest Browser, or play here with mouse and keyboard. Rendering with ${api}.`); }
  document.body.classList.add('ready'); audio.prepare();

  function tick(dt, frame) {
    if (mode === 'xr' && frame && session) game.input.updateXR(frame, renderer.xr.getReferenceSpace(), session, dt);
    else if (mode === 'desktop') { game.input.updateDesktop(game.paused ? 0.0001 : dt); canvas.style.cursor = game.controls.hot !== null ? 'pointer' : ''; }
    if (mode !== 'xr' || frame) game.update(dt);
  }
  const dev = { manual: false }; // tests set manual and call tick() themselves
  renderer.setAnimationLoop((time, frame) => {
    const now = performance.now(), dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
    if (loading) { if (frame) { room.update(frame.getViewerPose(renderer.xr.getReferenceSpace()), dt); if (++loading.frames === 4) loading.shown(); core.render(room.scene, room.camera); } return; }
    if (!dev.manual) tick(dt, frame);
    core.render(scene, camera);
  });
  window.__robo = { dev, tick, game, core, scene, camera, THREE, enterVR, enterDesktop, leave, get mode() { return mode; }, get hidden() { return hidden; } };
}

boot().catch((e) => { console.error(e); document.body.classList.add('ready'); ui.status.textContent = `Could not start graphics: ${e.message}`; ui.status.classList.add('bad'); });
