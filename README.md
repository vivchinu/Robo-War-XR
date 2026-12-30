# Robo War XR

A robot fighting game for Meta Quest 3 that runs in the headset's browser. You sit in the cockpit and a
five-metre robot copies your hands. It uses WebGPU, WebXR and hand tracking.

Two robot models are by other artists: **MARK 5** and the **KUMA** arms. The KUMA model may not be used
commercially. See [CREDITS.md](CREDITS.md). Everything else is made in code.

**Play it: https://vivchinu.github.io/Robo-War-XR/** (open it in Quest Browser, or on a PC with a mouse)

## Play it on a Quest 3

Turn on hand tracking in the headset settings, put the controllers down, open the link above in Quest
Browser and press **Enter VR**.

To run your own copy while you change the code, connect the headset to your PC in one of two ways.

**USB cable** (developer mode on). On the PC, in two terminals:

    npm install
    npm run dev

    metavr adb reverse tcp:5199 tcp:5199

Then open `http://localhost:5199` in Quest Browser. Plain `adb reverse tcp:5199 tcp:5199` works too.

**Same Wi-Fi.** On the PC run `npm run dev:quest`, then open `https://<PC address>:5199` in Quest Browser
and accept the certificate warning. VR only works on a secure page, so the `https` matters.

**Updating the hosted game.** `npm run deploy` builds the game and publishes it to the `gh-pages` branch,
which GitHub Pages serves. For any other HTTPS host, run `npm run build` and upload `dist/`.

WebGPU inside VR needs Quest Browser 156 or later. Older versions use WebGL 2 automatically.
The line under the buttons on the start page says which one you have.

## Hand moves

The first launch runs an eight-step guide with ghost hands to copy. Each step finishes when the tracker
sees you do the move.

| Move | How |
| --- | --- |
| Link up | Hold both open palms in front of you. This also centres the cockpit. |
| Punch | Make a fist and strike forward. Faster hits harder, and the head takes 60% more. |
| Guard | Both fists beside your face. Raise them just before impact to parry and stun. |
| Dodge | Lean away from straight punches and slams. Duck under hooks. |
| Throw a car | Reach an open hand toward a car until it glows, close your fist, swing and let go. |
| Palm blast | Show an open palm until it charges, then push. Breaks guards. |
| Overdrive | When the gold meter is full, push both palms out and hold. |
| Buttons | Poke them with your index finger. |

Controllers also work: squeeze the grip or trigger to make a fist.

On a PC, choose **Play with mouse**. The keys are listed on screen.

## Opponents and scenes

You fight RIVET, KRAKEN, OVERLORD and then MARK 5. Short scenes play at launch, when an opponent arrives and
at a knockout. Skip one by holding an open palm forward, holding both triggers, or pressing Space. The
**Scenes** button in the cockpit menu turns them off.

In VR the scenes never move your view: each shot is a fixed viewpoint reached through a fade.

## Tuning

- `src/xr/gestures.js`, `TUNING`: how fast a punch must be, how far to lean, and so on.
- `src/game/mapping.js`: how far the robot's hands travel for yours.
- `src/game/combat.js`, `OPPONENTS`: health, speed and attacks of each robot.
- `src/game/cinema.js`: the shots, their length and their cameras.
- `?hz=90` asks for a different refresh rate (the default is 72). `?api=webgl` forces WebGL 2.

## Rebuilding the models

- `npm run bake` rebuilds the cockpit and its baked lighting. Run it after editing `scripts/cockpit-shell.mjs`.
- `npm run models` rebuilds MARK 5 and KUMA from the original downloads. Put `mech_with_arms.glb` and
  `kuma_heavy_robot_r-9000s.glb` in a folder called `models-src`. Git ignores that folder.

## Testing without a headset

- `npm test` checks gestures, reach and combat rules.
- `http://localhost:5199/?emulate` simulates a Quest 3 with tracked hands. Add `&controllers`, `&stereo`,
  `&api=webgl`, or `&timer` (keeps running while the window is hidden).
- `src/dev-autoplay.js` and `src/dev-xrplay.js` play the game by script. They are not in the build.
