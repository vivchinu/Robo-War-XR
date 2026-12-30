"""The player's robot arm. Run: blender -b --factory-startup --python art/blender/arm.py
Every bone is modelled around its own origin with -z pointing toward the hand and +y as the top. src/gfx/arm.js moves the bones."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

MOUNT, UPPER, STAGE, RAM, FORE, CUFF, BALL, HAND, PA0, PA1, PB0, PB1, PE0, PE1 = range(14)
FORE_LEN = 1.36  # elbow to wrist, must match arm.js

reset()
Mat('worn', 0xb9bdbf, 0.32, 0.75)
Mat('wornY', 0xd8b878, 0.34, 0.6)
Mat('wornD', 0x6c7278, 0.3, 0.85)
white = Mat('white', 0xd2d6d8, 0.4, 0.12, edge='worn')
yellow = Mat('yellow', 0xe0930c, 0.38, 0.18, edge='wornY')
dark = Mat('dark', 0x1b1d21, 0.5, 0.6, edge='wornD')
mid = Mat('mid', 0x3c4249, 0.46, 0.6, edge='wornD')
steel = Mat('steel', 0x949aa0, 0.24, 0.95)
chrome = Mat('chrome', 0xc9d0d6, 0.1, 1.0)
brass = Mat('brass', 0xa8792c, 0.3, 0.9)
rubber = Mat('rubber', 0x0d0e10, 0.92, 0)
red = Mat('red', 0x7a1f12, 0.7, 0)
cyan = Mat('cyan', 0x39c6ff, 0.4, 0, 0.8)
orange = Mat('orange', 0xff6a14, 0.4, 0, 0.55)
ink = Mat('ink', 0x14161a, 0.6, 0.1)

K = Kit('ARM')


def bolts(n, r, z, size=0.013, mat=steel, y0=0.0, axis='z'):
    for i in range(n):
        a = 2 * math.pi * i / n + y0
        p = (math.cos(a) * r, math.sin(a) * r, z) if axis == 'z' else (z, math.cos(a) * r, math.sin(a) * r)
        with K.at(p, (H, 0, 0) if axis == 'z' else (0, 0, -H if z > 0 else H)):
            K.bolt((0, 0, 0), size, mat)


# ------------------------------------------------------------------ shoulder mount, bolted to the hull
K.bone = MOUNT
K.cyl(0.34, 0.2, (0, 0, 0.3), dark, axis='z', n=36, bevel=0.03)
K.cyl(0.3, 0.1, (0, 0, 0.17), yellow, axis='z', n=36, bevel=0.02)
K.cyl(0.24, 0.12, (0, 0, 0.09), steel, axis='z', n=32, bevel=0.012)
bolts(10, 0.265, 0.115, 0.018)

# ------------------------------------------------------------------ upper arm: shoulder ball, armoured sleeve, two telescoping stages
K.bone = UPPER
K.ball(0.25, (0, 0, 0), mid, n=32, m=18)
for s in (-1, 1):
    K.cyl(0.17, 0.09, (s * 0.25, 0, 0), white, axis='x', n=32, bevel=0.018)
    K.cyl(0.115, 0.05, (s * 0.31, 0, 0), yellow, axis='x', n=28, bevel=0.012)
    K.cyl(0.05, 0.03, (s * 0.34, 0, 0), steel, axis='x', n=18, bevel=0.006)
K.loft([(-0.12, 0.4, 0.38), (-0.22, 0.5, 0.47), (-0.55, 0.5, 0.46), (-0.86, 0.44, 0.41), (-0.93, 0.4, 0.37)], white, n=36, power=3.4, angle=40)
K.loft([(-0.24, 0.3, 0.05, 0, 0.235, 4), (-0.3, 0.33, 0.07, 0, 0.238, 4), (-0.72, 0.3, 0.07, 0, 0.222, 4), (-0.8, 0.24, 0.05, 0, 0.206, 4)], yellow, n=24, angle=40)
for i in range(4):
    K.box((0.18, 0.012, 0.022), (0, 0.276 - i * 0.0035, -0.4 - i * 0.055), ink, bevel=0.003, seg=1)
K.cyl(0.215, 0.07, (0, 0, -0.95), dark, axis='z', n=36, bevel=0.012)
K.ring(0.2, 0.014, (0, 0, -0.99), brass, axis='z', n=36, m=8)
bolts(8, 0.196, -0.985, 0.012)
for s in (-1, 1):
    K.tube([(s * 0.2, -0.1, -0.05), (s * 0.29, -0.13, -0.28), (s * 0.275, -0.12, -0.62), (s * 0.2, -0.09, -0.9)], 0.024, rubber, n=10)
    for z in (-0.3, -0.62):
        K.box((0.03, 0.075, 0.04), (s * 0.262, -0.122, z), steel, bevel=0.006)

K.bone = STAGE  # local origin sits at the stage's front end
K.cyl(0.165, 1.35, (0, 0, 0.675), mid, axis='z', n=32, bevel=0.01)
K.cyl(0.18, 0.06, (0, 0, 0.03), steel, axis='z', n=32, bevel=0.01)
K.ring(0.166, 0.01, (0, 0, -0.004), brass, axis='z', n=32, m=8)
for i in range(3):
    K.ring(0.166, 0.006, (0, 0, 0.12 + i * 0.03), dark, axis='z', n=32, m=6)

K.bone = RAM  # origin at the elbow
K.cyl(0.115, 1.6, (0, 0, 0.87), chrome, axis='z', n=28, bevel=0.008)
K.loft([(0.36, 0.25, 0.25), (0.3, 0.34, 0.32), (0.2, 0.4, 0.33), (0.13, 0.41, 0.3)], white, n=28, power=3.6, angle=40)
for s in (-1, 1):  # fork around the elbow
    K.box((0.055, 0.27, 0.3), (s * 0.215, 0, 0.1), dark, bevel=0.018)
    K.cyl(0.135, 0.055, (s * 0.215, 0, 0), dark, axis='x', n=28, bevel=0.012)

# ------------------------------------------------------------------ forearm: what the pilot sees most
K.bone = FORE
K.ball(0.185, (0, 0, 0), mid, n=32, m=18)
K.cyl(0.165, 0.36, (0, 0, 0), dark, axis='x', n=32, bevel=0.014)
for s in (-1, 1):
    K.cyl(0.118, 0.05, (s * 0.262, 0, 0), yellow, axis='x', n=32, bevel=0.012)
    K.cyl(0.086, 0.03, (s * 0.292, 0, 0), dark, axis='x', n=28, bevel=0.006)
    K.ring(0.066, 0.008, (s * 0.306, 0, 0), cyan, axis='x', n=28, m=8)
    K.cyl(0.04, 0.03, (s * 0.306, 0, 0), steel, axis='x', n=6, bevel=0.005)
    bolts(8, 0.102, s * 0.286, 0.009, axis='x', y0=0.2)
# inner structure, then armour in layers with real gaps between them
K.loft([(-0.08, 0.3, 0.29), (-0.2, 0.36, 0.35), (-0.9, 0.31, 0.3), (-1.04, 0.29, 0.28)], dark, n=32, power=3, angle=40)
K.loft([(-0.17, 0.36, 0.33), (-0.21, 0.44, 0.405), (-0.42, 0.468, 0.43), (-0.62, 0.448, 0.41), (-0.66, 0.41, 0.375)], white, n=44, power=3.2, angle=36)
K.loft([(-0.69, 0.4, 0.36), (-0.72, 0.428, 0.386), (-0.9, 0.385, 0.35), (-0.985, 0.36, 0.326), (-1.005, 0.33, 0.3)], white, n=44, power=3.2, angle=36)
K.loft([(-0.655, 0.418, 0.38), (-0.695, 0.413, 0.375)], rubber, n=36, power=3.2, angle=36)
# top plate, seen end-on by the pilot
K.loft([(-0.235, 0.2, 0.04, 0, 0.205, 5), (-0.27, 0.262, 0.062, 0, 0.212, 5), (-0.56, 0.255, 0.062, 0, 0.21, 5), (-0.635, 0.2, 0.04, 0, 0.194, 5)], yellow, n=28, angle=40)
K.loft([(-0.735, 0.17, 0.036, 0, 0.188, 5), (-0.76, 0.215, 0.054, 0, 0.19, 5), (-0.9, 0.2, 0.052, 0, 0.175, 5), (-0.96, 0.16, 0.034, 0, 0.162, 5)], yellow, n=28, angle=40)
K.box((0.15, 0.02, 0.16), (0, 0.24, -0.4), ink, bevel=0.006)
for i in range(5):
    K.box((0.12, 0.014, 0.012), (0, 0.251, -0.342 - i * 0.029), mid, bevel=0.003, seg=1, rot=(0.5, 0, 0))
K.text('RW-01', 0.062, ink, 0.004, (0, 0.2108, -0.832), (-H - 0.105, 0, 0))
for x, z in ((-0.1, -0.29), (0.1, -0.29), (-0.1, -0.53), (0.1, -0.53)):
    K.bolt((x, 0.241, z), 0.011, steel)
for s in (-1, 1):
    # recessed side pack: hydraulic lines held by clamps
    K.box((0.05, 0.13, 0.4), (s * 0.216, -0.015, -0.42), ink, bevel=0.012)
    for y in (0.022, -0.012, -0.046):
        K.rod((s * 0.247, y, -0.235), (s * 0.247, y, -0.605), 0.0125, steel if y != -0.012 else brass, n=12)
    for z in (-0.3, -0.42, -0.54):
        K.box((0.036, 0.116, 0.026), (s * 0.243, -0.012, z), mid, bevel=0.005)
    K.box((0.012, 0.018, 0.13), (s * 0.206, 0.075, -0.83), orange, bevel=0.004, seg=1)
    K.box((0.02, 0.07, 0.16), (s * 0.196, -0.01, -0.84), mid, bevel=0.008)
    for i in range(4):
        K.box((0.016, 0.052, 0.01), (s * 0.204, -0.01, -0.79 - i * 0.032), ink, bevel=0.002, seg=1)
    K.tube([(s * 0.12, -0.17, -0.1), (s * 0.165, -0.2, -0.3), (s * 0.15, -0.19, -0.65), (s * 0.1, -0.15, -1.0)], 0.02, rubber, n=10)
K.loft([(-0.24, 0.17, 0.05, 0, -0.205, 5), (-0.3, 0.2, 0.07, 0, -0.215, 5), (-0.85, 0.17, 0.06, 0, -0.18, 5), (-0.95, 0.12, 0.04, 0, -0.155, 5)], mid, n=20, angle=40)
K.cyl(0.142, 0.16, (0, 0, -1.05), steel, axis='z', n=32, bevel=0.008)

# ------------------------------------------------------------------ cuff: turns with the hand, like a real forearm. Origin at the wrist.
K.bone = CUFF
K.lathe([(0.1, 0.315), (0.176, 0.315), (0.196, 0.3), (0.196, 0.245), (0.186, 0.238)], (0, 0, 0), white, n=44, axis='z', angle=28)
K.lathe([(0.186, 0.24), (0.186, 0.222)], (0, 0, 0), cyan, n=44, axis='z')
K.lathe([(0.184, 0.224), (0.205, 0.218), (0.208, 0.2), (0.208, 0.158), (0.202, 0.148), (0.186, 0.142)], (0, 0, 0), yellow, n=44, axis='z', angle=28)
K.lathe([(0.19, 0.146), (0.194, 0.134), (0.194, 0.108), (0.186, 0.088), (0.166, 0.076), (0.15, 0.082), (0.146, 0.12)], (0, 0, 0), dark, n=44, axis='z', angle=28)
bolts(12, 0.19, 0.142, 0.0085, brass)
for a in (0.62, math.pi - 0.62):  # brackets for the wrist rams
    with K.at((0, 0, 0), (0, 0, a)):
        K.box((0.05, 0.05, 0.05), (0.212, 0, 0.27), mid, bevel=0.008)
        K.cyl(0.018, 0.062, (0.232, 0, 0.27), steel, axis='y', n=14, bevel=0.003)
for i in range(3):
    with K.at((0, 0, 0), (0, 0, -H + (i - 1) * 0.5)):
        K.box((0.012, 0.045, 0.03), (0.21, 0, 0.18), ink, bevel=0.003, seg=1)

# ------------------------------------------------------------------ wrist ball: a ribbed boot that fills the joint at every angle
K.bone = BALL
prof = []
for i in range(41):
    a = math.pi * (0.08 + 0.84 * i / 40)
    r = 0.158 + (0.0075 if i % 4 < 2 else -0.0045)
    prof.append((math.sin(a) * r, -math.cos(a) * r))
K.lathe([(0, prof[0][1])] + prof + [(0, prof[-1][1])], (0, 0, 0), rubber, n=36, axis='z', angle=60)

# ------------------------------------------------------------------ hand flange: from the round joint to the flat palm. Origin at the wrist.
K.bone = HAND
K.loft([(0.05, 0.352, 0.34, 0, 0, 2.05), (0.028, 0.378, 0.362, 0, 0, 2.1), (-0.02, 0.386, 0.34, 0.004, -0.004, 2.3), (-0.09, 0.392, 0.236, 0.014, -0.01, 3.0), (-0.15, 0.385, 0.176, 0.018, -0.014, 4.2)], dark, n=48, angle=44)
K.lathe([(0.17, 0.052), (0.184, 0.06), (0.197, 0.052), (0.197, 0.02), (0.186, 0.012)], (0, 0, 0), steel, n=44, axis='z', angle=30)
K.loft([(-0.005, 0.26, 0.05, 0, 0.158, 4), (-0.04, 0.29, 0.066, 0, 0.142, 4), (-0.12, 0.27, 0.056, 0.01, 0.098, 4), (-0.165, 0.22, 0.036, 0.014, 0.078, 4)], white, n=28, angle=40)
for s in (-1, 1):
    K.box((0.034, 0.04, 0.044), (s * 0.106, 0.142, -0.105), mid, bevel=0.007)
    K.cyl(0.015, 0.05, (s * 0.106, 0.156, -0.105), steel, axis='x', n=14, bevel=0.003)
bolts(8, 0.184, 0.056, 0.0085, brass, 0.39)

# ------------------------------------------------------------------ rams. Outer: origin at its anchor, along -z. Inner: origin at the far anchor, along +z.
for a, b, r, lo, li in ((PA0, PA1, 0.024, 0.25, 0.27), (PB0, PB1, 0.024, 0.25, 0.27), (PE0, PE1, 0.045, 0.5, 0.52)):
    K.bone = a
    K.cyl(r, lo, (0, 0, -lo / 2 - r * 0.3), dark, axis='z', n=16, bevel=r * 0.15)
    K.cyl(r * 1.16, r * 0.8, (0, 0, -lo), brass, axis='z', n=16, bevel=r * 0.15)
    K.ball(r * 1.15, (0, 0, 0), steel, n=14, m=8)
    K.bone = b
    K.cyl(r * 0.52, li, (0, 0, li / 2), chrome, axis='z', n=14, bevel=0.002)
    K.ball(r * 1.05, (0, 0, 0), steel, n=14, m=8)

if __name__ == '__main__':
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    # lay the bones out in a natural pose, so the .blend file shows a whole arm
    place = {MOUNT: (0, 0, 2.9), UPPER: (0, 0, 2.9), STAGE: (0, 0, 1.9 - 0.3), RAM: (0, 0, FORE_LEN), FORE: (0, 0, FORE_LEN), PA0: (0.17, 0.14, 0.27), PB0: (-0.17, 0.14, 0.27), PA1: (0.106, 0.156, -0.105), PB1: (-0.106, 0.156, -0.105), PE0: (0, -0.33, 2.3), PE1: (0, -0.23, 1.1)}
    K.export(os.path.join(here, 'out', 'arm.bin'), {'fore': FORE_LEN, 'place': [place.get(b, (0, 0, 0)) for b in range(14)]})
    for o in K.objects:
        p = place.get(o['bone'])
        if p:
            o.data.transform(Matrix.Translation(p))
    out = os.environ.get('PREVIEW')
    if out:
        preview(out + '/arm-a.jpg', (-0.9, 1.0, 2.6), (0, 0, 0.6), 42)
        preview(out + '/arm-b.jpg', (1.3, 0.45, 0.3), (0, 0, 0.35), 45)
    save(os.path.join(here, 'arm.blend'))
    print('TRIS by bone', {b: sum(len(o.data.polygons) for o in K.objects if o['bone'] == b) for b in range(14)})
