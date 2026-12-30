// Everything that is downloaded instead of built in code: the baked cockpit, two robot models and their textures.
import { loadModel, loadTexture } from './models.js';

export async function loadAssets() {
  const [cockpit, cLight, arm, mark5, mGlow, mNormal, kuma, kColor, kOrm, kNormal] = await Promise.all([
    loadModel('cockpit.rwm'), loadTexture('cockpit-light.webp'), loadModel('arm.rwm'),
    loadModel('mark5.rwm'), loadTexture('mark5-glow.webp'), loadTexture('mark5-normal.webp'),
    loadModel('kuma.rwm'), loadTexture('kuma-color.webp', { srgb: true }), loadTexture('kuma-orm.webp'), loadTexture('kuma-normal.webp'),
  ]);
  cockpit.light = cLight;
  mark5.maps = { glow: mGlow, glowPower: 5, normal: mNormal, normalScale: 0.55 };
  kuma.maps = { color: kColor, orm: kOrm, normal: kNormal, normalScale: 1, uvScale: 0.11 };
  return { cockpit, arm, mark5, kuma };
}
