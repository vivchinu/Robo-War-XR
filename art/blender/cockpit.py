"""The pilot's cockpit: geometry, controls and baked light.
Run: blender -b --factory-startup --python art/blender/cockpit.py        PREVIEW=<folder> also renders pictures, DRAFT=1 skips the light bake.
Pilot space: the eye is the origin, -z forward, metres at true human scale. Rule: only things that work may look like controls."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

reset()
Mat('worn', 0x9aa1a8, 0.3, 0.85)
Mat('wornY', 0xe6c27c, 0.34, 0.5)
Mat('wornP', 0xc9cdd1, 0.34, 0.6)
char = Mat('char', 0x2a2e34, 0.48, 0.45, edge='worn')
shell = Mat('shell', 0x4a5058, 0.5, 0.35, edge='worn')
pale = Mat('pale', 0xa3a8ac, 0.5, 0.15, edge='wornP')
plain = Mat('plain', 0x2a2e34, 0.55, 0.4)
yellow = Mat('yellow', 0xe59a0d, 0.38, 0.1, edge='wornY')
steel = Mat('steel', 0x959ba1, 0.24, 0.95)
brass = Mat('brass', 0xb0803a, 0.28, 0.9)
black = Mat('black', 0x101114, 0.7, 0.1)
rubber = Mat('rubber', 0x141518, 0.94, 0)
tan = Mat('tan', 0x7d4522, 0.62, 0)
tan2 = Mat('tan2', 0x5e3118, 0.66, 0)
hide = Mat('hide', 0x24211f, 0.68, 0)
thread = Mat('thread', 0xe0a040, 0.7, 0)
red = Mat('red', 0xb3200e, 0.4, 0.05)
hose_r = Mat('hose_r', 0x7a2114, 0.75, 0)
hose_b = Mat('hose_b', 0x23506e, 0.75, 0)
armor = Mat('armor', 0xc87c0e, 0.42, 0.2, edge='wornY')
ink = Mat('ink', 0xe9eef0, 0.6, 0)
letter = Mat('letter', 0xe9eef0, 0.6, 0, 0.2)  # backlit lettering: too fine for the light map, and readable with the cabin dark
letter_y = Mat('letter_y', 0xf0a83c, 0.6, 0, 0.3)
inkd = Mat('inkd', 0x15171a, 0.6, 0)
warm = Mat('warm', 0xffd9a0, 0.4, 0, 1.0)
cyan = Mat('cyan', 0x2ab4ff, 0.4, 0, 0.62)
amber = Mat('amber', 0xff9a1c, 0.4, 0, 0.7)
hot = Mat('hot', 0xff3a18, 0.4, 0, 0.75)
green = Mat('green', 0x48ff92, 0.4, 0, 0.6)
flood = Mat('flood', 0xfff1d0, 0.4, 0, 0.9)

K = Kit('COCKPIT')
# Moving parts. Bone numbers and names are shared with src/gfx/cockpit.js through the exported file.
POWER, VENT, SW0, HORN, WIPER = 1, 2, 3, 7, 8
SWITCHES = ['LIGHTS', 'WIPERS', 'CABIN', 'MUSIC']
SW_Z = [-0.352, -0.304, -0.256, -0.208]
LEVER_X, LEVER_Y, LEVER_Z = 0.497, -0.462, -0.3
POWER_X = -0.628  # outboard, so the lever never hides its own labels
HORN_AT = (0.3, 0.262, -0.245)
TAG_POWER, TAG_SW, TAG_VENT, TAG_LAMP = 1, 4, 8, 9
DECK = -0.4195  # top of the side consoles
GLASS_TILT = 0.1408  # the windscreen leans back this far
WIPER_AT = (0, -0.4286, -0.7357)
ctl = {
    'power': dict(bone=POWER, pivot=(POWER_X, LEVER_Y, LEVER_Z), grip=(POWER_X, LEVER_Y + 0.142, LEVER_Z), tag=TAG_POWER),
    'vent': dict(bone=VENT, pivot=(LEVER_X, LEVER_Y, LEVER_Z), grip=(LEVER_X, LEVER_Y + 0.142, LEVER_Z), tag=TAG_VENT),
    'wiper': dict(bone=WIPER, pivot=WIPER_AT, tilt=GLASS_TILT),
    'globe': (0.592, DECK + 0.014, -0.468),
    'horn': dict(bone=HORN, pivot=HORN_AT, grip=HORN_AT, tag=0),
    'switches': [dict(name=n, bone=SW0 + i, pivot=(0.645, -0.4145, SW_Z[i]), tag=TAG_SW + i) for i, n in enumerate(SWITCHES)],
}


def bolts(points, r=0.005, axis='y', rot=None):
    for p in points:
        if rot:
            with K.at(p, rot):
                K.bolt((0, 0, 0), r, steel)
        else:
            K.bolt(p, r, steel, axis=axis)


def label(t, size, pos, rot=(-H, 0, 0), mat=letter):
    K.text(t, size, mat, 0.0008, pos, rot, density=0.6)


# ================================================================ middle of the cab
K.density = 1.3
# dashboard: one folded body from side to side, padded roll on top
dash = [(-0.79, -0.425), (-0.7, -0.43), (-0.655, -0.462), (-0.612, -0.655), (-0.64, -0.7), (-0.79, -0.7)]
K.prism([(z, y) for z, y in dash], 1.02, char, bevel=0.01, rot=(0, -H, 0), seg=2)
roll = [(-0.75, -0.44, -0.668), (-0.5, -0.426, -0.69), (0, -0.418, -0.704), (0.5, -0.426, -0.69), (0.75, -0.44, -0.668)]
K.tube(roll, 0.031, hide, n=14, res=7)
K.seam([(x, y + 0.029, z + 0.012) for x, y, z in roll], thread)
# impact rail with the overdrive meter on it
K.rod((-0.47, -0.372, -0.662), (0.47, -0.372, -0.662), 0.0155, steel, n=20)
for s in (-1, 1):
    K.cyl(0.0215, 0.115, (s * 0.41, -0.372, -0.662), rubber, axis='x', n=20, bevel=0.005)
    for i in range(5):
        K.ring(0.0212, 0.0018, (s * (0.37 + i * 0.02), -0.372, -0.662), black, axis='x', n=18, m=5)
    K.tube([(s * 0.48, -0.372, -0.662), (s * 0.515, -0.378, -0.668), (s * 0.525, -0.42, -0.685)], 0.0155, steel, n=14)
    K.cyl(0.028, 0.012, (s * 0.525, -0.425, -0.687), char, n=18)
    K.beam((s * 0.2, -0.38, -0.668), (s * 0.2, -0.43, -0.7), 0.03, 0.014, char, bevel=0.004)
with K.at((0, -0.3575, -0.648), (0.5708, 0, 0)):
    K.box((0.672, 0.02, 0.032), (0, 0, 0), yellow, bevel=0.007)
    K.box((0.632, 0.004, 0.022), (0, 0.0095, 0), black, bevel=0.0015)
    for s in (-1, 1):
        K.bolt((s * 0.327, 0.01, 0), 0.0045, steel)

# main display: deep housing, soft visor, two hoses that feed it
with K.at((0, -0.53, -0.612), (-0.42, 0, 0)):
    K.box((0.412, 0.226, 0.07), (0, -0.002, -0.034), char, bevel=0.016, seg=3)
    K.box((0.374, 0.186, 0.012), (0, 0, 0.0015), shell, bevel=0.005)
    K.box((0.353, 0.165, 0.004), (0, 0, 0.0062), black, bevel=0.0015)
    for x in (-0.18, 0.18):
        for y in (-0.086, 0.086):
            with K.at((x, y, 0.0075), (H, 0, 0)):
                K.bolt((0, 0, 0), 0.0036, steel)
    K.loft([(-0.198, 0.05, 0.02, 0.012, 0.106, 3), (-0.16, 0.074, 0.022, 0.022, 0.111, 3), (0.16, 0.074, 0.022, 0.022, 0.111, 3), (0.198, 0.05, 0.02, 0.012, 0.106, 3)], hide, n=16, rot=(0, -H, 0))
    K.box((0.3, 0.012, 0.01), (0, -0.103, 0.002), yellow, bevel=0.003)
    for s in (-1, 1):
        K.box((0.012, 0.15, 0.05), (s * 0.211, 0, -0.024), yellow, bevel=0.004)
for s in (-1, 1):
    # dash wings: a vent and a small working-pressure gauge each side
    with K.at((s * 0.335, -0.552, -0.6345), (-0.215, 0, 0)):
        K.box((0.2, 0.17, 0.008), (0, 0, 0), shell, bevel=0.003)
        K.cyl(0.032, 0.014, (s * 0.048, 0.036, 0.006), steel, axis='z', n=28, bevel=0.003)
        K.cyl(0.0275, 0.004, (s * 0.048, 0.036, 0.0125), inkd, axis='z', n=28, bevel=0.0005)
        for i in range(9):
            a = -2.2 + i * 0.55
            with K.at((s * 0.048 + math.sin(a) * 0.0225, 0.036 + math.cos(a) * 0.0225, 0.0148), (0, 0, -a)):
                K.box((0.0014, 0.0055, 0.0006), (0, 0, 0), ink, bevel=0)
        with K.at((s * 0.048, 0.036, 0.0155), (0, 0, 0.9 * s)):
            K.box((0.0018, 0.021, 0.001), (0, 0.008, 0), hot, bevel=0)
            K.cyl(0.004, 0.003, (0, 0, 0), steel, axis='z', n=10, bevel=0.0005)
        K.box((0.076, 0.056, 0.004), (-s * 0.046, 0.036, 0.0045), black, bevel=0.002)
        for i in range(5):
            K.box((0.07, 0.0022, 0.012), (-s * 0.046, 0.015 + i * 0.0105, 0.009), pale, bevel=0.0006, seg=1, rot=(0.6, 0, 0))
        label('HYDRAULICS' if s < 0 else 'REACTOR', 0.0092, (0, -0.032, 0.0047), (0, 0, 0))
        K.box((0.16, 0.003, 0.002), (0, -0.045, 0.0045), amber if s < 0 else cyan, bevel=0)
        bolts([(x, y, 0.004) for x in (-0.092, 0.092) for y in (-0.077, 0.077)], 0.0035, rot=(H, 0, 0))

# pedestal and footwell
K.density = 0.55
K.loft([(-1.24, 0.34, 0.2, 0, 0.72), (-1.12, 0.24, 0.14, 0, 0.71), (-0.76, 0.22, 0.12, 0, 0.7), (-0.68, 0.36, 0.14, 0, 0.69)], char, n=20, axis='y', power=4, angle=40)
for i in range(6):
    K.box((0.15, 0.007, 0.014), (0, -0.84 - i * 0.026, -0.6385), black, bevel=0.002, seg=1, rot=(0.5, 0, 0))
for s, m in ((-1, hose_r), (1, hose_b)):
    K.tube([(s * 0.14, -0.64, -0.64), (s * 0.19, -0.78, -0.6), (s * 0.17, -1.0, -0.6), (s * 0.13, -1.2, -0.62)], 0.0145, m, n=10, res=8)
    K.tube([(s * 0.1, -0.64, -0.63), (s * 0.145, -0.8, -0.585), (s * 0.125, -1.02, -0.585), (s * 0.09, -1.2, -0.61)], 0.01, rubber, n=8, res=8)
    for p in ((s * 0.17, -1.0, -0.6),):
        K.box((0.07, 0.018, 0.045), (p[0] - s * 0.02, p[1], p[2]), steel, bevel=0.004)
    # pedals
    with K.at((s * 0.2, -1.085, -0.43), (0.72, 0, 0)):
        K.box((0.125, 0.014, 0.23), (0, 0, 0), steel, bevel=0.005)
        for i in range(6):
            K.box((0.108, 0.009, 0.013), (0, 0.01, -0.085 + i * 0.034), rubber, bevel=0.003, seg=1)
    K.beam((s * 0.2, -1.2, -0.44), (s * 0.2, -1.06, -0.52), 0.035, 0.02, yellow, bevel=0.005)
    K.box((0.12, 0.012, 0.014), (s * 0.34, -0.735, -0.63), amber, bevel=0.003)
# front bulkhead with a padded knee roll and pressed ribs
K.box((1.62, 0.56, 0.03), (0, -0.965, -0.7), shell, bevel=0)
for s in (-1, 1):
    K.box((0.4, 0.3, 0.02), (s * 0.36, -0.93, -0.68), char, bevel=0.009)
    for i in range(4):
        K.box((0.32, 0.018, 0.012), (s * 0.36, -0.83 - i * 0.066, -0.668), shell, bevel=0.005)
    bolts([(s * 0.36 + x, -0.93 + y, -0.669) for x in (-0.18, 0.18) for y in (-0.13, 0.13)], 0.006, rot=(H, 0, 0))
    K.rod((s * 0.16, -0.715, -0.655), (s * 0.6, -0.715, -0.655), 0.022, hide, n=14)
K.box((1.6, 0.04, 1.36), (0, -1.245, 0), plain, bevel=0)
for i in range(13):
    K.box((0.62, 0.014, 0.011), (0, -1.212, -0.6 + i * 0.045), steel, bevel=0.002, seg=1)
for x in (-0.31, 0, 0.31):
    K.box((0.014, 0.02, 0.58), (x, -1.214, -0.33), char, bevel=0.002, seg=1)

# ================================================================ seat: shaped cushions, piping, harness
K.density = 0.8
K.loft([(0.3, 0.3, 0.075, 0, -0.735, 3), (0.26, 0.38, 0.115, 0, -0.735, 3), (0.0, 0.4, 0.12, 0, -0.735, 3), (-0.14, 0.39, 0.115, 0, -0.732, 3), (-0.2, 0.34, 0.08, 0, -0.738, 3)], tan2, n=28, angle=70)
K.quilt(0.29, 0.4, 3, 4, 0.016, (0, -0.6795, 0.05), tan, k=4)
with K.at((0, -0.36, 0.385), (H + 0.1, 0, 0)):
    K.loft([(0.34, 0.34, 0.08, 0, 0, 3), (0.28, 0.42, 0.115, 0, 0, 3), (-0.24, 0.42, 0.115, 0, 0, 3), (-0.36, 0.3, 0.08, 0, 0, 3)], tan2, n=28, angle=70)
    K.quilt(0.28, 0.54, 3, 5, 0.018, (0, 0.056, -0.02), tan, k=4)
for s in (-1, 1):
    K.loft([(0.29, 0.06, 0.1, s * 0.215, -0.7, 2.6), (0.22, 0.095, 0.155, s * 0.215, -0.695, 2.6), (-0.1, 0.09, 0.145, s * 0.212, -0.697, 2.6), (-0.19, 0.055, 0.09, s * 0.205, -0.712, 2.6)], hide, n=20, angle=70)
    K.seam([(s * 0.183, -0.632, 0.2), (s * 0.18, -0.636, 0.05), (s * 0.181, -0.645, -0.08)], thread)
    with K.at((s * 0.225, -0.36, 0.345), (H + 0.1, 0, 0)):
        K.loft([(0.3, 0.06, 0.09, 0, 0, 2.6), (0.22, 0.09, 0.15, 0, 0.01, 2.6), (-0.2, 0.09, 0.15, 0, 0.01, 2.6), (-0.3, 0.06, 0.09, 0, 0, 2.6)], hide, n=20, angle=70)
    K.loft([(0.14, 0.044, 0.006, s * 0.09, -0.655, 4), (0.0, 0.044, 0.006, s * 0.075, -0.652, 4), (-0.13, 0.044, 0.006, s * 0.05, -0.655, 4)], rubber, n=12, angle=40)
    K.box((0.05, 0.012, 0.034), (s * 0.052, -0.651, -0.12), steel, bevel=0.004)
    K.box((0.05, 0.34, 0.28), (s * 0.2, -0.94, 0.08), char, bevel=0.012)
K.loft([(0.05, 0.2, 0.07, 0, 0.05, 3), (0.0, 0.27, 0.15, 0, 0.05, 3), (-0.05, 0.22, 0.12, 0, 0.05, 3)], tan2, n=26, angle=70, pos=(0, 0, 0.4), rot=(0, 0, 0))
K.box((0.34, 0.1, 0.36), (0, -0.85, 0.08), char, bevel=0.02)

# ================================================================ both sides
for s in (-1, 1):
    with K.at((0, 0, 0), (0, 0, 0), (s, 1, 1)):
        # ---- windscreen pillar: structure, padded inner face, light strip, one tidy loom
        K.density = 1.0
        K.beam((0.768, -0.47, -0.735), (0.644, 0.52, -0.6), 0.075, 0.06, char, bevel=0.012, up=(0.45, 0, 1), seg=2)
        K.beam((0.74, -0.43, -0.7), (0.62, 0.47, -0.572), 0.036, 0.02, yellow, bevel=0.006, up=(-0.4, 0, 1))
        K.beam((0.755, -0.4, -0.672), (0.637, 0.45, -0.545), 0.009, 0.006, cyan, bevel=0.002, seg=1, up=(-0.2, 0, 1))
        loom = [(0.785, -0.45, -0.655), (0.77, -0.2, -0.62), (0.722, 0.15, -0.566), (0.672, 0.44, -0.515)]
        K.tube(loom, 0.0095, rubber, n=9)
        K.tube([(x + 0.012, y, z + 0.016) for x, y, z in loom], 0.0065, hose_r, n=8)
        for x, y, z in ((0.766, -0.16, -0.61), (0.722, 0.16, -0.56)):
            K.box((0.05, 0.02, 0.034), (x, y, z), steel, bevel=0.004, rot=(0, 0, 0.14))
        # ---- side frame
        K.density = 0.7
        K.beam((0.785, -0.45, -0.71), (0.81, -0.45, 0.56), 0.085, 0.07, char, bevel=0.014, up=(0, 1, 0))
        K.beam((0.792, -0.42, -0.19), (0.686, 0.52, -0.11), 0.05, 0.036, shell, bevel=0.009)
        K.beam((0.82, -0.42, 0.44), (0.7, 0.52, 0.42), 0.09, 0.09, char, bevel=0.014)
        K.beam((0.648, 0.52, -0.6), (0.7, 0.52, 0.64), 0.07, 0.07, char, bevel=0.014, up=(0, 1, 0))
        K.loft([(0.3, 0.05, 0.028, 0.752, -0.398, 3), (0.26, 0.082, 0.046, 0.75, -0.396, 3), (-0.1, 0.082, 0.046, 0.747, -0.396, 3), (-0.14, 0.05, 0.028, 0.747, -0.398, 3)], tan, n=18, angle=70)
        K.seam([(0.724, -0.375, 0.24), (0.722, -0.375, 0.08), (0.721, -0.375, -0.08)], thread)
        K.tube([(0.775, -0.3, -0.185), (0.735, -0.27, -0.21), (0.717, -0.1, -0.2), (0.7, 0.05, -0.185), (0.728, 0.09, -0.155)], 0.0115, yellow, n=12)
        # ---- lower wall
        K.density = 0.55
        K.box((0.05, 0.8, 1.3), (0.835, -0.86, -0.06), plain, bevel=0)
        for i in range(3):
            K.box((0.022, 0.3, 0.36), (0.8, -0.675, -0.45 + i * 0.4), shell, bevel=0.012)
            bolts([(0.788, -0.675 + y, -0.45 + i * 0.4 + z) for y in (-0.125, 0.125) for z in (-0.155, 0.155)], 0.006, rot=(0, 0, H))
        K.box((0.014, 0.022, 1.12), (0.79, -0.506, -0.1), cyan, bevel=0.004, seg=1)
        for y, r, m in ((-0.9, 0.019, steel), (-0.95, 0.014, hose_b), (-0.99, 0.014, hose_r)):
            K.rod((0.79, y, -0.68), (0.79, y, 0.55), r, m, n=12)
        for i in range(4):
            K.box((0.05, 0.16, 0.026), (0.795, -0.942, -0.52 + i * 0.32), char, bevel=0.006)

        # ---- side console
        K.density = 1.5
        K.loft([(-0.695, 0.2, 0.2, 0.6, -0.55, 7), (-0.68, 0.262, 0.262, 0.598, -0.565, 7), (0.02, 0.262, 0.262, 0.592, -0.565, 7), (0.05, 0.2, 0.21, 0.592, -0.555, 7)], char, n=36, angle=30)
        K.box((0.236, 0.012, 0.66), (0.594, DECK - 0.0065, -0.325), shell, bevel=0.0045)
        K.tube([(0.472, -0.432, 0.01), (0.47, -0.431, -0.3), (0.472, -0.432, -0.65)], 0.0062, yellow, n=8, res=2)
        K.density = 0.7
        for i in range(9):
            K.box((0.006, 0.13, 0.014), (0.4615, -0.57, -0.6 + i * 0.036), black, bevel=0.002, seg=1)
        K.box((0.008, 0.02, 0.24), (0.462, -0.57, -0.13), cyan if s > 0 else amber, bevel=0.003, seg=1)
        K.box((0.2, 0.4, 0.5), (0.63, -0.9, -0.36), plain, bevel=0.02)
        # armrest behind the console
        K.density = 0.9
        K.loft([(0.42, 0.13, 0.05, 0.61, -0.42, 3), (0.38, 0.17, 0.085, 0.608, -0.424, 3), (0.12, 0.17, 0.085, 0.6, -0.424, 3), (0.075, 0.13, 0.05, 0.6, -0.43, 3)], tan, n=24, angle=70)
        K.seam([(0.553, -0.383, 0.36), (0.546, -0.383, 0.24), (0.545, -0.383, 0.13)], thread)
        K.box((0.12, 0.42, 0.3), (0.61, -0.66, 0.25), char, bevel=0.016)

        # ---- instrument pod, with a hood against glare
        K.density = 1.5
        with K.at((0.6, -0.262, -0.6325), (0, -0.35, 0)):
            with K.at((0, 0, 0), (-0.25, 0, 0)):
                K.lathe([(0.0862, -0.02), (0.0862, 0.0), (0.0905, 0.012), (0.099, 0.017), (0.1065, 0.013), (0.11, 0.003), (0.11, -0.014), (0.104, -0.02)], (0, 0, 0), steel, n=48, axis='z', angle=28)
                K.lathe([(0.104, -0.016), (0.106, -0.03), (0.098, -0.075), (0.07, -0.095), (0, -0.098)], (0, 0, 0), char, n=36, axis='z', angle=30)
                K.lathe([(0.113, -0.035), (0.119, -0.03), (0.119, 0.038), (0.115, 0.042), (0.111, 0.038), (0.111, -0.03)], (0, 0, 0), char, n=30, axis='z', arc=math.pi * 0.86, angle=30, rot=(0, 0, math.pi * 0.43))
                for i in range(6):
                    a = i / 6 * 2 * math.pi + 0.52
                    with K.at((math.cos(a) * 0.0985, math.sin(a) * 0.0985, 0.0168), (H, 0, 0)):
                        K.bolt((0, 0, 0), 0.0036, inkd)
        K.tube([(0.628, -0.45, -0.7), (0.63, -0.36, -0.715), (0.622, -0.29, -0.705)], 0.024, char, n=14)
        with K.at((0.575, -0.112, -0.638), (0, -0.35, 0)):
            with K.at((0, 0, 0), (-0.2, 0, 0)):
                K.box((0.186, 0.056, 0.016), (0, 0, -0.004), char, bevel=0.006)
                for x in (-0.086, 0.086):
                    K.box((0.008, 0.036, 0.012), (x, 0, 0.002), yellow, bevel=0.002, seg=1)

        # ---- roof
        K.density = 0.8
        K.box((0.05, 0.012, 0.6), (0.36, 0.531, 0.0), warm, bevel=0.005, seg=1)
        K.box((0.08, 0.022, 0.64), (0.36, 0.543, 0.0), char, bevel=0.007)
        K.quilt(0.2, 0.84, 2, 7, 0.02, (0.525, 0.53, 0.05), tan, k=4, rot=(math.pi, 0, 0))
        K.density = 0.5
        for x, r, m in ((0.292, 0.0115, rubber), (0.268, 0.0085, hose_r)):
            K.tube([(x, 0.51, -0.52), (x + 0.012, 0.494, -0.24), (x, 0.508, 0.06), (x + 0.01, 0.5, 0.6)], r, m, n=9)
        for z in (-0.36, 0.02, 0.34):
            K.box((0.07, 0.03, 0.02), (0.282, 0.518, z), steel, bevel=0.005)
        K.box((0.12, 0.03, 0.12), (0.52, 0.488, -0.47), yellow, bevel=0.009)
        bolts([(0.52 + x, 0.4725, -0.47 + z) for x in (-0.045, 0.045) for z in (-0.045, 0.045)], 0.006, rot=(math.pi, 0, 0))

        # ---- rear: equipment racks
        K.density = 0.4
        K.box((0.36, 0.9, 0.18), (0.53, -0.18, 0.64), char, bevel=0.014)
        for i in range(5):
            y = 0.13 - i * 0.15
            K.box((0.31, 0.13, 0.03), (0.53, y, 0.54), pale if i % 2 == 0 else shell, bevel=0.007)
            for x in (0.392, 0.668):
                K.tube([(x, y - 0.035, 0.525), (x, y - 0.03, 0.505), (x, y + 0.03, 0.505), (x, y + 0.035, 0.525)], 0.0045, steel, n=7, res=3)
            if i in (0, 3):
                for k in range(6):
                    K.box((0.2, 0.006, 0.008), (0.53, y - 0.04 + k * 0.016, 0.524), black, bevel=0.001, seg=1)
            elif i == 2:
                K.cyl(0.042, 0.012, (0.47, y, 0.524), steel, axis='z', n=24, bevel=0.003)
                K.cyl(0.036, 0.006, (0.47, y, 0.517), inkd, axis='z', n=24, bevel=0.001)
                K.box((0.0025, 0.03, 0.002), (0.476, y + 0.009, 0.513), hot, bevel=0, rot=(0, 0, -0.5))
                K.box((0.1, 0.07, 0.006), (0.59, y, 0.523), inkd, bevel=0.002)
                K.box((0.08, 0.008, 0.003), (0.59, y + 0.014, 0.519), green, bevel=0)
                K.box((0.05, 0.008, 0.003), (0.575, y - 0.01, 0.519), amber, bevel=0)
            else:
                for k in range(3):
                    K.cyl(0.017, 0.02, (0.45 + k * 0.08, y, 0.52), brass, axis='z', n=16, bevel=0.003)
        for x, m, r in ((0.45, hose_r, 0.0115), (0.53, rubber, 0.013), (0.61, hose_b, 0.0115)):
            K.tube([(x, -0.17, 0.515), (x - 0.02, -0.21, 0.455), (x - 0.01, -0.31, 0.47), (x + 0.02, -0.45, 0.515)], r, m, n=9)

        # ---- outside: this robot's own shoulders, where the arms bolt on
        K.density = 0.28
        K.box((0.44, 0.27, 1.0), (1.13, -0.64, -0.3), armor, bevel=0.05, taper=(0.8, 0.86), shift=(-0.02, 0.02), seg=3)
        K.box((0.25, 0.02, 0.5), (1.1, -0.502, -0.3), char, bevel=0.006)
        for i in range(8):
            K.box((0.2, 0.014, 0.02), (1.1, -0.488, -0.5 + i * 0.056), black, bevel=0.003, seg=1, rot=(0.4, 0, 0))
        K.box((0.31, 0.06, 0.1), (1.11, -0.54, -0.79), char, bevel=0.014)
        for i in range(3):
            K.box((0.075, 0.03, 0.02), (1.02 + i * 0.09, -0.54, -0.843), flood, bevel=0.006)
        K.box((0.62, 0.7, 0.8), (1.5, -1.24, 0.72), char, bevel=0.08, seg=3)
        K.cyl(0.42, 0.34, (1.85, -1.25, 0.62), armor, axis='z', n=36, bevel=0.05)
        K.tube([(0.95, -0.76, -0.05), (1.2, -0.92, 0.05), (1.45, -0.98, 0.3)], 0.036, rubber, n=10)
        K.tube([(0.95, -0.76, 0.1), (1.22, -0.88, 0.2), (1.46, -0.93, 0.4)], 0.026, steel, n=10)

# ================================================================ what is different left and right
K.density = 1.6
# ---- left: power lever with its three positions
def quadrant(x, mat):
    K.box((0.062, 0.022, 0.212), (x, DECK + 0.004, LEVER_Z), char, bevel=0.007)
    K.box((0.016, 0.003, 0.172), (x, DECK + 0.0148, LEVER_Z), black, bevel=0.0008)
    for i in range(9):
        K.box((0.009 if i % 4 else 0.014, 0.0012, 0.002), (x + 0.0205, DECK + 0.0152, LEVER_Z - 0.08 + i * 0.02), mat, bevel=0)


def lever(bone, x, grip, cap):
    K.bone = bone
    K.rod((x, LEVER_Y, LEVER_Z), (x, LEVER_Y + 0.125, LEVER_Z), 0.0075, steel, n=14)
    K.rod((x, DECK + 0.02, LEVER_Z), (x, DECK + 0.05, LEVER_Z), 0.0115, char, n=14, r2=0.009)
    y = LEVER_Y + 0.142
    K.lathe([(0, -0.052), (0.0125, -0.052), (0.0165, -0.046), (0.0172, -0.03), (0.0158, -0.012), (0.0172, 0.004), (0.0158, 0.02), (0.0172, 0.036), (0.0165, 0.046), (0.0125, 0.052), (0, 0.052)], (x, y, LEVER_Z), grip, n=22, axis='x', angle=50)
    for e in (-1, 1):
        K.cyl(0.0182, 0.008, (x + e * 0.049, y, LEVER_Z), cap, axis='x', n=22, bevel=0.002)
    K.cyl(0.0125, 0.03, (x, y - 0.017, LEVER_Z), char, n=16, bevel=0.003)
    K.bone = 0


quadrant(POWER_X, thread)
lever(POWER, POWER_X, rubber, yellow)
for i, (t, m, z) in enumerate((('ATTACK', hot, -0.374), ('EVEN', amber, -0.3), ('SHIELD', cyan, -0.226))):
    label(t, 0.0125, (-0.54, DECK + 0.0006, z))
    K.cyl(0.013, 0.008, (-0.493, DECK + 0.002, z), steel, n=22, bevel=0.002)
    K.tag = TAG_POWER + i
    K.ball(0.0098, (-0.493, DECK + 0.004, z), m, n=18, m=10, scale=(1, 0.55, 1))
    K.tag = 0
label('POWER', 0.0155, (-0.54, DECK + 0.0006, -0.17), mat=letter_y)
# ---- right: vent lever and four switches
quadrant(LEVER_X, thread)
lever(VENT, LEVER_X, red, steel)
label('PULL TO VENT', 0.0092, (0.5, DECK + 0.0006, -0.178), mat=letter_y)
K.tag = TAG_VENT
K.box((0.058, 0.004, 0.006), (LEVER_X, DECK + 0.016, -0.4), green, bevel=0.001, seg=1)
K.tag = 0
K.box((0.052, 0.006, 0.206), (0.645, DECK + 0.001, -0.28), char, bevel=0.003)
for i, (t, z) in enumerate(zip(SWITCHES, SW_Z)):
    label(t, 0.0112, (0.584, DECK + 0.0006, z))
    K.box((0.036, 0.008, 0.04), (0.645, DECK + 0.005, z), black, bevel=0.002)
    K.bone, K.tag = SW0 + i, 0
    K.prism([(-0.0165, -0.004), (0.0165, -0.004), (0.017, 0.007), (0.0, 0.0045), (-0.017, 0.007)], 0.0285, shell, bevel=0.0018, rot=(0, H, 0), pos=(0.645, DECK + 0.008, z), seg=2)
    K.tag = TAG_SW + i
    with K.at((0.645, DECK + 0.008, z), (-0.17, 0, 0)):
        K.box((0.018, 0.0016, 0.004), (0, 0.0066, -0.0105), cyan, bevel=0.0004, seg=1)
    K.bone = K.tag = 0
# ---- hologram table on the right, gauges on the left
HX, HZ = 0.592, -0.468
K.cyl(0.06, 0.014, (HX, DECK + 0.003, HZ), steel, n=40, bevel=0.004)
K.cyl(0.051, 0.006, (HX, DECK + 0.009, HZ), black, n=36, bevel=0.001)
K.ring(0.045, 0.0022, (HX, DECK + 0.012, HZ), cyan, n=36, m=6)
K.ring(0.026, 0.0012, (HX, DECK + 0.012, HZ), cyan, n=28, m=5)
for i, (x, z, r) in enumerate(((-0.545, -0.555, 0.036), (-0.632, -0.55, 0.036))):
    with K.at((x, DECK + 0.004, z), (0.18, 0, 0)):
        K.cyl(r, 0.018, (0, 0, 0), steel, n=32, bevel=0.004)
        K.cyl(r * 0.85, 0.004, (0, 0.0085, 0), ink, n=30, bevel=0.0005)
        for k in range(11):
            a = -2.1 + k * 0.42
            with K.at((math.sin(a) * r * 0.68, 0.0108, -math.cos(a) * r * 0.68), (0, -a, 0)):
                K.box((0.0012 if k % 5 else 0.0022, 0.0005, r * 0.16), (0, 0, 0), inkd, bevel=0)
        with K.at((0, 0.0115, 0), (0, 0.7 - i * 1.5, 0)):
            K.box((0.0018, 0.0008, r * 0.62), (0, 0, -r * 0.22), red, bevel=0)
            K.cyl(0.0042, 0.002, (0, 0, 0), inkd, n=12, bevel=0.0004)
# sockets for the two console buttons
for s, pz in ((-1, -0.438), (1, -0.572)):
    with K.at((s * 0.6, -0.394, pz), (0, -s * 0.25, 0)):
        with K.at((0, 0, 0), (-1.05, 0, 0)):
            K.box((0.142, 0.064, 0.02), (0, 0, -0.013), char, bevel=0.007)
            for x in (-0.066, 0.066):
                K.box((0.005, 0.05, 0.006), (x, 0, -0.001), yellow, bevel=0.0015, seg=1)
    K.box((0.1, 0.03, 0.03), (s * 0.6, DECK + 0.006, pz - 0.014), char, bevel=0.006)

# ================================================================ roof
K.density = 0.8
K.box((1.42, 0.09, 0.11), (0, 0.523, -0.6), char, bevel=0.02, seg=3)
K.box((1.06, 0.018, 0.024), (0, 0.473, -0.585), yellow, bevel=0.005)
K.box((0.9, 0.008, 0.012), (0, 0.4665, -0.566), warm, bevel=0.0025, seg=1)
K.density = 0.6
K.box((1.44, 0.04, 1.28), (0, 0.59, 0.03), plain, bevel=0)
for z in (-0.16, 0.18, 0.48):
    K.box((1.36, 0.045, 0.06), (0, 0.558, z), char, bevel=0.012)
# overhead unit: grille, two dome lamps, placard
with K.at((0, 0.482, -0.36), (0.42, 0, 0)):
    K.loft([(-0.13, 0.4, 0.05, 0, 0.02, 6), (-0.115, 0.46, 0.08, 0, 0.018, 6), (0.115, 0.46, 0.08, 0, 0.018, 6), (0.13, 0.4, 0.05, 0, 0.02, 6)], char, n=32, angle=30)
    K.box((0.4, 0.006, 0.2), (0, -0.0225, 0), shell, bevel=0.003)
    for i in range(7):
        K.box((0.15, 0.006, 0.006), (0, -0.026, -0.06 + i * 0.02), black, bevel=0.0015, seg=1, rot=(0.5, 0, 0))
    for s in (-1, 1):
        K.cyl(0.043, 0.012, (s * 0.14, -0.027, 0), steel, n=30, bevel=0.004)
        K.ball(0.034, (s * 0.14, -0.03, 0), warm, n=24, m=12, scale=(1, 0.45, 1))
        bolts([(s * 0.188, -0.0255, z) for z in (-0.085, 0.085)], 0.0045, rot=(math.pi, 0, 0))
# hatch with a hand wheel
K.lathe([(0.16, 0.0), (0.205, 0.0), (0.215, 0.012), (0.205, 0.03), (0.16, 0.03)], (0, 0.527, 0.2), yellow, n=40, angle=30)
K.cyl(0.162, 0.02, (0, 0.548, 0.2), shell, n=36)
K.ring(0.082, 0.0085, (0, 0.502, 0.2), red, n=32, m=10)
for i in range(3):
    a = i / 3 * 2 * math.pi
    K.rod((0, 0.508, 0.2), (math.cos(a) * 0.08, 0.502, 0.2 + math.sin(a) * 0.08), 0.0055, steel, n=10)
K.cyl(0.018, 0.04, (0, 0.515, 0.2), steel, n=18)
# horn: a pull handle on a cable
K.density = 1.2
K.cyl(0.02, 0.05, (HORN_AT[0], 0.49, HORN_AT[2]), brass, n=20, bevel=0.005)
K.bone = HORN
hx, hy, hz = HORN_AT
K.rod((hx, hy + 0.05, hz), (hx, 0.55, hz), 0.003, steel, n=8)
for e in (-1, 1):
    K.tube([(hx, hy + 0.054, hz), (hx + e * 0.012, hy + 0.05, hz), (hx + e * 0.05, hy + 0.012, hz), (hx + e * 0.05, hy, hz)], 0.0042, steel, n=8, res=5)
K.lathe([(0, -0.052), (0.012, -0.052), (0.0165, -0.044), (0.0185, 0), (0.0165, 0.044), (0.012, 0.052), (0, 0.052)], (hx, hy, hz), yellow, n=22, axis='x', angle=60)
K.bone = 0
label('HORN', 0.016, (hx, 0.4735, hz + 0.032), (H, 0, 0), letter_y)
K.box((0.1, 0.006, 0.09), (hx, 0.478, hz + 0.012), char, bevel=0.0025)

# wiper: one long blade from the bottom of the windscreen, outside the glass
K.density = 0.5
with K.at(WIPER_AT, (GLASS_TILT, 0, 0)):
    K.cyl(0.02, 0.03, (0, 0, 0.004), steel, axis='z', n=20, bevel=0.004)
    K.bone = WIPER
    K.box((0.016, 0.42, 0.007), (0, 0.2, -0.006), char, bevel=0.0025, taper=(0.6, 1))
    K.box((0.006, 0.62, 0.012), (0.011, 0.43, 0.002), rubber, bevel=0.002)
    K.box((0.009, 0.62, 0.005), (0.011, 0.43, -0.006), steel, bevel=0.0015)
    K.bone = 0

# ================================================================ rear wall and what the pilot sees of the robot outside
K.density = 0.35
K.box((1.7, 1.95, 0.05), (0, -0.34, 0.75), shell, bevel=0)
for x in (-0.24, 0.24):
    K.box((0.05, 1.7, 0.05), (x, -0.34, 0.71), char, bevel=0.012)
K.lathe([(0.105, 0.0), (0.15, 0.0), (0.158, -0.012), (0.15, -0.03), (0.112, -0.03), (0.105, -0.02)], (0, 0.3, 0.725), steel, n=36, axis='z', angle=30)
K.cyl(0.105, 0.02, (0, 0.3, 0.722), amber, axis='z', n=32, bevel=0.002)
for i in range(6):
    with K.at((0, 0.3, 0.708), (0, 0, i * math.pi / 3)):
        K.box((0.012, 0.075, 0.006), (0, 0.055, 0), char, bevel=0.002, seg=1)
K.cyl(0.03, 0.02, (0, 0.3, 0.706), steel, axis='z', n=20, bevel=0.004)
K.density = 0.28
K.box((1.54, 0.3, 0.72), (0, -1.0, -1.22), armor, bevel=0.06, taper=(0.92, 0.8), shift=(0, 0.05), seg=3)
K.box((0.7, 0.03, 0.3), (0, -0.852, -1.2), char, bevel=0.01)
for i in range(9):
    K.box((0.6, 0.02, 0.018), (0, -0.838, -1.32 + i * 0.03), black, bevel=0.003, seg=1, rot=(0.4, 0, 0))
label('RW-01', 0.11, (0, -0.8485, -1.415), (-H, 0, 0), inkd)
for s in (-1, 1):
    K.box((0.24, 0.05, 0.36), (s * 0.56, -0.846, -1.18), char, bevel=0.014)
    for i in range(2):
        K.cyl(0.055, 0.04, (s * (0.5 + i * 0.13), -0.95, -1.575), flood, axis='z', n=22, bevel=0.008)


# lamps the CABIN switch turns off
for o in K.objects:
    if o.data.materials[0].name == 'warm':
        o['tag'] = TAG_LAMP


# ================================================================ lights, bake, export
def lamp(pos, color, watts, size, down=True, rot=None):
    L = bpy.data.lights.new('lamp', 'AREA')
    L.energy, L.color, L.shape = watts, color, 'RECTANGLE'
    L.size, L.size_y = size
    o = bpy.data.objects.new('lamp', L)
    bpy.context.scene.collection.objects.link(o)
    o.location = (pos[0], -pos[2], pos[1])
    o.rotation_euler = rot or (0, 0, 0)
    return o


def cabin_lights():
    L = []
    for s in (-1, 1):
        L.append(lamp((s * 0.36, 0.52, 0.0), (1, 0.84, 0.62), 1.5, (0.05, 0.6)))
        o = lamp((s * 0.14, 0.44, -0.355), (1, 0.8, 0.55), 1.3, (0.07, 0.07))
        o.rotation_euler = (-0.12, 0, 0)
        L.append(o)
        L.append(lamp((s * 0.774, -0.506, -0.1), (0.18, 0.62, 1), 0.42, (0.02, 1.1), rot=(0, s * H * 0.75, 0)))
        L.append(lamp((s * 0.34, -0.75, -0.6), (1, 0.55, 0.18), 0.7, (0.14, 0.05), rot=(0.4, 0, 0)))
    L.append(lamp((0, 0.455, -0.555), (1, 0.84, 0.62), 0.8, (0.9, 0.02), rot=(0.5, 0, 0)))
    return L


if __name__ == '__main__':
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out, draft = os.environ.get('PREVIEW'), os.environ.get('DRAFT')
    print('TRIANGLES', K.triangles(), 'parts', len(K.objects))
    lamps = cabin_lights()
    if out and draft:
        shots = [((0, 0, 0.05), (0, -0.32, -0.7), 92, 'a'), ((0.02, 0.05, 0.05), (0.62, -0.5, -0.36), 70, 'b'), ((-0.02, 0.05, 0.05), (-0.62, -0.5, -0.36), 70, 'c'), ((0, 0.0, -0.05), (0, 0.6, -0.25), 80, 'd')]
        for cam, tgt, fov, n in shots:
            preview(f'{out}/pit-{n}.jpg', cam, tgt, fov, (900, 680), 40, world=0.35, sun=0.6)
    if not draft:
        import numpy as np
        size = int(os.environ.get('SIZE', 2048))
        spp = int(os.environ.get('SPP', 512))
        K.unwrap()
        light = bake(K, size, spp, 'lamps', 0.0, 2.2)
        for l in lamps:
            l.hide_render = True
        sky = bake(K, size, spp, 'sky', 1.0, 0.0)
        for l in lamps:
            l.hide_render = False
        os.makedirs(os.path.join(here, 'out'), exist_ok=True)
        np.concatenate([light, sky.mean(axis=2, keepdims=True)], axis=2)[::-1].astype('<f4').tofile(os.path.join(here, 'out', 'cockpit-light.f32'))
        print('LIGHT mean', float(light.mean()), 'max', float(light.max()), 'sky', float(sky.mean()), float(sky.max()))
        K.export(os.path.join(here, 'out', 'cockpit.bin'), {'controls': ctl, 'light': size})
        for m in bpy.data.materials:  # put the look back that the bake flattened
            if m.name in Mat.all:
                b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
                b.inputs['Metallic'].default_value, b.inputs['Specular IOR Level'].default_value, b.inputs['Emission Strength'].default_value = Mat.all[m.name].metal, 0.5, Mat.all[m.name].glow * 2.8
                m.node_tree.nodes.remove(m.node_tree.nodes['BAKE'])
        for i in list(bpy.data.images):
            bpy.data.images.remove(i)
        save(os.path.join(here, 'cockpit.blend'))
