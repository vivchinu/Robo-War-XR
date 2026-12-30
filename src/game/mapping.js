// How the pilot's hands drive the giant robot hands. Everything is in pilot space (origin = eye point).
import { Vector3 } from 'three';

export const EYE_HEIGHT = 4.3;     // cockpit height above the ground, metres
export const GAIN = 4.4;           // robot hand travel per metre of real hand travel
export const GAIN_Z = 5;           // a little more forward, so short arms can still land a punch (contact at a wrist reach of about 0.42 m)
export const HAND_SCALE = 4.6;     // robot hand size relative to the pilot's hand
export const PILOT_REST = new Vector3(0, -0.35, -0.3);
export const ROBOT_REST = new Vector3(0, -1.05, -2.15);
const SCALE = new Vector3(GAIN, GAIN, GAIN_Z);
export const FIST_RADIUS = 0.42;

export function pilotToRobot(wrist, out) {
  out.subVectors(wrist, PILOT_REST).multiply(SCALE).add(ROBOT_REST);
  out.z = Math.min(out.z, -1.35);  // never inside the cab
  out.y = Math.max(out.y, 0.35 - EYE_HEIGHT);
  return out;
}
export function robotToPilot(robot, out) { return out.subVectors(robot, ROBOT_REST).divide(SCALE).add(PILOT_REST); }
/** The same mapping for directions, so the robot's forearm lines up with the pilot's. */
export function pilotDirToRobot(dir, out) { return out.copy(dir).multiply(SCALE).normalize(); }
