"""
"The Intelleo board": a photoreal macro shot of a circuit board that depicts the homepage band.

  4 practice chips (AI, ML, DATA ENG, SW·AI)  →  feed bus  →  the delivery path:
  IDEA (USB-C) → 01 DEFINE (crystal) → 02 BUILD (processor) → 03 DELIVER (power stage) → PRODUCTION (gold edge fingers)
  A copper light pulse travels the path; the LIVE LED flashes as it reaches production.

Everything is built procedurally (no .blend is committed). Units: metres; geometry is authored in mm.

Usage:
  blender -b -P scripts/render/intelleo-board.py -- \
      --fonts <dir with JetBrainsMono-{Medium,Bold,ExtraBold}.ttf> --out <dir> \
      [--stills hero,grazing,top] [--samples 512] [--res 1600x900] [--frame 43]
Writes <out>/<camera>.png and <out>/hotspots-<camera>.json (label anchor positions, 0–1 from top-left).
"""
import argparse
import json
import math
import os
import random
import sys

import bmesh
import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector

MM = 0.001
rng = random.Random(2026)

# ----------------------------------------------------------------------------- args
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument('--fonts', required=True)
ap.add_argument('--out', required=True)
ap.add_argument('--stills', default='hero,grazing,top')
ap.add_argument('--samples', type=int, default=512)
ap.add_argument('--res', default='1600x900')
ap.add_argument('--frame', type=int, default=43, help='pulse position for stills (1–120)')
args = ap.parse_args(argv)
os.makedirs(args.out, exist_ok=True)

# ----------------------------------------------------------------------------- scene reset
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
col = scene.collection

FONT = {w: bpy.data.fonts.load(os.path.join(args.fonts, f'JetBrainsMono-{w}.ttf')) for w in ('Medium', 'Bold', 'ExtraBold')}


# ----------------------------------------------------------------------------- geometry helpers
class MB:
    """Accumulates many small parts into one mesh (fast to build, fast to render)."""

    def __init__(self):
        self.v, self.f = [], []

    def add(self, data, mat=None):
        verts, faces = data
        m = mat or Matrix.Identity(4)
        o = len(self.v)
        self.v += [(m @ Vector(p)).to_tuple() for p in verts]
        self.f += [[i + o for i in face] for face in faces]
        return self

    def build(self, name, material, smooth=False, bevel=0.0, seg=3):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        me.validate()
        me.update()
        ob = bpy.data.objects.new(name, me)
        col.objects.link(ob)
        if material:
            me.materials.append(material)
        if smooth:
            me.shade_smooth()
        if bevel:
            bev = ob.modifiers.new('Bevel', 'BEVEL')
            bev.width = bevel
            bev.segments = seg
            bev.limit_method = 'ANGLE'
            bev.harden_normals = True
            me.shade_smooth()
        return ob


def mm(*xs):
    return tuple(x * MM for x in xs)


def T(x=0, y=0, z=0):
    return Matrix.Translation(Vector(mm(x, y, z)))


def Rz(deg):
    return Matrix.Rotation(math.radians(deg), 4, 'Z')


def S(x, y, z):
    return Matrix.Diagonal(Vector((x, y, z, 1)))


def box(sx, sy, sz):
    """Box from z=0 up, centred in x/y (mm)."""
    x, y, z = sx / 2 * MM, sy / 2 * MM, sz * MM
    v = [(-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return v, f


def prism(pts, h, z0=0.0):
    """Extrude a CCW 2-D polygon (mm) from z0 to z0+h. Caps are triangle fans from the centroid (convex-safe)."""
    n = len(pts)
    cx = sum(p[0] for p in pts) / n
    cy = sum(p[1] for p in pts) / n
    v = [(p[0] * MM, p[1] * MM, z0 * MM) for p in pts] + [(p[0] * MM, p[1] * MM, (z0 + h) * MM) for p in pts]
    v += [(cx * MM, cy * MM, z0 * MM), (cx * MM, cy * MM, (z0 + h) * MM)]
    cb, ct = 2 * n, 2 * n + 1
    f = []
    for i in range(n):
        j = (i + 1) % n
        f.append((i, j, n + j, n + i))
        f.append((cb, j, i))
        f.append((ct, n + i, n + j))
    return v, f


def ngon_prism(pts, h, z0=0.0):
    """Like prism() but with single n-gon caps (for concave outlines)."""
    n = len(pts)
    v = [(p[0] * MM, p[1] * MM, z0 * MM) for p in pts] + [(p[0] * MM, p[1] * MM, (z0 + h) * MM) for p in pts]
    f = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    for i in range(n):
        j = (i + 1) % n
        f.append((i, j, n + j, n + i))
    return v, f


def arc(cx, cy, r, a0, a1, seg):
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * k / seg)), cy + r * math.sin(math.radians(a0 + (a1 - a0) * k / seg))) for k in range(seg + 1)]


def rrect(w, h, r, seg=8):
    x, y = w / 2 - r, h / 2 - r
    return arc(x, -y, r, -90, 0, seg) + arc(x, y, r, 0, 90, seg) + arc(-x, y, r, 90, 180, seg) + arc(-x, -y, r, 180, 270, seg)


def circle(r, seg=24):
    return [(r * math.cos(2 * math.pi * k / seg), r * math.sin(2 * math.pi * k / seg)) for k in range(seg)]


def ring(r0, r1, h, z0=0.0, seg=24):
    """Annulus (e.g. a via's plated ring) from z0 to z0+h."""
    v, f = [], []
    for z in (z0, z0 + h):
        for r in (r0, r1):
            v += [(r * math.cos(2 * math.pi * k / seg) * MM, r * math.sin(2 * math.pi * k / seg) * MM, z * MM) for k in range(seg)]
    bi, bo, ti, to = 0, seg, 2 * seg, 3 * seg
    for k in range(seg):
        j = (k + 1) % seg
        f += [(ti + k, to + k, to + j, ti + j), (bi + k, bi + j, bo + j, bo + k), (bo + k, bo + j, to + j, to + k), (bi + k, ti + k, ti + j, bi + j)]
    return v, f


def sphere(seg=14, rings=8):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    v = [tuple(x.co) for x in bm.verts]
    f = [tuple(x.index for x in face.verts) for face in bm.faces]
    bm.free()
    return v, f


def ribbon(points, width, h=0.035, z0=0.0):
    """A flat trace along a polyline (mm), mitred at the corners."""
    P = [Vector((p[0], p[1])) for p in points]
    L, R = [], []
    for i, p in enumerate(P):
        d0 = (p - P[i - 1]).normalized() if i > 0 else None
        d1 = (P[i + 1] - p).normalized() if i < len(P) - 1 else None
        ns = [Vector((-d.y, d.x)) for d in (d0, d1) if d is not None]
        m = (ns[0] + ns[-1]).normalized()
        s = (width / 2) / max(0.3, m.dot(ns[0]))
        L.append(p + m * s)
        R.append(p - m * s)
    v, f = [], []
    for z in (z0, z0 + h):
        v += [(q.x * MM, q.y * MM, z * MM) for q in L] + [(q.x * MM, q.y * MM, z * MM) for q in R]
    n = len(P)
    bl, br, tl, tr = 0, n, 2 * n, 3 * n
    for i in range(n - 1):
        f += [(tl + i, tr + i, tr + i + 1, tl + i + 1), (bl + i, bl + i + 1, br + i + 1, br + i),
              (bl + i, tl + i, tl + i + 1, bl + i + 1), (br + i, br + i + 1, tr + i + 1, tr + i)]
    f += [(bl, br, tr, tl), (bl + n - 1, tl + n - 1, tr + n - 1, br + n - 1)]
    return v, f


def gull_lead(t=0.12, w=0.28):
    """A QFP gull-wing lead; x runs outwards from the package edge (mm)."""
    c = [Vector((-0.25, 0.85)), Vector((0.22, 0.85)), Vector((0.5, 0.12)), Vector((1.15, 0.06))]
    top, bot = [], []
    for i, p in enumerate(c):
        d = ((c[i + 1] if i < len(c) - 1 else p) - (c[i - 1] if i > 0 else p)).normalized()
        n = Vector((-d.y, d.x))
        top.append(p + n * t / 2)
        bot.append(p - n * t / 2)
    v = []
    for y in (-w / 2, w / 2):
        v += [(q.x * MM, y * MM, q.y * MM) for q in top] + [(q.x * MM, y * MM, q.y * MM) for q in bot]
    k = len(c)
    f = []
    for side in (0, 2 * k):
        for i in range(k - 1):
            a, b, cc, d = side + i, side + i + 1, side + k + i + 1, side + k + i
            f.append((a, b, cc, d) if side == 0 else (d, cc, b, a))
    for i in range(k - 1):
        f.append((i, 2 * k + i, 2 * k + i + 1, i + 1))
        f.append((k + i, k + i + 1, 3 * k + i + 1, 3 * k + i))
    f += [(0, k, 3 * k, 2 * k), (k - 1, 2 * k + k - 1, 3 * k + k - 1, 2 * k - 1)]
    return v, f


# ----------------------------------------------------------------------------- materials
def mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes['Principled BSDF']


def setp(p, **kw):
    for k, val in kw.items():
        key = k.replace('_', ' ')
        p.inputs[key].default_value = val


def lin(hexstr):
    """sRGB hex → linear RGBA."""
    out = []
    for i in (0, 2, 4):
        c = int(hexstr[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def noise(nodes, scale, detail=6.0, rough=0.55, coords=None, links=None):
    n = nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = detail
    n.inputs['Roughness'].default_value = rough
    if coords is not None:
        links.new(coords, n.inputs['Vector'])
    return n


def bump(nodes, links, height_socket, strength, distance, normal_in=None):
    b = nodes.new('ShaderNodeBump')
    b.inputs['Strength'].default_value = strength
    b.inputs['Distance'].default_value = distance
    links.new(height_socket, b.inputs['Height'])
    if normal_in is not None:
        links.new(normal_in, b.inputs['Normal'])
    return b


def rough_var(nodes, links, p, lo, hi, scale, coords=None):
    n = noise(nodes, scale, 4.0, 0.6, coords, links)
    r = nodes.new('ShaderNodeMapRange')
    r.inputs['To Min'].default_value = lo
    r.inputs['To Max'].default_value = hi
    links.new(n.outputs['Fac'], r.inputs['Value'])
    links.new(r.outputs['Result'], p.inputs['Roughness'])
    return n


def object_coords(nodes):
    return nodes.new('ShaderNodeTexCoord').outputs['Object']


# Solder mask: semi-gloss deep navy, glass-weave texture and orange-peel unevenness.
M_MASK, n, l, p = mat('solder_mask')
setp(p, Base_Color=lin('0b1120'), Specular_IOR_Level=0.5, Coat_Weight=0.06, Coat_Roughness=0.3)
oc = object_coords(n)
rough_var(n, l, p, 0.34, 0.48, 180, oc)
w1 = n.new('ShaderNodeTexWave'); w1.wave_type = 'BANDS'; w1.bands_direction = 'X'; w1.inputs['Scale'].default_value = 900; w1.inputs['Distortion'].default_value = 1.2
w2 = n.new('ShaderNodeTexWave'); w2.wave_type = 'BANDS'; w2.bands_direction = 'Y'; w2.inputs['Scale'].default_value = 900; w2.inputs['Distortion'].default_value = 1.2
l.new(oc, w1.inputs['Vector']); l.new(oc, w2.inputs['Vector'])
mix = n.new('ShaderNodeMath'); mix.operation = 'MULTIPLY'
l.new(w1.outputs['Fac'], mix.inputs[0]); l.new(w2.outputs['Fac'], mix.inputs[1])
peel = noise(n, 1400, 3, 0.5, oc, l)
add = n.new('ShaderNodeMath'); add.operation = 'ADD'
l.new(mix.outputs[0], add.inputs[0]); l.new(peel.outputs['Fac'], add.inputs[1])
b = bump(n, l, add.outputs[0], 0.06, 0.00002)
l.new(b.outputs['Normal'], p.inputs['Normal']); l.new(b.outputs['Normal'], p.inputs['Coat Normal'])

# Copper under mask: the same mask, a touch lighter and warmer where it covers a trace.
M_MASK_TRACE = M_MASK.copy(); M_MASK_TRACE.name = 'mask_over_copper'
M_MASK_TRACE.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = lin('121a2c')

# FR-4 board edge: woven glass-epoxy, layered.
M_FR4, n, l, p = mat('fr4_edge')
setp(p, Base_Color=lin('8c8160'), Roughness=0.7, Subsurface_Weight=0.15)
wv = n.new('ShaderNodeTexWave'); wv.bands_direction = 'Z'; wv.inputs['Scale'].default_value = 1800; wv.inputs['Distortion'].default_value = 3
l.new(object_coords(n), wv.inputs['Vector'])
b = bump(n, l, wv.outputs['Fac'], 0.3, 0.00003); l.new(b.outputs['Normal'], p.inputs['Normal'])

# ENIG gold, bare copper, tin solder, nickel, stainless.
M_GOLD, n, l, p = mat('enig_gold'); setp(p, Base_Color=lin('f5c46e'), Metallic=1.0); rough_var(n, l, p, 0.16, 0.3, 4000)
M_SOLDER, n, l, p = mat('solder'); setp(p, Base_Color=lin('cfd0d4'), Metallic=1.0); rough_var(n, l, p, 0.1, 0.24, 9000)
b = bump(n, l, noise(n, 6000, 5).outputs['Fac'], 0.25, 0.00002); l.new(b.outputs['Normal'], p.inputs['Normal'])
M_STEEL, n, l, p = mat('stainless'); setp(p, Base_Color=lin('c9cacc'), Metallic=1.0, Anisotropic=0.5); rough_var(n, l, p, 0.14, 0.26, 600)

# Nickel lid: circular lapping marks and a couple of fingerprint smudges.
M_LID, n, l, p = mat('nickel_lid')
setp(p, Base_Color=lin('c2c1bc'), Metallic=1.0, Anisotropic=0.65)
oc = object_coords(n)
vor = n.new('ShaderNodeTexVoronoi'); vor.inputs['Scale'].default_value = 90; l.new(oc, vor.inputs['Vector'])
smudge = noise(n, 600, 8, 0.7, oc, l)
mul = n.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'
l.new(vor.outputs['Distance'], mul.inputs[0]); l.new(smudge.outputs['Fac'], mul.inputs[1])
rr = n.new('ShaderNodeMapRange'); rr.inputs['From Min'].default_value = 0.05; rr.inputs['From Max'].default_value = 0.35
rr.inputs['To Min'].default_value = 0.21; rr.inputs['To Max'].default_value = 0.17
l.new(mul.outputs[0], rr.inputs['Value']); l.new(rr.outputs['Result'], p.inputs['Roughness'])

# Mould compound: near-black, fine sand-blasted grain.
M_EPOXY, n, l, p = mat('epoxy')
setp(p, Base_Color=lin('0d0d0f'), Specular_IOR_Level=0.45)
oc = object_coords(n)
rough_var(n, l, p, 0.36, 0.5, 900, oc)
b = bump(n, l, noise(n, 30000, 2, 0.5, oc, l).outputs['Fac'], 0.18, 0.00001); l.new(b.outputs['Normal'], p.inputs['Normal'])

M_LASER, n, l, p = mat('laser_mark'); setp(p, Base_Color=lin('5e6066'), Roughness=0.85, Specular_IOR_Level=0.3)
M_SILK, n, l, p = mat('silkscreen'); setp(p, Base_Color=lin('e6e0cf'), Roughness=0.72)
b = bump(n, l, noise(n, 9000, 3).outputs['Fac'], 0.25, 0.00001); l.new(b.outputs['Normal'], p.inputs['Normal'])
M_FERRITE, n, l, p = mat('ferrite'); setp(p, Base_Color=lin('1b1c1e'), Roughness=0.62)
b = bump(n, l, noise(n, 20000, 2).outputs['Fac'], 0.3, 0.00001); l.new(b.outputs['Normal'], p.inputs['Normal'])
M_CERAMIC, n, l, p = mat('ceramic'); setp(p, Base_Color=lin('8a6b4f'), Roughness=0.5)
M_RES, n, l, p = mat('resistor'); setp(p, Base_Color=lin('121212'), Roughness=0.4)
M_SUBSTRATE, n, l, p = mat('bga_substrate'); setp(p, Base_Color=lin('1c2b22'), Roughness=0.35, Coat_Weight=0.4)
M_BLACK, n, l, p = mat('black_plastic'); setp(p, Base_Color=lin('08080a'), Roughness=0.55)
M_HOLE, n, l, p = mat('hole'); setp(p, Base_Color=(0, 0, 0, 1), Roughness=1.0)

# Dust: soft, pale fibres of the studio.
M_DUST, n, l, p = mat('dust'); setp(p, Base_Color=lin('6f6b64'), Roughness=0.95, Sheen_Weight=0.4)

# Studio surface: matte charcoal with faint wipe marks.
M_DESK, n, l, p = mat('desk'); setp(p, Base_Color=lin('07080b'), Specular_IOR_Level=0.25)
rough_var(n, l, p, 0.7, 0.9, 25)

# The hero copper trace: bare copper with tarnish, glowing where the pulse is.
PULSE = bpy.data.objects.new('Pulse', None)
col.objects.link(PULSE)


def pulse_glow(nodes, links, sigma_mm, strength, offset_mm=0.0):
    """exp(-((x_rel - offset)/sigma)^2) * strength, where x_rel is this point's x relative to the pulse."""
    tc = nodes.new('ShaderNodeTexCoord'); tc.object = PULSE
    sep = nodes.new('ShaderNodeSeparateXYZ'); links.new(tc.outputs['Object'], sep.inputs['Vector'])
    sub = nodes.new('ShaderNodeMath'); sub.operation = 'SUBTRACT'; sub.inputs[1].default_value = offset_mm * MM
    links.new(sep.outputs['X'], sub.inputs[0])
    div = nodes.new('ShaderNodeMath'); div.operation = 'DIVIDE'; div.inputs[1].default_value = sigma_mm * MM
    links.new(sub.outputs[0], div.inputs[0])
    sq = nodes.new('ShaderNodeMath'); sq.operation = 'POWER'; sq.inputs[1].default_value = 2.0
    links.new(div.outputs[0], sq.inputs[0])
    neg = nodes.new('ShaderNodeMath'); neg.operation = 'MULTIPLY'; neg.inputs[1].default_value = -1.0
    links.new(sq.outputs[0], neg.inputs[0])
    ex = nodes.new('ShaderNodeMath'); ex.operation = 'EXPONENT'
    links.new(neg.outputs[0], ex.inputs[0])
    st = nodes.new('ShaderNodeMath'); st.operation = 'MULTIPLY'; st.inputs[1].default_value = strength
    links.new(ex.outputs[0], st.inputs[0])
    return st.outputs[0]


M_COPPER, n, l, p = mat('copper_hero')
setp(p, Base_Color=lin('d98d64'), Metallic=1.0, Emission_Color=lin('ff8a3d'))
rough_var(n, l, p, 0.2, 0.34, 2500)
core = pulse_glow(n, l, 2.0, 30.0)
halo = pulse_glow(n, l, 9.0, 6.0, offset_mm=4.0)  # a softer tail behind the head
s = n.new('ShaderNodeMath'); s.operation = 'ADD'
l.new(core, s.inputs[0]); l.new(halo, s.inputs[1])
l.new(s.outputs[0], p.inputs['Emission Strength'])

# LIVE LED (amber): idles dim, flashes as the pulse reaches the gold fingers.
M_LED, n, l, p = mat('led')
setp(p, Base_Color=lin('ffb347'), Roughness=0.15, Transmission_Weight=0.6, Emission_Color=lin('ffa03a'))
flash = pulse_glow(n, l, 7.0, 55.0, offset_mm=-18.0)
idle = n.new('ShaderNodeMath'); idle.operation = 'ADD'; idle.inputs[1].default_value = 0.6
l.new(flash, idle.inputs[0]); l.new(idle.outputs[0], p.inputs['Emission Strength'])


# ----------------------------------------------------------------------------- text
def text(body, size, x, y, z, material, weight='Bold', rot=0.0, align='CENTER', name=None, extrude=0.004):
    cu = bpy.data.curves.new(name or f'txt_{body[:12]}', 'FONT')
    cu.body = body
    cu.font = FONT[weight]
    cu.size = size * MM
    cu.extrude = extrude * MM
    cu.align_x = align
    cu.align_y = 'CENTER'
    cu.materials.append(material)
    ob = bpy.data.objects.new(cu.name, cu)
    ob.location = Vector(mm(x, y, z + extrude))
    ob.rotation_euler = (0, 0, math.radians(rot))
    col.objects.link(ob)
    return ob


def silk(body, size, x, y, **kw):
    return text(body, size, x, y, 0.0, M_SILK, **kw)


# ----------------------------------------------------------------------------- the board
BOARD_T = 1.6
PIPE_Y = 14.0


def board_outline():
    r = 3.0
    pts = []
    pts += arc(-85 + r, -40 + r, r, 180, 270, 6)
    pts += arc(85 - r, -40 + r, r, 270, 360, 6)
    # right edge with the PRODUCTION tab (gold edge fingers), chamfered
    pts += [(85, 0.0), (94.2, 0.0), (95, 0.8), (95, 27.2), (94.2, 28.0), (85, 28.0)]
    pts += arc(85 - r, 40 - r, r, 0, 90, 6)
    pts += arc(-85 + r, 40 - r, r, 90, 180, 6)
    return pts


board = MB().add(ngon_prism(board_outline(), BOARD_T, -BOARD_T)).build('board', M_MASK)
board.data.materials.append(M_FR4)
for poly in board.data.polygons:
    poly.material_index = 0 if abs(poly.normal.z) > 0.5 else 1
bev = board.modifiers.new('Bevel', 'BEVEL'); bev.width = 0.12 * MM; bev.segments = 2; bev.limit_method = 'ANGLE'

# Mounting holes: plated, drilled through.
for hx, hy in ((-79, -34), (79, -34), (-79, 34), (79, 34)):
    cut = MB().add(prism(circle(1.6, 32), 4, -3)).build(f'drill_{hx}_{hy}', M_GOLD)
    cut.location = Vector(mm(hx, hy, 0))
    cut.hide_render = True
    cut.hide_viewport = True
    bo = board.modifiers.new(f'hole_{hx}_{hy}', 'BOOLEAN')
    bo.object = cut
    bo.solver = 'EXACT'
    bo.material_mode = 'TRANSFER'
    MB().add(ring(1.6, 3.0, 0.03, 0.0, 40)).build(f'ring_{hx}_{hy}', M_GOLD).location = Vector(mm(hx, hy, 0))

# The studio surface it rests on.
desk = MB().add(box(1400, 1400, 1)).build('desk', M_DESK)
desk.location = Vector(mm(0, 0, -BOARD_T - 1))

# ----------------------------------------------------------------------------- traces & vias
traces_mask = MB()
vias_ring = MB()
vias_hole = MB()


def via(x, y):
    vias_ring.add(ring(0.16, 0.34, 0.04, 0.0, 16), T(x, y))
    vias_hole.add(prism(circle(0.17, 12), 0.01, 0.035), T(x, y))


def trace(points, w=0.3):
    traces_mask.add(ribbon(points, w, 0.03, -0.005))


CHIPS = [(-57, -24, 'AI', 'ai'), (-19, -24, 'ML', 'ml'), (19, -24, 'DATA ENG', 'data'), (57, -24, 'SW·AI', 'software')]
BUS_Y = (-10.6, -9.4, -8.2)
for by in BUS_Y:
    trace([(-74, by), (70, by)], 0.32)
for cx, cy, *_ in CHIPS:
    for k, ox in enumerate((-2.4, -0.8, 0.8, 2.4)):
        ty = BUS_Y[k % 3]
        trace([(cx + ox, cy + 7.0), (cx + ox, ty)], 0.26)
        via(cx + ox, ty)
    # side fan-out to decoupling and test points
    for side in (-1, 1):
        for k, oy in enumerate((-3.2, 0.0, 3.2)):
            x0 = cx + side * 7.1
            x1 = cx + side * (9.0 + 1.2 * k)
            trace([(x0, cy + oy), (x1, cy + oy), (x1, cy + oy - 2.0 - k)], 0.22)
            via(x1, cy + oy - 2.0 - k)
# drops from the bus into every delivery stage: every practice feeds every step
DROPS = {-48: (11.2, (-50, -48, -46)), -8: (0.6, (-15, -11.5, -8, -4.5, -1)), 34: (8.6, (31, 34, 37))}
for _, (top, xs) in DROPS.items():
    for k, x in enumerate(xs):
        trace([(x, BUS_Y[-1]), (x, top - 1.5), (x + (0.8 if k % 2 else -0.8), top)], 0.26)
        via(x, BUS_Y[-1])
# assorted signal routing for a lived-in board
for k in range(14):
    x = -70 + k * 10.5 + rng.uniform(-1, 1)
    trace([(x, -37), (x, -31.5), (x + 3, -28.5), (x + 3, -27)], 0.2)
    via(x, -37)
for k in range(9):
    y = 30 + k * 0.9
    trace([(-74, y), (-28, y), (-25, y + 2.5) if y < 36 else (-25, y)], 0.18)

traces_mask.build('traces_under_mask', M_MASK_TRACE, smooth=False)
vias_ring.build('via_rings', M_GOLD)
vias_hole.build('via_holes', M_HOLE)

# The hero path, bare copper, IDEA → PRODUCTION.
hero = MB()
for a, b2 in ((-78.4, -54.6), (-41.4, -21.0), (5.0, 28.6), (39.4, 86.0)):
    hero.add(ribbon([(a, PIPE_Y), (b2, PIPE_Y)], 1.0, 0.035, 0.0))
hero.build('hero_trace', M_COPPER)

# ----------------------------------------------------------------------------- components
ANCHORS = {}


def qfp(cx, cy, marking, key, size=12.0, pins=14, pitch=0.8):
    half = size / 2
    body = MB().add(box(size, size, 1.4), T(cx, cy, 0.25)).build(f'U_{key}', M_EPOXY, bevel=0.12 * MM)
    leads, pads, fillets = MB(), MB(), MB()
    lead = gull_lead()
    sph = sphere()
    span = (pins - 1) * pitch
    for side in range(4):
        R = Rz(90 * side)
        for i in range(pins):
            off = -span / 2 + i * pitch
            m = T(cx, cy) @ R @ T(half, off)
            leads.add(lead, m)
            pads.add(box(1.5, 0.42, 0.03), m @ T(0.95, 0))
            fillets.add(sph, m @ T(0.95, 0, 0.02) @ S(0.55 * MM, 0.2 * MM, 0.13 * MM))
    leads.build(f'U_{key}_leads', M_SOLDER, smooth=True)
    pads.build(f'U_{key}_pads', M_GOLD)
    fillets.build(f'U_{key}_fillets', M_SOLDER, smooth=True)
    top = 1.65
    text(marking, 2.6 if len(marking) <= 5 else 1.9, cx, cy + 1.2, top, M_LASER, 'ExtraBold', name=f'mark_{key}')
    text('INTELLEO', 0.95, cx, cy - 1.4, top, M_LASER, 'Bold', name=f'mark2_{key}')
    text(f'IL-{key[:2].upper()}26  2650', 0.72, cx, cy - 2.6, top, M_LASER, 'Medium', name=f'mark3_{key}')
    # pin-1 dimple
    MB().add(prism(circle(0.45, 20), 0.006, top + 0.001)).build(f'U_{key}_pin1', M_LASER).location = Vector(mm(cx - half + 1.3, cy + half - 1.3, 0))
    ANCHORS[key] = Vector(mm(cx, cy, top))
    return body


for i, (cx, cy, marking, key) in enumerate(CHIPS):
    qfp(cx, cy, marking, key)
    silk(f'U{i + 1}', 1.5, cx - 8.4, cy + 8.0, weight='Bold')
    silk({'ai': 'ARTIFICIAL INTELLIGENCE', 'ml': 'MACHINE LEARNING', 'data': 'DATA ENGINEERING', 'software': 'SOFTWARE FOR AI'}[key], 1.15, cx, cy - 9.4, weight='Bold')


def passive(x, y, rot=0, kind='C', size=(1.6, 0.8, 0.45)):
    L, W, H = size
    m = T(x, y) @ Rz(rot)
    body_mat = M_CERAMIC if kind == 'C' else M_RES
    MB().add(box(L * 0.62, W, H), m @ T(0, 0, 0.03)).build(f'{kind}_{x:.1f}_{y:.1f}', body_mat, bevel=0.05 * MM)
    ends, pads = MB(), MB()
    for sgn in (-1, 1):
        ends.add(box(L * 0.2, W * 1.0, H), m @ T(sgn * L * 0.4, 0, 0.03))
        pads.add(box(L * 0.32, W * 1.15, 0.03), m @ T(sgn * L * 0.45, 0))
    ends.build(f'{kind}_{x:.1f}_{y:.1f}_ends', M_SOLDER, bevel=0.06 * MM)
    pads.build(f'{kind}_{x:.1f}_{y:.1f}_pads', M_GOLD)


# decoupling around each practice chip
for cx, cy, *_ in CHIPS:
    for sx, sy in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
        passive(cx + sx * 8.2, cy + sy * 8.2, 45 * sx * sy, 'C')
    passive(cx + 4.5, cy - 9.0 + 0.0, 0, 'R')

# ---- IDEA: USB-C receptacle at the left edge, opening facing -x
usb_profile = [(z, y) for (y, z) in rrect(8.94, 3.26, 1.6, 10)]  # (z,y) pairs: profile in the YZ plane
shell = MB()
yz = rrect(8.94, 3.26, 1.6, 10)
v, f = prism([(p[0], p[1]) for p in yz], 7.35)
# map prism (x,y,z) → (x: extrusion, y: profile x, z: profile y)
v = [(vv[2] - 7.35 * MM, vv[0], vv[1]) for vv in v]
shell.add((v, f), T(-78.2, PIPE_Y, 1.65))
shell_ob = shell.build('J_idea_shell', M_STEEL, bevel=0.08 * MM, seg=2)
cut = MB()
v2, f2 = prism([(p[0], p[1]) for p in rrect(8.34, 2.56, 1.25, 10)], 6.6)
v2 = [(vv[2] - 7.0 * MM, vv[0], vv[1]) for vv in v2]
cut.add((v2, f2), T(-78.2, PIPE_Y, 1.65))
cut_ob = cut.build('J_idea_cut', M_BLACK)
cut_ob.hide_render = True
cut_ob.hide_viewport = True
bo = shell_ob.modifiers.new('opening', 'BOOLEAN'); bo.object = cut_ob; bo.solver = 'EXACT'
tongue = MB().add(box(6.0, 5.6, 0.7), T(-81.4, PIPE_Y, 1.3)).build('J_idea_tongue', M_BLACK, bevel=0.05 * MM)
back = MB().add(box(1.0, 8.2, 2.4), T(-79.0, PIPE_Y, 0.45)).build('J_idea_back', M_BLACK)
for sy in (-1, 1):
    MB().add(box(1.6, 1.0, 0.03), T(-77.0, PIPE_Y + sy * 4.9)).build(f'J_idea_tab{sy}', M_GOLD)
    MB().add(sphere(), T(-77.0, PIPE_Y + sy * 4.9, 0.05) @ S(0.8 * MM, 0.45 * MM, 0.3 * MM)).build(f'J_idea_fillet{sy}', M_SOLDER, smooth=True)
silk('IDEA', 3.2, -70.5, PIPE_Y + 7.0, weight='ExtraBold')
silk('J1', 1.4, -70.5, PIPE_Y + 3.4)
ANCHORS['idea'] = Vector(mm(-81.5, PIPE_Y, 3.3))

# ---- 01 DEFINE: HC-49 crystal in a nickel can
can = MB().add(prism(rrect(11.4, 4.65, 2.3, 10), 3.5, 0.25), T(-48, PIPE_Y)).build('Y1_can', M_STEEL, bevel=0.15 * MM)
MB().add(prism(rrect(12.0, 4.9, 2.4, 10), 0.25), T(-48, PIPE_Y)).build('Y1_base', M_BLACK)
for sx in (-1, 1):
    MB().add(box(2.6, 2.2, 0.03), T(-48 + sx * 5.6, PIPE_Y)).build(f'Y1_pad{sx}', M_GOLD)
    MB().add(sphere(), T(-48 + sx * 6.2, PIPE_Y, 0.05) @ S(0.9 * MM, 1.0 * MM, 0.35 * MM)).build(f'Y1_fillet{sx}', M_SOLDER, smooth=True)
text('25.000', 1.25, -48, PIPE_Y + 0.6, 3.75, M_LASER, 'Bold', name='mark_y1')
text('ILX 26', 0.9, -48, PIPE_Y - 0.9, 3.75, M_LASER, 'Medium', name='mark_y1b')
silk('01', 6.0, -55.5, PIPE_Y + 9.6, weight='ExtraBold')
silk('DEFINE', 1.9, -45.6, PIPE_Y + 9.0, weight='Bold', align='LEFT')
silk('Y1', 1.4, -40.0, PIPE_Y - 4.0)
ANCHORS['define'] = Vector(mm(-48, PIPE_Y, 3.75))

# ---- 02 BUILD: flip-chip BGA with a nickel lid, die-side capacitors, solder balls
CPU_X = -8.0
MB().add(box(26, 26, 1.0), T(CPU_X, PIPE_Y, 0.42)).build('U5_substrate', M_SUBSTRATE, bevel=0.1 * MM)
balls = MB()
for i in range(25):
    for side in range(4):
        o = -12 + i * 1.0
        x, y = [(o, -12.2), (12.2, o), (o, 12.2), (-12.2, o)][side]
        balls.add(sphere(), T(CPU_X + x, PIPE_Y + y, 0.21) @ S(0.27 * MM, 0.27 * MM, 0.22 * MM))
balls.build('U5_balls', M_SOLDER, smooth=True)
lid = MB().add(prism(rrect(19.0, 19.0, 1.2, 6), 1.25, 1.42), T(CPU_X, PIPE_Y)).build('U5_lid', M_LID, bevel=0.18 * MM)
MB().add(prism(rrect(19.6, 19.6, 1.4, 6), 0.08, 1.4), T(CPU_X, PIPE_Y)).build('U5_sealant', M_BLACK)
lid_top = 2.67
text('INTELLEO', 1.9, CPU_X, PIPE_Y + 4.6, lid_top, M_LASER, 'ExtraBold', name='mark_cpu1')
text('BUILD · 02', 1.25, CPU_X, PIPE_Y + 1.8, lid_top, M_LASER, 'Bold', name='mark_cpu2')
text('IL2026-W50  0x02B', 0.8, CPU_X, PIPE_Y - 4.6, lid_top, M_LASER, 'Medium', name='mark_cpu3')
text('MADE TO SHIP', 0.75, CPU_X, PIPE_Y - 6.0, lid_top, M_LASER, 'Medium', name='mark_cpu4')
for k in range(9):
    for side in (-1, 1):
        x = CPU_X - 8.4 + k * 2.1
        passive(x, PIPE_Y + side * 11.2, 90, 'C', size=(1.0, 0.5, 0.32))
for k in range(5):
    passive(CPU_X - 14.8, PIPE_Y - 6 + k * 3, 0, 'C', size=(1.0, 0.5, 0.32))
    passive(CPU_X + 14.8, PIPE_Y - 6 + k * 3, 0, 'R', size=(1.0, 0.5, 0.32))
silk('02', 6.0, CPU_X - 9.5, PIPE_Y + 17.4, weight='ExtraBold')
silk('BUILD', 1.9, CPU_X - 1.4, PIPE_Y + 16.8, weight='Bold', align='LEFT')
silk('U5', 1.4, CPU_X + 15.2, PIPE_Y + 13.0)
ANCHORS['build'] = Vector(mm(CPU_X, PIPE_Y, lid_top))

# ---- 03 DELIVER: shielded power inductor + DPAK switch + bulk caps
IND_X = 34.0
MB().add(prism(rrect(10.0, 10.0, 1.6, 6), 4.5, 0.05), T(IND_X, PIPE_Y)).build('L1', M_FERRITE, bevel=0.2 * MM)
text('4R7', 2.4, IND_X, PIPE_Y + 0.3, 4.55, M_LASER, 'ExtraBold', name='mark_l1')
text('IL·26', 1.1, IND_X, PIPE_Y - 2.4, 4.55, M_LASER, 'Bold', name='mark_l1b')
for sx in (-1, 1):
    MB().add(box(2.0, 8.0, 0.03), T(IND_X + sx * 4.6, PIPE_Y)).build(f'L1_pad{sx}', M_GOLD)
    MB().add(sphere(), T(IND_X + sx * 5.05, PIPE_Y, 0.05) @ S(0.55 * MM, 3.6 * MM, 0.35 * MM)).build(f'L1_fillet{sx}', M_SOLDER, smooth=True)
dpak_x, dpak_y = IND_X + 13.5, PIPE_Y + 9.0
MB().add(box(6.6, 6.1, 2.3), T(dpak_x, dpak_y, 0.03)).build('Q1', M_EPOXY, bevel=0.1 * MM)
MB().add(box(5.4, 2.2, 0.5), T(dpak_x, dpak_y + 4.0, 0.0)).build('Q1_tab', M_SOLDER, bevel=0.05 * MM)
text('IL30N', 1.1, dpak_x, dpak_y - 0.6, 2.33, M_LASER, 'Bold', name='mark_q1')
for k in range(3):
    passive(IND_X + 9.5 + k * 3.2, PIPE_Y - 7.5, 90, 'C', size=(3.2, 1.6, 1.4))
silk('03', 6.0, IND_X - 7.0, PIPE_Y + 10.2, weight='ExtraBold')
silk('DELIVER', 1.9, IND_X + 1.4, PIPE_Y + 9.6, weight='Bold', align='LEFT')
silk('L1', 1.4, IND_X - 7.2, PIPE_Y - 6.4)
ANCHORS['deliver'] = Vector(mm(IND_X, PIPE_Y, 4.55))

# ---- PRODUCTION: gold edge fingers on the right tab, and the LIVE LED
fingers = MB()
for k in range(15):
    y = 1.4 + k * 1.8
    fingers.add(box(7.6, 1.15, 0.035), T(90.6, y))
fingers.build('production_fingers', M_GOLD, bevel=0.04 * MM)
silk('PRODUCTION', 2.0, 70.0, PIPE_Y - 6.5, weight='ExtraBold')
silk('→', 3.0, 80.5, PIPE_Y - 6.4, weight='Bold')
LED_X, LED_Y = 72.0, PIPE_Y + 8.0
MB().add(box(1.6, 0.8, 0.55), T(LED_X, LED_Y, 0.03)).build('D1_led', M_LED, bevel=0.06 * MM)
for sx in (-1, 1):
    MB().add(box(0.35, 0.82, 0.56), T(LED_X + sx * 0.72, LED_Y, 0.03)).build(f'D1_end{sx}', M_SOLDER, bevel=0.04 * MM)
silk('LIVE', 1.5, LED_X, LED_Y + 2.2, weight='Bold')
silk('D1', 1.2, LED_X - 2.6, LED_Y)
ANCHORS['production'] = Vector(mm(90.6, PIPE_Y, 0.04))

# ---- board title & revision
silk('INTELLEO', 3.0, -64.0, -35.6, weight='ExtraBold', align='LEFT')
silk('idea → model → production', 1.7, -38.0, -35.6, weight='Medium', align='LEFT')
silk('REV 2026.12  ·  MADE IN BENGALURU', 1.3, 78.0, -35.6, weight='Medium', align='RIGHT')
for x, y, d in ((-62, 6.0, 'C1'), (-30, 30.0, 'R7'), (52, 31, 'TP3'), (-74, -2, 'TP1')):
    silk(d, 1.1, x, y)
    via(x + 2.4, y)

# ---- dust: a few hundred specks and two fibres
dust = MB()
sph = sphere(8, 5)
for _ in range(170):
    x, y = rng.uniform(-84, 84), rng.uniform(-39, 39)
    r = rng.uniform(0.012, 0.05)
    dust.add(sph, T(x, y, 0.01) @ Rz(rng.uniform(0, 360)) @ S(r * MM * rng.uniform(1, 2.2), r * MM, r * MM * 0.6))
for _ in range(3):
    x, y, a = rng.uniform(-60, 60), rng.uniform(-30, 30), rng.uniform(0, 180)
    pts = []
    for k in range(10):
        a += rng.uniform(-25, 25)
        x += 0.35 * math.cos(math.radians(a))
        y += 0.35 * math.sin(math.radians(a))
        pts.append((x, y))
    dust.add(ribbon(pts, 0.025, 0.02, 0.01))
dust.build('dust', M_DUST, smooth=True)

# ----------------------------------------------------------------------------- pulse animation (loop: 120 frames)
PULSE.location = Vector(mm(-100, PIPE_Y, 0))
PULSE.keyframe_insert('location', index=0, frame=1)
PULSE.location = Vector(mm(100, PIPE_Y, 0))
PULSE.keyframe_insert('location', index=0, frame=121)
for fc in PULSE.animation_data.action.fcurves if hasattr(PULSE.animation_data.action, 'fcurves') else []:
    for kp in fc.keyframe_points:
        kp.interpolation = 'LINEAR'
try:  # Blender 4.4+ layered actions
    for layer in PULSE.animation_data.action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for fc in bag.fcurves:
                    for kp in fc.keyframe_points:
                        kp.interpolation = 'LINEAR'
except AttributeError:
    pass
pl = bpy.data.lights.new('pulse_light', 'POINT')
pl.energy = 0.12
pl.shadow_soft_size = 0.8 * MM
pl.color = (1.0, 0.55, 0.25)
plo = bpy.data.objects.new('pulse_light', pl)
plo.parent = PULSE
plo.location = Vector(mm(0, 0, 1.2))
col.objects.link(plo)
scene.frame_start, scene.frame_end = 1, 120

# ----------------------------------------------------------------------------- lights & world
def area(name, size_x, size_y, loc, target, energy, color):
    li = bpy.data.lights.new(name, 'AREA')
    li.shape = 'RECTANGLE'
    li.size, li.size_y = size_x, size_y
    li.energy = energy
    li.color = color
    ob = bpy.data.objects.new(name, li)
    ob.location = Vector(loc)
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    col.objects.link(ob)
    return ob


area('key_softbox', 0.42, 0.30, (-0.30, -0.34, 0.46), (0.0, 0.0, 0.0), 7.0, (1.0, 0.88, 0.76))
area('rim_strip', 0.90, 0.05, (0.06, 0.62, 0.05), (0.0, 0.0, 0.0), 9.0, (0.72, 0.84, 1.0))
area('fill', 0.8, 0.8, (0.50, -0.25, 0.35), (0.0, 0.0, 0.0), 0.5, (0.85, 0.9, 1.0))
area('kicker', 0.25, 0.25, (0.45, 0.10, 0.06), (0.0, 0.01, 0.0), 0.8, (1.0, 0.7, 0.45))

world = bpy.data.worlds.new('studio')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = lin('020305')
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
scene.world = world

# ----------------------------------------------------------------------------- cameras
FOCUS = bpy.data.objects.new('focus', None)
col.objects.link(FOCUS)


def camera(name, loc, target, lens, fstop, focus):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens
    cd.sensor_width = 36
    cd.sensor_fit = 'HORIZONTAL'
    cd.clip_start = 0.01
    cd.clip_end = 10
    cd.dof.use_dof = True
    cd.dof.aperture_fstop = fstop
    cd.dof.aperture_blades = 9
    cd.dof.aperture_rotation = math.radians(12)
    ob = bpy.data.objects.new(name, cd)
    ob.location = Vector(loc)
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    col.objects.link(ob)
    f = bpy.data.objects.new(f'{name}_focus', None)
    f.location = Vector(focus)
    col.objects.link(f)
    cd.dof.focus_object = f
    return ob


EXPOSURE = {'hero': 0.0, 'grazing': -0.2, 'top': 1.1}
CAMS = {
    # 3/4 product shot from the front-left
    'hero': camera('hero', (-0.150, -0.425, 0.255), (0.004, 0.002, 0.0), 90, 6.3, mm(CPU_X, PIPE_Y, 2.6)),
    # low, grazing: foreground chips melt into bokeh
    'grazing': camera('grazing', (0.085, -0.530, 0.150), (0.0, 0.006, 0.0), 105, 3.2, mm(CPU_X, PIPE_Y, 2.6)),
    # readable 30° off top-down
    'top': camera('top', (0.0, -0.255, 0.465), (0.0, 0.001, 0.0), 90, 9.0, mm(0, 0, 0)),
}

# ----------------------------------------------------------------------------- render settings
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'OPTIX'
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == 'OPTIX'
cy = scene.cycles
cy.device = 'GPU'
cy.samples = args.samples
cy.use_adaptive_sampling = True
cy.adaptive_threshold = 0.008
cy.use_denoising = True
try:
    cy.denoiser = 'OPENIMAGEDENOISE'
except TypeError:
    pass
cy.max_bounces = 10
cy.diffuse_bounces = 4
cy.glossy_bounces = 6
cy.transmission_bounces = 6
cy.caustics_reflective = False
cy.caustics_refractive = False
cy.blur_glossy = 0.4
cy.sample_clamp_indirect = 8.0
cy.filter_width = 1.4

w, h = (int(x) for x in args.res.split('x'))
scene.render.resolution_x, scene.render.resolution_y = w, h
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_depth = '16'
scene.view_settings.view_transform = 'AgX'
for look in ('AgX - Medium High Contrast', 'AgX - Punchy', 'None'):
    try:
        scene.view_settings.look = look
        break
    except TypeError:
        continue
scene.view_settings.exposure = 0.0

# A gentle bloom for the pulse and the LED.
try:
    scene.use_nodes = True
    tree = scene.node_tree
    for node in list(tree.nodes):
        tree.nodes.remove(node)
    rl = tree.nodes.new('CompositorNodeRLayers')
    comp = tree.nodes.new('CompositorNodeComposite')
    glare = tree.nodes.new('CompositorNodeGlare')
    for attr, val in (('glare_type', 'FOG_GLOW'), ('quality', 'HIGH'), ('threshold', 1.2), ('size', 7), ('mix', -0.55)):
        if hasattr(glare, attr):
            try:
                setattr(glare, attr, val)
            except (TypeError, ValueError):
                pass
    for key, val in (('Threshold', 1.2), ('Strength', 0.45), ('Size', 0.6)):
        if key in glare.inputs:
            try:
                glare.inputs[key].default_value = val
            except (TypeError, ValueError):
                pass
    tree.links.new(rl.outputs['Image'], glare.inputs['Image'])
    tree.links.new(glare.outputs['Image'], comp.inputs['Image'])
except Exception as e:  # compositor API drift between versions: render without bloom
    print('compositor skipped:', e)

# ----------------------------------------------------------------------------- render
scene.frame_set(args.frame)
for name in args.stills.split(','):
    cam = CAMS[name]
    scene.camera = cam
    scene.view_settings.exposure = EXPOSURE.get(name, 0.0)
    bpy.context.view_layer.update()
    spots = {}
    for key, pt in ANCHORS.items():
        c = world_to_camera_view(scene, cam, pt)
        spots[key] = {'x': round(c.x, 4), 'y': round(1 - c.y, 4), 'visible': 0 <= c.x <= 1 and 0 <= c.y <= 1 and c.z > 0}
    with open(os.path.join(args.out, f'hotspots-{name}.json'), 'w') as fh:
        json.dump({'camera': name, 'resolution': [w, h], 'anchors': spots}, fh, indent=1)
    scene.render.filepath = os.path.join(args.out, f'{name}.png')
    bpy.ops.render.render(write_still=True)
    print('rendered', name)
