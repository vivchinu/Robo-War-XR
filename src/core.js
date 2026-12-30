// Renderer setup. Picks true WebGPU XR when the browser has XRGPUBinding, otherwise WebGL 2 with the same shaders.
import * as THREE from 'three/webgpu';

export async function createRenderer(canvas) {
  const params = new URLSearchParams(location.search);
  const vrSupported = !!navigator.xr && (await navigator.xr.isSessionSupported('immersive-vr').catch(() => false));
  const hasXRGPU = typeof globalThis.XRGPUBinding !== 'undefined';
  // An XR session cannot mix APIs: a WebGPU renderer is only usable in VR when the browser can bind it.
  const forceWebGL = params.get('api') === 'webgl' || (vrSupported && !hasXRGPU && params.get('api') !== 'webgpu');
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL, powerPreference: 'high-performance' });
  renderer.xr.enabled = true; // before init(): requests an xrCompatible adapter
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  await renderer.init();
  const webgpu = renderer.backend.isWebGPUBackend === true;
  if (webgpu) renderer.backend.device.lost.then((i) => console.error('GPU device lost:', i.message));
  // Tone maps inside each material, so Quest renders one MSAA pass with no full-screen copy.
  const direct = webgpu ? new THREE.DirectRenderPipeline(renderer) : null;
  const render = (scene, camera) => (direct ? direct.render(scene, camera) : renderer.render(scene, camera));
  // Compiles without drawing. The direct pipeline sets its own output format only while it renders, so the compile starts from inside that call.
  const compile = (scene, camera, onProgress = null) => {
    if (!direct) return renderer.compileAsync(scene, camera, null, onProgress);
    let done; renderer.render = (s, c) => { done = renderer.compileAsync(s, c, null, onProgress); };
    try { direct.render(scene, camera); } finally { delete renderer.render; }
    return done;
  };
  return { renderer, render, compile, webgpu, vrSupported, hasXRGPU };
}
