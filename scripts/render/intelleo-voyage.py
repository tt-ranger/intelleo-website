"""
"Intelleo voyage": a photoreal spacecraft scene for the homepage band.

The ship is the company: four service modules (AI, ML, DATA ENG, SW·AI) around a gold-foil core,
an engine that carries an idea to production, a copper world below.

Usage:
  blender -b -P scripts/render/intelleo-voyage.py -- \
      --fonts <dir with JetBrainsMono-{Medium,Bold,ExtraBold}.ttf> --out <dir> \
      [--shots orbit,departure,closeup] [--samples 256] [--res 1600x900]
  Hero loop (chosen composition, mirrored D1), PNG frames + hotspots-<framing>.json:
  blender -b -P scripts/render/intelleo-voyage.py -- --fonts <dir> --out <dir> --anim wide --res 2400x1000
  Frames are CPU-bound (scene sync, PNG save), so run one process per GPU on interleaved frames:
  for g in 0 1 2 3; do blender -b -P ... -- ... --gpu $g --step 4 --offset $g & done; wait
"""
import argparse
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

rng = random.Random(7)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument('--fonts', required=True)
ap.add_argument('--out', required=True)
ap.add_argument('--shots', default='orbit,departure,closeup')
ap.add_argument('--samples', type=int, default=256)
ap.add_argument('--res', default='1600x900')
ap.add_argument('--anim', choices=('hero', 'tall', 'wide', 'square'), help='render the seamless hero loop in this framing instead of stills')
ap.add_argument('--frames', type=int, default=192, help='loop length; the script renders --xfade more for the crossfade seam')
ap.add_argument('--xfade', type=int, default=24)
ap.add_argument('--start', type=int, default=1, help='first frame to render (resume)')
ap.add_argument('--gpu', type=int, help='render on this one GPU only (index among OptiX devices); default: all')
ap.add_argument('--step', type=int, default=1, help='render every step-th frame, from --offset: one process per GPU')
ap.add_argument('--offset', type=int, default=0)
args = ap.parse_args(argv)
os.makedirs(args.out, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection
FONT = {w: bpy.data.fonts.load(os.path.join(args.fonts, f'JetBrainsMono-{w}.ttf')) for w in ('Medium', 'Bold', 'ExtraBold')}
SUN_DIR = Vector((0.75, 0.35, 0.28)).normalized()  # direction *towards* the sun


# ----------------------------------------------------------------------------- helpers
def lin(h):
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes['Principled BSDF']


def setp(p, **kw):
    for k, v in kw.items():
        p.inputs[k.replace('_', ' ')].default_value = v


def link_obj(ob, parent=None):
    col.objects.link(ob)
    if parent:
        ob.parent = parent
    return ob


def mesh_obj(name, verts, faces, material, smooth=False, parent=None, subsurf=0, bevel=0.0):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.validate()
    me.update()
    ob = bpy.data.objects.new(name, me)
    if material:
        me.materials.append(material)
    if smooth:
        me.shade_smooth()
    if bevel:
        b = ob.modifiers.new('Bevel', 'BEVEL')
        b.width = bevel
        b.segments = 2
        b.limit_method = 'ANGLE'
        b.harden_normals = True
        me.shade_smooth()
    if subsurf:
        s = ob.modifiers.new('Subsurf', 'SUBSURF')
        s.levels = s.render_levels = subsurf
    return link_obj(ob, parent)


def box(name, size, loc, material, parent=None, bevel=0.01, rot=(0, 0, 0)):
    sx, sy, sz = (s / 2 for s in size)
    v = [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz), (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    ob = mesh_obj(name, v, f, material, parent=parent, bevel=bevel)
    ob.location = Vector(loc)
    ob.rotation_euler = rot
    return ob


def lathe(name, profile, material, seg=64, parent=None, smooth=True):
    """Revolve (radius, y) points around the Y axis."""
    v, f = [], []
    n = len(profile)
    for k in range(seg):
        a = 2 * math.pi * k / seg
        for r, y in profile:
            v.append((r * math.cos(a), y, r * math.sin(a)))
    for k in range(seg):
        k2 = (k + 1) % seg
        for i in range(n - 1):
            f.append((k * n + i, k * n + i + 1, k2 * n + i + 1, k2 * n + i))
    return mesh_obj(name, v, f, material, smooth=smooth, parent=parent)


def prism_y(name, pts, y0, y1, material, parent=None, bevel=0.01):
    """Extrude an (x,z) polygon along Y."""
    n = len(pts)
    v = [(x, y0, z) for x, z in pts] + [(x, y1, z) for x, z in pts]
    f = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    for i in range(n):
        j = (i + 1) % n
        f.append((i, j, n + j, n + i))
    return mesh_obj(name, v, f, material, parent=parent, bevel=bevel)


def text(body, size, loc, rot, material, weight='ExtraBold', parent=None, align='CENTER'):
    cu = bpy.data.curves.new(f'txt_{body[:10]}', 'FONT')
    cu.body, cu.font, cu.size = body, FONT[weight], size
    cu.extrude = 0.0008
    cu.align_x, cu.align_y = align, 'CENTER'
    cu.materials.append(material)
    ob = bpy.data.objects.new(cu.name, cu)
    ob.location, ob.rotation_euler = Vector(loc), rot
    return link_obj(ob, parent)


def noise(n, scale, detail=6.0, rough=0.55, dist=0.0, vec=None, links=None):
    t = n.new('ShaderNodeTexNoise')
    t.inputs['Scale'].default_value = scale
    t.inputs['Detail'].default_value = detail
    t.inputs['Roughness'].default_value = rough
    t.inputs['Distortion'].default_value = dist
    if vec is not None:
        links.new(vec, t.inputs['Vector'])
    return t


def bump(n, l, h, strength, distance=0.01):
    b = n.new('ShaderNodeBump')
    b.inputs['Strength'].default_value = strength
    b.inputs['Distance'].default_value = distance
    l.new(h, b.inputs['Height'])
    return b


# ----------------------------------------------------------------------------- materials
# Gold multi-layer insulation: crinkled, specular, slightly uneven.
M_MLI, n, l, p = mat('mli_gold')
setp(p, Base_Color=lin('e8a64a'), Metallic=1.0, Roughness=0.16)
oc = n.new('ShaderNodeTexCoord').outputs['Object']
vor = n.new('ShaderNodeTexVoronoi'); vor.inputs['Scale'].default_value = 5; vor.inputs['Randomness'].default_value = 1
crink = noise(n, 2.5, 3, 0.5, 0.6, oc, l)
l.new(crink.outputs['Color'], vor.inputs['Vector'])
mix = n.new('ShaderNodeMath'); mix.operation = 'ADD'
l.new(vor.outputs['Distance'], mix.inputs[0]); l.new(noise(n, 14, 3, 0.5, 0.3, oc, l).outputs['Fac'], mix.inputs[1])
b = bump(n, l, mix.outputs[0], 0.6, 0.03); l.new(b.outputs['Normal'], p.inputs['Normal'])
rv = n.new('ShaderNodeMapRange'); rv.inputs['To Min'].default_value = 0.18; rv.inputs['To Max'].default_value = 0.42
l.new(noise(n, 9, 4).outputs['Fac'], rv.inputs['Value']); l.new(rv.outputs['Result'], p.inputs['Roughness'])
M_MLI_SILVER, n, l, p = mat('panel_backing'); setp(p, Base_Color=lin('b9b4aa'), Roughness=0.7)

# White thermal paint, with grime and slight wear.
M_WHITE, n, l, p = mat('thermal_white'); setp(p, Base_Color=lin('dcdcd6'), Roughness=0.55)
g = noise(n, 3, 8, 0.6)
ramp = n.new('ShaderNodeMapRange'); ramp.inputs['To Min'].default_value = 0.78; ramp.inputs['To Max'].default_value = 1.0
l.new(g.outputs['Fac'], ramp.inputs['Value'])
mul = n.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0
mul.inputs['A'].default_value = lin('dcdcd6')
l.new(ramp.outputs['Result'], mul.inputs['B'])
seam = n.new('ShaderNodeTexBrick'); seam.offset = 0.5
seam.inputs['Scale'].default_value = 1.0; seam.inputs['Mortar Size'].default_value = 0.006; seam.inputs['Mortar Smooth'].default_value = 0.3
seam.inputs['Brick Width'].default_value = 0.56; seam.inputs['Row Height'].default_value = 0.37
seam.inputs['Color1'].default_value = (1, 1, 1, 1); seam.inputs['Color2'].default_value = (0.95, 0.95, 0.93, 1); seam.inputs['Mortar'].default_value = (0.35, 0.35, 0.34, 1)
l.new(n.new('ShaderNodeTexCoord').outputs['Object'], seam.inputs['Vector'])
mul2 = n.new('ShaderNodeMix'); mul2.data_type = 'RGBA'; mul2.blend_type = 'MULTIPLY'; mul2.inputs['Factor'].default_value = 1.0
l.new(mul.outputs['Result'], mul2.inputs['A']); l.new(seam.outputs['Color'], mul2.inputs['B'])
l.new(mul2.outputs['Result'], p.inputs['Base Color'])
inv = n.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1.0; l.new(seam.outputs['Fac'], inv.inputs[1])
b = bump(n, l, inv.outputs[0], 0.5, 0.004); l.new(b.outputs['Normal'], p.inputs['Normal'])
M_ALU, n, l, p = mat('aluminium'); setp(p, Base_Color=lin('b8bcc2'), Metallic=1.0, Roughness=0.32, Anisotropic=0.4)
M_DARK, n, l, p = mat('anodised_dark'); setp(p, Base_Color=lin('1a1d22'), Metallic=0.6, Roughness=0.4)
M_PAINT_BLACK, n, l, p = mat('stencil'); setp(p, Base_Color=lin('15161a'), Roughness=0.6)
M_COPPER_TXT, n, l, p = mat('stencil_copper'); setp(p, Base_Color=lin('c8733d'), Roughness=0.5)
# Engine bell: heat-tinted niobium, darkening to copper-blue at the lip.
M_BELL, n, l, p = mat('niobium_bell')
setp(p, Base_Color=lin('5a4636'), Metallic=1.0, Roughness=0.3, Anisotropic=0.6)
grad = n.new('ShaderNodeSeparateXYZ'); l.new(n.new('ShaderNodeTexCoord').outputs['Object'], grad.inputs['Vector'])
cr = n.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].color = lin('2c3550'); cr.color_ramp.elements[1].color = lin('a2643c')
mr = n.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = -3.6; mr.inputs['From Max'].default_value = -2.2
l.new(grad.outputs['Y'], mr.inputs['Value']); l.new(mr.outputs['Result'], cr.inputs['Fac']); l.new(cr.outputs['Color'], p.inputs['Base Color'])
# Solar cells: deep blue glass over a silver grid.
M_CELL, n, l, p = mat('solar_cells')
setp(p, Metallic=0.0, Roughness=0.3, Coat_Weight=0.5, Coat_Roughness=0.18)
br = n.new('ShaderNodeTexBrick'); br.offset = 0.0
br.inputs['Scale'].default_value = 1.0; br.inputs['Mortar Size'].default_value = 0.012
br.inputs['Brick Width'].default_value = 0.16; br.inputs['Row Height'].default_value = 0.16
br.inputs['Color1'].default_value = lin('0c1430'); br.inputs['Color2'].default_value = lin('101a3c'); br.inputs['Mortar'].default_value = lin('8a8f98')
l.new(n.new('ShaderNodeTexCoord').outputs['Object'], br.inputs['Vector'])
l.new(br.outputs['Color'], p.inputs['Base Color']); l.new(br.outputs['Fac'], p.inputs['Metallic'])

# The copper world: rust plains, dark basalt, dust; craters and relief.
M_PLANET, n, l, p = mat('planet')
oc = n.new('ShaderNodeTexCoord').outputs['Generated']
big = noise(n, 40.0, 15, 0.66, 0.5, oc, l)
cr = n.new('ShaderNodeValToRGB')
els = cr.color_ramp.elements
els[0].position, els[0].color = 0.32, lin('1d0e08')
els[1].position, els[1].color = 0.75, lin('a8683f')
e = els.new(0.5); e.color = lin('7a3a1c')
e = els.new(0.62); e.color = lin('8a4a26')
l.new(big.outputs['Fac'], cr.inputs['Fac']); l.new(cr.outputs['Color'], p.inputs['Base Color'])
setp(p, Roughness=0.92, Specular_IOR_Level=0.2)
cra = n.new('ShaderNodeTexVoronoi'); cra.inputs['Scale'].default_value = 400; l.new(oc, cra.inputs['Vector'])
hh = n.new('ShaderNodeMath'); hh.operation = 'ADD'
l.new(big.outputs['Fac'], hh.inputs[0]); l.new(cra.outputs['Distance'], hh.inputs[1])
b = bump(n, l, hh.outputs[0], 0.25, 4.0); l.new(b.outputs['Normal'], p.inputs['Normal'])

# Atmosphere: a thin glowing shell, brightest at the limb on the day side.
M_ATMO = bpy.data.materials.new('atmosphere'); M_ATMO.use_nodes = True
n, l = M_ATMO.node_tree.nodes, M_ATMO.node_tree.links
for x in list(n):
    n.remove(x)
out = n.new('ShaderNodeOutputMaterial')
lw = n.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.35
pw = n.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = 7.0
l.new(lw.outputs['Facing'], pw.inputs[0])
geo = n.new('ShaderNodeNewGeometry')
dot = n.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'; dot.inputs[1].default_value = SUN_DIR
ATMO_SUN = dot
l.new(geo.outputs['Normal'], dot.inputs[0])
lit = n.new('ShaderNodeMapRange'); lit.inputs['From Min'].default_value = -0.25; lit.inputs['From Max'].default_value = 0.5
l.new(dot.outputs['Value'], lit.inputs['Value'])
st = n.new('ShaderNodeMath'); st.operation = 'MULTIPLY'
l.new(pw.outputs[0], st.inputs[0]); l.new(lit.outputs['Result'], st.inputs[1])
st2 = n.new('ShaderNodeMath'); st2.operation = 'MULTIPLY'; st2.inputs[1].default_value = 3.0
l.new(st.outputs[0], st2.inputs[0])
em = n.new('ShaderNodeEmission'); em.inputs['Color'].default_value = lin('ffb07a')
l.new(st2.outputs[0], em.inputs['Strength'])
tr = n.new('ShaderNodeBsdfTransparent'); tr.inputs['Color'].default_value = (0.55, 0.55, 0.55, 1)
add = n.new('ShaderNodeAddShader'); l.new(em.outputs[0], add.inputs[0]); l.new(tr.outputs[0], add.inputs[1])
l.new(add.outputs[0], out.inputs['Surface'])

# Engine: a blue-white throat and a faint plume.
M_THROAT, n, l, p = mat('engine_throat'); setp(p, Base_Color=(0, 0, 0, 1), Emission_Color=lin('b9d4ff'), Emission_Strength=12.0)
M_PLUME = bpy.data.materials.new('plume'); M_PLUME.use_nodes = True
n, l = M_PLUME.node_tree.nodes, M_PLUME.node_tree.links
for x in list(n):
    n.remove(x)
out = n.new('ShaderNodeOutputMaterial')
tc = n.new('ShaderNodeTexCoord'); sep = n.new('ShaderNodeSeparateXYZ'); l.new(tc.outputs['Object'], sep.inputs['Vector'])
fall = n.new('ShaderNodeMapRange'); fall.inputs['From Min'].default_value = -3.4; fall.inputs['From Max'].default_value = -9.0
fall.inputs['To Min'].default_value = 1.0; fall.inputs['To Max'].default_value = 0.0
l.new(sep.outputs['Y'], fall.inputs['Value'])
sq = n.new('ShaderNodeMath'); sq.operation = 'POWER'; sq.inputs[1].default_value = 2.5; l.new(fall.outputs['Result'], sq.inputs[0])
k = n.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.inputs[1].default_value = 0.2; l.new(sq.outputs[0], k.inputs[0])
ve = n.new('ShaderNodeEmission'); ve.inputs['Color'].default_value = lin('8fb4ff')
l.new(k.outputs[0], ve.inputs['Strength']); l.new(ve.outputs[0], out.inputs['Volume'])

# ----------------------------------------------------------------------------- the ship (axis: +Y forward)
SHIP = link_obj(bpy.data.objects.new('ship', None))

APO = 1.15  # core apothem
hexpts = [(APO / math.cos(math.pi / 8) * math.cos(math.radians(22.5 + 45 * k)),
           APO / math.cos(math.pi / 8) * math.sin(math.radians(22.5 + 45 * k))) for k in range(8)]
prism_y('core_mli', hexpts, -1.6, 1.6, M_MLI, SHIP, bevel=0.06)
for y in (-1.62, 1.62):
    prism_y(f'core_ring_{y}', [(x * 1.03, z * 1.03) for x, z in hexpts], y - 0.03, y + 0.03, M_ALU, SHIP, bevel=0.01)

# Four service modules on the core's faces: the practices.
MODULES = [('AI', 45), ('ML', 135), ('DATA ENG', 225), ('SW·AI', 315)]
for label, ang in MODULES:
    a = math.radians(ang)
    piv = link_obj(bpy.data.objects.new(f'mod_{label}', None), SHIP)
    piv.rotation_euler = (0, a, 0)
    box(f'mod_{label}_body', (1.15, 2.2, 0.55), (0, 0.2, APO + 0.27), M_WHITE, piv, bevel=0.025)
    for k in range(7):  # radiator fins
        box(f'mod_{label}_fin{k}', (1.0, 0.025, 0.1), (0, -0.85 + k * 0.13, APO + 0.59), M_ALU, piv, bevel=0.004)
    text(label, 0.3 if len(label) < 4 else 0.16, (0, 0.72, APO + 0.552), (0, 0, math.pi), M_PAINT_BLACK, parent=piv)
    text('INTELLEO', 0.07, (0, 0.42, APO + 0.552), (0, 0, math.pi), M_COPPER_TXT, 'Bold', piv)
    for sx in (-1, 1):  # RCS quad
        box(f'mod_{label}_rcs{sx}', (0.1, 0.1, 0.1), (sx * 0.62, 1.15, APO + 0.27), M_DARK, piv, bevel=0.01)
    for sx in (-1, 1):  # handrails
        box(f'mod_{label}_rail{sx}', (0.02, 0.7, 0.02), (sx * 0.52, 0.6, APO + 0.6), M_ALU, piv, bevel=0.004)
        for k in (0.3, 0.9):
            box(f'mod_{label}_post{sx}{k}', (0.015, 0.015, 0.06), (sx * 0.52, k, APO + 0.57), M_ALU, piv, bevel=0)

# Name band on the core.
text('INTELLEO', 0.28, (0.0, 0.0, APO + 0.003), (0, 0, math.pi / 2), M_COPPER_TXT, parent=SHIP)

# Star trackers (black baffles) and whip antennas on the core.
M_LENS, n, l, p = mat('lens'); setp(p, Base_Color=lin('05070c'), Roughness=0.05, Coat_Weight=1.0)
for k, (x, y) in enumerate(((0.25, -1.1), (-0.25, -1.25))):
    tr = link_obj(bpy.data.objects.new(f'tracker{k}', None), SHIP)
    tr.location = (x, y, APO); tr.rotation_euler = (math.radians(-70), 0, math.radians(20 - 40 * k))
    lathe(f'tracker_baffle{k}', [(0.09, 0.0), (0.09, 0.22), (0.14, 0.32), (0.13, 0.32), (0.07, 0.03)], M_DARK, 32, tr)
    lathe(f'tracker_lens{k}', [(0.0, 0.03), (0.07, 0.03)], M_LENS, 32, tr)
for k, ang in enumerate((90, 270)):
    a = math.radians(ang)
    rod = lathe(f'whip{k}', [(0.008, 0.0), (0.008, 1.3), (0.0, 1.31)], M_ALU, 8, SHIP)
    rod.location = (APO * math.cos(a), 1.3, APO * math.sin(a)); rod.rotation_euler = (math.radians(ang - 90) * 0 + math.radians(90 if ang == 90 else -90), 0, 0)
# Copper beacon: blinks once per loop.
M_BEACON, n, l, p = mat('beacon'); setp(p, Base_Color=lin('3a1a0a'), Emission_Color=lin('ff9a4a'), Emission_Strength=0.0, Roughness=0.2)
bm_ = bmesh.new(); bmesh.ops.create_uvsphere(bm_, u_segments=24, v_segments=12, radius=0.05)
me_ = bpy.data.meshes.new('beacon'); bm_.to_mesh(me_); bm_.free(); me_.shade_smooth(); me_.materials.append(M_BEACON)
beacon = link_obj(bpy.data.objects.new('beacon', me_), SHIP); beacon.location = (0.0, 1.45, APO + 0.04)
lathe('beacon_base', [(0.07, -0.01), (0.07, 0.02), (0.0, 0.02)], M_DARK, 24, SHIP).location = (0.0, 1.45, APO)

# Forward: high-gain dish on a mast.
lathe('dish', [(0.0, 2.55), (0.4, 2.6), (0.8, 2.75), (1.1, 2.95), (1.12, 2.97)], M_WHITE, 64, SHIP)
lathe('dish_back', [(0.0, 2.5), (1.08, 2.93)], M_MLI_SILVER, 48, SHIP)
lathe('mast', [(0.12, 1.6), (0.12, 2.55)], M_ALU, 24, SHIP)
lathe('feed', [(0.05, 2.6), (0.05, 3.5), (0.12, 3.5), (0.12, 3.7), (0.0, 3.72)], M_DARK, 24, SHIP)
for k in range(3):
    a = 2 * math.pi * k / 3
    st = box(f'feed_strut{k}', (0.025, 1.0, 0.025), (0.55 * math.cos(a), 3.2, 0.55 * math.sin(a)), M_ALU, SHIP, bevel=0)
    st.rotation_euler = (math.sin(a) * 0.5, 0, -math.cos(a) * 0.5)

# Aft: engine bell, throat glow, plume.
lathe('bell', [(0.55, -1.6), (0.42, -1.9), (0.32, -2.1), (0.5, -2.6), (0.85, -3.2), (1.05, -3.55), (1.08, -3.58)], M_BELL, 96, SHIP)
lathe('throat', [(0.0, -2.05), (0.3, -2.1)], M_THROAT, 32, SHIP)
# No visible plume: a vacuum exhaust is near-invisible; the throat glow carries it.

# Solar wings (±X), each three hinged panels on a yoke.
for side in (-1, 1):
    wing = link_obj(bpy.data.objects.new(f'wing{side}', None), SHIP)
    wing.location = (side * 1.3, -0.4, 0)
    wing.rotation_euler = (math.radians(12 * side), 0, 0)
    box(f'yoke{side}', (1.1, 0.06, 0.06), (side * 0.55, 0, 0), M_ALU, wing, bevel=0.005)
    for k in range(3):
        x = side * (1.2 + 1.72 * k + 0.85)
        pnl = box(f'panel{side}{k}', (1.68, 2.4, 0.035), (x, 0, 0), M_CELL, wing, bevel=0.004)
        box(f'panel_back{side}{k}', (1.68, 2.4, 0.01), (x, 0, -0.022), M_MLI_SILVER, wing, bevel=0)
        for e in (-1, 1):
            box(f'frame{side}{k}{e}', (1.7, 0.04, 0.05), (x, e * 1.2, 0), M_ALU, wing, bevel=0.004)

# ----------------------------------------------------------------------------- world, planet, sun, moon
R = 3000.0
planet = bpy.data.objects.new('planet', None)
bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=256, v_segments=128, radius=R)
me = bpy.data.meshes.new('planet'); bm.to_mesh(me); bm.free(); me.shade_smooth(); me.materials.append(M_PLANET)
planet = link_obj(bpy.data.objects.new('planet', me))
bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=256, v_segments=128, radius=R * 1.012)
me = bpy.data.meshes.new('atmo'); bm.to_mesh(me); bm.free(); me.shade_smooth(); me.materials.append(M_ATMO)
atmo = link_obj(bpy.data.objects.new('atmosphere', me))
# Dust clouds: a thin shell drifting a little faster than the ground, for parallax.
M_CLOUD, n, l, p = mat('dust_clouds'); setp(p, Base_Color=lin('d8c0a0'), Roughness=0.95)
cn = noise(n, 26.0, 8, 0.6, 1.2, n.new('ShaderNodeTexCoord').outputs['Generated'], l)
cm = n.new('ShaderNodeMapRange'); cm.inputs['From Min'].default_value = 0.52; cm.inputs['From Max'].default_value = 0.68
cm.inputs['To Max'].default_value = 0.8; l.new(cn.outputs['Fac'], cm.inputs['Value']); l.new(cm.outputs['Result'], p.inputs['Alpha'])
bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=256, v_segments=128, radius=R * 1.004)
me = bpy.data.meshes.new('clouds'); bm.to_mesh(me); bm.free(); me.shade_smooth(); me.materials.append(M_CLOUD)
clouds = link_obj(bpy.data.objects.new('clouds', me))
atmo.visible_shadow = False

# A small pale moon: the destination.
bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=96, v_segments=48, radius=140.0)
M_MOON, n, l, p = mat('moon'); setp(p, Base_Color=lin('8d8a86'), Roughness=0.95)
cv = n.new('ShaderNodeTexVoronoi'); cv.inputs['Scale'].default_value = 6
b = bump(n, l, cv.outputs['Distance'], 0.6, 0.5); l.new(b.outputs['Normal'], p.inputs['Normal'])
me = bpy.data.meshes.new('moon'); bm.to_mesh(me); bm.free(); me.shade_smooth(); me.materials.append(M_MOON)
moon = link_obj(bpy.data.objects.new('moon', me))

sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 4.5; sun.angle = math.radians(0.53); sun.color = (1.0, 0.97, 0.92)
so = link_obj(bpy.data.objects.new('sun', sun))
so.rotation_euler = (-SUN_DIR).to_track_quat('-Z', 'Y').to_euler()
# Planet-shine: faint warm bounce from below.
bounce = bpy.data.lights.new('planetshine', 'SUN'); bounce.energy = 0.12; bounce.color = (1.0, 0.6, 0.4); bounce.angle = math.radians(40)
bo = link_obj(bpy.data.objects.new('planetshine', bounce))
bo.rotation_euler = Vector((0, 0, 1)).to_track_quat('-Z', 'Y').to_euler()

world = bpy.data.worlds.new('space'); world.use_nodes = True
n, l = world.node_tree.nodes, world.node_tree.links
bg = n['Background']; bg.inputs['Color'].default_value = (0, 0, 0, 1)
tc = n.new('ShaderNodeTexCoord')
vs = n.new('ShaderNodeTexVoronoi'); vs.inputs['Scale'].default_value = 420; vs.inputs['Randomness'].default_value = 1
l.new(tc.outputs['Generated'], vs.inputs['Vector'])
thr = n.new('ShaderNodeMath'); thr.operation = 'LESS_THAN'; thr.inputs[1].default_value = 0.035
l.new(vs.outputs['Distance'], thr.inputs[0])
sep = n.new('ShaderNodeSeparateColor'); l.new(vs.outputs['Color'], sep.inputs['Color'])
pw = n.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = 6.0; l.new(sep.outputs['Red'], pw.inputs[0])
m1 = n.new('ShaderNodeMath'); m1.operation = 'MULTIPLY'; l.new(thr.outputs[0], m1.inputs[0]); l.new(pw.outputs[0], m1.inputs[1])
m2 = n.new('ShaderNodeMath'); m2.operation = 'MULTIPLY'; m2.inputs[1].default_value = 40.0; l.new(m1.outputs[0], m2.inputs[0])
l.new(m2.outputs[0], bg.inputs['Strength']); bg.inputs['Color'].default_value = (0.9, 0.93, 1.0, 1)
scene.world = world


# ----------------------------------------------------------------------------- compositions
def camera(name, loc, target, lens, fstop=None, focus=None):
    cd = bpy.data.cameras.new(name); cd.lens = lens; cd.sensor_width = 36; cd.clip_start = 0.05; cd.clip_end = 20000
    if fstop:
        cd.dof.use_dof = True; cd.dof.aperture_fstop = fstop; cd.dof.focus_distance = focus
    ob = link_obj(bpy.data.objects.new(name, cd))
    ob.location = Vector(loc)
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return ob


# Cameras are given in the ship's own frame (Y forward); sun as a world direction towards the sun.
SHOTS = {
    # Three-quarter view from above-front, the copper world's limb sweeping below, sun over the shoulder.
    'orbit': dict(ship=((0, 0, R + 260), (math.radians(-12), 0, math.radians(30))), sun=(-0.55, -0.35, 0.75),
                  moon=(-1800, 3800, R + 900), cam=((-9.0, 12.5, 4.5), (0.0, 0.0, -1.0), 35)),
    # The chosen composition (D1 mirrored so the dish faces the moon, right of frame).
    'hero': dict(ship=((0, 0, R + 260), (math.radians(-12), 0, math.radians(-30))), sun=(0.05, 0.65, 0.75),
                 moon=None, cam=((13.5, 18.5, 9.5), (0.0, 0.0, -1.2), 35)),
    # From behind and below: engine lit, ship heading for the moon.
    'departure': dict(ship=((0, 0, R + 420), (math.radians(8), 0, math.radians(-12))), sun=(0.55, -0.55, 0.6),
                      moon=(700, 4200, R + 900), cam=((4.5, -10.5, -2.6), (0.0, 2.0, 0.3), 30)),
    # Close on a service module and its label.
    'closeup': dict(ship=((0, 0, R + 300), (math.radians(-6), 0, math.radians(-20))), sun=(-0.3, 0.45, 0.85),
                    moon=(-900, 2900, R + 650), cam=((-1.2, 5.2, 4.4), (0.0, 0.5, 1.0), 50, 5.6, None)),
}
cams = {}
for name, s_ in SHOTS.items():
    cd = bpy.data.cameras.new(name); cd.lens = s_['cam'][2]; cd.sensor_width = 36; cd.clip_start = 0.05; cd.clip_end = 20000
    if len(s_['cam']) > 3:
        cd.dof.use_dof = True; cd.dof.aperture_fstop = s_['cam'][3]
    cams[name] = link_obj(bpy.data.objects.new(f'cam_{name}', cd))


def place(name):
    s_ = SHOTS[name]
    SHIP.location = Vector(s_['ship'][0]); SHIP.rotation_euler = s_['ship'][1]
    if s_['moon']:
        moon.location = Vector(s_['moon'])
    bpy.context.view_layer.update()
    mw = SHIP.matrix_world
    c = cams[name]; loc = mw @ Vector(s_['cam'][0]); tgt = mw @ Vector(s_['cam'][1])
    c.location = loc
    c.rotation_euler = (tgt - loc).to_track_quat('-Z', 'Y').to_euler()
    c.data.dof.focus_distance = (tgt - loc).length
    sd = Vector(s_['sun']).normalized()
    so.rotation_euler = (-sd).to_track_quat('-Z', 'Y').to_euler()
    ATMO_SUN.inputs[1].default_value = sd
    scene.camera = c
    bpy.context.view_layer.update()


# ----------------------------------------------------------------------------- render
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'OPTIX'
prefs.get_devices()
optix = [d.id for d in prefs.devices if d.type == 'OPTIX']  # compare ids: the RNA wrappers are new objects
for d in prefs.devices:
    d.use = d.type == 'OPTIX' and (args.gpu is None or d.id == optix[args.gpu])
print('render devices:', [d.name for d in prefs.devices if d.use], flush=True)
cy = scene.cycles
cy.device = 'GPU'
cy.samples = args.samples
cy.use_adaptive_sampling = True
cy.use_denoising = True
cy.denoiser = 'OPTIX'  # on the GPU; OIDN runs on the CPU here
scene.render.use_persistent_data = True  # keep the scene and BVH between frames
cy.max_bounces = 8
cy.volume_bounces = 1
cy.caustics_reflective = cy.caustics_refractive = False
cy.sample_clamp_indirect = 6.0
w, h = (int(x) for x in args.res.split('x'))
scene.render.resolution_x, scene.render.resolution_y = w, h
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'AgX'
for look in ('AgX - Medium High Contrast', 'AgX - Punchy', 'None'):
    try:
        scene.view_settings.look = look
        break
    except TypeError:
        continue
scene.view_settings.exposure = -0.4
try:
    scene.use_nodes = True
    tree = scene.node_tree
    for x in list(tree.nodes):
        tree.nodes.remove(x)
    rl = tree.nodes.new('CompositorNodeRLayers'); comp = tree.nodes.new('CompositorNodeComposite')
    gl = tree.nodes.new('CompositorNodeGlare')
    for attr, val in (('glare_type', 'FOG_GLOW'), ('quality', 'HIGH'), ('threshold', 1.0), ('size', 8), ('mix', -0.5)):
        if hasattr(gl, attr):
            try:
                setattr(gl, attr, val)
            except (TypeError, ValueError):
                pass
    for key, val in (('Threshold', 1.0), ('Strength', 0.5), ('Size', 0.7)):
        if key in gl.inputs:
            try:
                gl.inputs[key].default_value = val
            except (TypeError, ValueError):
                pass
    tree.links.new(rl.outputs['Image'], gl.inputs['Image']); tree.links.new(gl.outputs['Image'], comp.inputs['Image'])
except Exception as e:
    print('compositor skipped:', e)

FRAMINGS = {
    # shift_x moves the ship left of centre in the wide frame; moon = (screen x, screen y) with y up, 0..1.
    'wide': dict(shift=0.15, shift_y=0.0, lens=32, moon=(0.8, 0.72)),
    'square': dict(shift=0.02, shift_y=0.09, lens=66, moon=(0.78, 0.86)),
    # The homepage hero (no moon): 16:9 for desktop, 4:5 for phones, the ship near the centre.
    'hero': dict(shift=-0.03, shift_y=0.05, lens=38, moon=None),
    'tall': dict(shift=-0.05, shift_y=0.03, lens=44, moon=None),
}


def screen_point(cam, sx, sy, dist):
    """World point at distance `dist` through screen position (sx, sy), y up."""
    tr, br, bl, tl = cam.data.view_frame(scene=scene)  # camera-space corners at depth -1 (scaled)
    p = bl + (br - bl) * sx + (tl - bl) * sy
    return cam.matrix_world @ (p * (dist / -p.z))


def hotspots(cam):
    from bpy_extras.object_utils import world_to_camera_view
    pts = {}
    mw = SHIP.matrix_world
    named = {f'mod_{lab}': mw @ (Matrix.Rotation(math.radians(ang), 4, 'Y') @ Vector((0, 0.2, APO + 0.55))) for lab, ang in MODULES}
    named.update(ship=mw @ Vector((0, 0, 0)), dish=mw @ Vector((0, 2.8, 0)), engine=mw @ Vector((0, -3.0, 0)), moon=moon.location.copy(),
                 beacon=beacon.matrix_world.translation.copy())
    cam_pos = cam.matrix_world.translation
    for k, v in named.items():
        c = world_to_camera_view(scene, cam, v)
        entry = dict(x=round(c.x, 4), y=round(1 - c.y, 4))
        if k.startswith('mod_'):
            lab = k[4:]; ang = dict(MODULES)[lab]
            nrm = (mw.to_3x3() @ (Matrix.Rotation(math.radians(ang), 3, 'Y') @ Vector((0, 0, 1)))).normalized()
            entry['facing'] = round(nrm.dot((cam_pos - v).normalized()), 3)
        pts[k] = entry
    return pts


if args.anim:
    import json
    fr = FRAMINGS[args.anim]
    place('hero')
    cam = scene.camera
    cam.data.lens = fr['lens']; cam.data.shift_x = fr['shift']; cam.data.shift_y = fr['shift_y']
    scene.view_settings.exposure = 0.0
    bpy.context.view_layer.update()
    if fr['moon']:
        moon.location = screen_point(cam, *fr['moon'], 7000.0)
    else:
        moon.hide_render = True
    bpy.context.view_layer.update()
    with open(os.path.join(args.out, f'hotspots-{args.anim}.json'), 'w') as fh:
        json.dump(dict(width=w, height=h, frames=args.frames, points=hotspots(cam)), fh, indent=1)
    # Loop: the camera is fixed (so the HTML overlay stays aligned). The ship's roll and the beacon are
    # whole-period sines of the frame; the planet and clouds turn steadily, and the extra --xfade frames
    # are crossfaded over the head of the loop at encode time, which makes that seam invisible too.
    N, total = args.frames, args.frames + args.xfade
    ship_rot = SHIP.rotation_euler.copy()
    emit = M_BEACON.node_tree.nodes['Principled BSDF'].inputs['Emission Strength']
    scene.frame_start, scene.frame_end = 1, total
    for f in range(1, total + 1):
        t = 2 * math.pi * (f - 1) / N
        SHIP.rotation_euler = (ship_rot.x + math.radians(0.9) * math.sin(t + 1.0), ship_rot.y + math.radians(3.0) * math.sin(t), ship_rot.z + math.radians(0.6) * math.sin(t + 2.0))
        SHIP.keyframe_insert('rotation_euler', frame=f)
        planet.rotation_euler = (0, 0, math.radians(6.0) * (f - 1) / N)
        planet.keyframe_insert('rotation_euler', frame=f)
        clouds.rotation_euler = (0, 0, math.radians(8.5) * (f - 1) / N)
        clouds.keyframe_insert('rotation_euler', frame=f)
        ph = ((f - 1) % (N // 2)) / (N // 2)  # two blinks per loop
        emit.default_value = 40.0 * math.exp(-((ph - 0.05) / 0.02) ** 2)
        emit.id_data.keyframe_insert(emit.path_from_id('default_value'), frame=f)
    for ob in (SHIP, planet, clouds):
        for fc in ob.animation_data.action.fcurves:
            for kp in fc.keyframe_points:
                kp.interpolation = 'LINEAR'
    for f in range(args.start, total + 1):
        if (f - 1) % args.step != args.offset:
            continue
        scene.render.filepath = os.path.join(args.out, f'{args.anim}_{f:04d}.png')
        if os.path.exists(scene.render.filepath):  # resume
            continue
        scene.frame_set(f)
        bpy.ops.render.render(write_still=True)
        print('frame', f, flush=True)
    sys.exit(0)

for name in args.shots.split(','):
    place(name)
    scene.render.filepath = os.path.join(args.out, f'{name}.png')
    bpy.ops.render.render(write_still=True)
    print('rendered', name)
