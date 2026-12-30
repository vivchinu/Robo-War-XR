// What the headset shows while its shaders compile: one steady line of text in the dark, placed where the player first looks.
import * as THREE from 'three/webgpu';
import { TextPanel, FONT, FONT_TITLE, fitText } from '../gfx/hud.js';

export function createLoadingRoom() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(90, 1, 0.05, 50), panel = new TextPanel(1.5, 0.42, { px: 640, order: 1, overlay: true }), q = new THREE.Quaternion(), v = new THREE.Vector3();
  scene.background = new THREE.Color(0x07090b); scene.add(panel.mesh, camera); let placed = false, k = 0;
  return {
    scene, camera,
    reset() { placed = false; k = 0; },
    /** done: 0..1 */
    progress(done) { k = Math.max(k, done); },
    /** pose: the XRViewerPose of this frame */
    update(pose, dt) {
      if (!placed && pose) { const p = pose.transform.position, o = pose.transform.orientation; q.set(o.x, o.y, o.z, o.w); v.set(0, 0, -1).applyQuaternion(q).setY(0); if (v.lengthSq() < 0.01) v.set(0, 0, -1); v.normalize(); panel.mesh.position.set(p.x + v.x * 2.2, p.y - 0.1, p.z + v.z * 2.2); panel.mesh.rotation.set(0, Math.atan2(-v.x, -v.z), 0); placed = true; }
      const bars = Math.round(k * 20); panel.show(placed);
      panel.set('load' + bars, (c, w, h) => {
        fitText(c, 'STARTING YOUR MACHINE', FONT_TITLE, 96, w * 0.94); c.fillStyle = '#ffb01c'; c.fillText('STARTING YOUR MACHINE', w / 2, h * 0.3);
        for (let i = 0; i < 20; i++) { c.fillStyle = i < bars ? '#ffb01c' : '#2b3239'; c.fillRect(w * 0.15 + i * w * 0.035, h * 0.56, w * 0.027, h * 0.1); }
        c.font = `500 ${h * 0.13}px ${FONT}`; c.fillStyle = '#cfdbe3'; c.fillText('Look straight ahead', w / 2, h * 0.84);
      });
      panel.update(dt);
    },
  };
}
