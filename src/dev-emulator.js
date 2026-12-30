// Development only: a simulated Quest 3 (IWER) so the real WebXR code path, including WebGPU sessions and
// 25-joint hand tracking, can be tested on a PC. Open /?emulate  (add &controllers to test controller fallback).
import { XRDevice, metaQuest3 } from 'iwer';

export async function install(params) {
  // &timer: frames come from timers, so automated tests also run while the browser window is hidden
  if (params.has('timer')) { let id = 0; const on = new Map(); window.requestAnimationFrame = (cb) => { const k = ++id; on.set(k, setTimeout(() => { on.delete(k); cb(performance.now()); }, 13)); return k; }; window.cancelAnimationFrame = (k) => { clearTimeout(on.get(k)); on.delete(k); }; }
  const device = new XRDevice(metaQuest3, { stereoEnabled: params.has('stereo') });
  device.installRuntime({ forceInstall: true });
  device.ipd = 0.063; device.fovy = 1.65;
  device.position.set(0.3, 1.25, 0.4); // deliberately off-centre: calibration must fix this
  device.primaryInputMode = params.has('controllers') ? 'controller' : 'hand';
  window.__device = device;
  if (params.get('api') === 'webgl') bridgeFramebuffer();
  console.log('IWER Quest 3 installed; WebGPU XR:', device.supportsWebGPUXR, typeof XRGPUBinding);
}

/** A real headset gives each WebGL layer its own framebuffer object. IWER returns null and draws to the page, which three.js cannot track,
 *  so hand three.js a stand-in object and send whatever it does with it to the page's own framebuffer. */
function bridgeFramebuffer() {
  const GL = WebGL2RenderingContext.prototype, bind = GL.bindFramebuffer, draw = GL.drawBuffers, standIns = new WeakSet(), current = new WeakMap(), made = new WeakMap();
  Object.defineProperty(XRWebGLLayer.prototype, 'framebuffer', { configurable: true, get() { if (!made.has(this)) { const f = document.createElement('canvas').getContext('webgl2').createFramebuffer(); standIns.add(f); made.set(this, f); } return made.get(this); } });
  GL.bindFramebuffer = function (target, f) { const page = !f || standIns.has(f); if (target !== this.READ_FRAMEBUFFER) current.set(this, page); return bind.call(this, target, page ? null : f); };
  GL.drawBuffers = function (list) { return draw.call(this, current.get(this) !== false ? [this.BACK] : list); };
}
