"""FundFacts: four ridges, each one a fund's real five-year price line. python mountains.py mode=still|matte|seq [k=0.5]"""
from kit import *
import json

FUNDS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../public/funds.json"), encoding="utf8"))
mode = ARGS.get("mode", "still")
tall = ARGS.get("tall") == "1"
s = fresh(*((900, 1500) if tall else (1920, 1080)), 96, look="AgX - Medium High Contrast")
s.cycles.max_bounces = 3

NX, NY = (1900, 460) if mode != "draft" else (1500, 380)


def value_noise(x, y, seed):
    r = np.random.default_rng(seed)
    g = r.random((512, 512))
    xi, yi = np.floor(x).astype(int), np.floor(y).astype(int)
    u, v = x - xi, y - yi
    u, v = u * u * u * (u * (u * 6 - 15) + 10), v * v * v * (v * (v * 6 - 15) + 10)
    a, b, c, d = g[xi % 512, yi % 512], g[(xi + 1) % 512, yi % 512], g[xi % 512, (yi + 1) % 512], g[(xi + 1) % 512, (yi + 1) % 512]
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v


def ridged(x, y, octaves, seed, gain=0.5):
    out, amp, w = 0, 1.0, 1.0
    for o in range(octaves):
        n = 1 - np.abs(value_noise(x, y, seed + o) * 2 - 1)
        n = n * n * w
        w = np.clip(n * 1.8, 0, 1)
        out = out + n * amp
        x, y, amp = x * 2.03 + 7.1, y * 2.03 + 3.7, amp * gain
    return out


CAM = (0.0, 0.0, 0.0)
# fund, distance, lowest and highest point of the price line as height over distance
RANGES = [(1, 9.0, -0.34, -0.13), (0, 17.0, -0.20, 0.03), (6, 30.0, -0.07, 0.16), (8, 54.0, 0.06, 0.30)]
if tall:
    RANGES = [(1, 9.0, -0.46, -0.27), (0, 17.0, -0.30, -0.09), (6, 30.0, -0.15, 0.06), (8, 54.0, 0.0, 0.22)]
WIDE = 0.36 if tall else 0.62
crests, parts = [], []
for rank, (f, d, lo, hi) in enumerate(RANGES):
    nav = np.array(FUNDS[f]["nav"], float)
    nav = (nav - nav.min()) / (nav.max() - nav.min())
    z0, amp = lo * d, (hi - lo) * d
    span = WIDE * d * 0.93
    xs = np.linspace(-WIDE * d * 1.25, WIDE * d * 1.25, NX)
    mx = np.linspace(-span, span, 60)
    h = np.interp(xs, mx, nav, left=nav[0], right=nav[-1])
    # Beyond the first and last month the ground just falls away.
    h = h - 0.7 * np.clip((np.abs(xs) - span) / (0.3 * d), 0, 1) ** 1.2
    crest = z0 + amp * h
    t = np.linspace(-1, 1, NY)
    run = np.sign(t) * np.abs(t) ** 1.6 * np.where(t < 0, 0.62, 0.25) * d
    X, R = np.meshgrid(xs, run, indexing="ij")
    bend = 0.05 * d * np.sin(xs / d * 6 + rank * 2.1) + 0.02 * d * np.sin(xs / d * 17 + rank)
    u, v, away = X / amp, R / amp, np.abs(R) / amp
    spurs = ridged(u * 1.7 + v * 0.35, v * 0.62 + rank * 9, 7, 100 + rank * 20, 0.5)
    small = ridged(u * 6.5, v * 4.2, 5, 300 + rank * 20, 0.5)
    big = value_noise(u * 0.9 + 5, v * 0.7 + 3, 400 + rank)
    grow = np.clip(away / 0.55, 0, 1)
    slope = 0.80 * away ** 0.9
    Z = crest[:, None] + amp * (-slope + grow * ((spurs - 1.05) * 0.62 + (big - 0.5) * 0.35) + np.clip(away / 0.1, 0.12, 1) * (small - 0.9) * 0.06)
    V = np.stack([X, d + bend[:, None] + R, Z], -1).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(NX - 1), np.arange(NY - 1), indexing="ij")
    F = np.stack([i * NY + j, (i + 1) * NY + j, (i + 1) * NY + j + 1, i * NY + j + 1], -1).reshape(-1, 4)
    parts.append((V, F, np.clip((crest[:, None] - Z) / amp, 0, 3).ravel()))
    crests.append((f, mx, z0 + amp * nav, d + np.interp(mx, xs, bend)))

m = mat("land", rough=0.75)
geo = node(m, "ShaderNodeNewGeometry")
sep = node(m, "ShaderNodeSeparateXYZ")
link(m, geo.outputs["Normal"], sep.inputs[0])
nz = node(m, "ShaderNodeTexNoise")
nz.inputs["Scale"].default_value = 1.6
nz.inputs["Detail"].default_value = 10
link(m, geo.outputs["Position"], nz.inputs["Vector"])
add = node(m, "ShaderNodeMath", operation="MULTIPLY_ADD")
link(m, nz.outputs[0], add.inputs[0])
add.inputs[1].default_value = 0.42
link(m, sep.outputs[2], add.inputs[2])
snow = ramp(m, add.outputs[0], [(0.50, "#000000"), (0.62, "#ffffff")])
rock = ramp(m, nz.outputs[0], [(0.3, "#23211f"), (0.7, "#5a4d42")])
mix = node(m, "ShaderNodeMix", data_type="RGBA")
link(m, snow.outputs[0], mix.inputs[0])
link(m, rock.outputs[0], mix.inputs[6])
mix.inputs[7].default_value = (0.86, 0.9, 0.97, 1)
link(m, mix.outputs[2], bsdf(m).inputs["Base Color"])
b2 = node(m, "ShaderNodeTexNoise")
b2.inputs["Scale"].default_value = 26
b2.inputs["Detail"].default_value = 8
link(m, geo.outputs["Position"], b2.inputs["Vector"])
bp = node(m, "ShaderNodeBump")
bp.inputs["Strength"].default_value = 0.35
bp.inputs["Distance"].default_value = 0.03
link(m, b2.outputs[0], bp.inputs["Height"])
link(m, bp.outputs[0], bsdf(m).inputs["Normal"])
# Haze: far ridges and low valleys fade into the colour of the air.
out = m.node_tree.nodes["Material Output"]
air = node(m, "ShaderNodeEmission")
cam = node(m, "ShaderNodeCameraData")
pos = node(m, "ShaderNodeSeparateXYZ")
inc = node(m, "ShaderNodeVectorMath", operation="NORMALIZE")
link(m, geo.outputs["Position"], inc.inputs[0])
link(m, inc.outputs[0], pos.inputs[0])
far = node(m, "ShaderNodeMapRange")
far.inputs["From Min"].default_value, far.inputs["From Max"].default_value = 6.0, 64.0
far.inputs["To Min"].default_value, far.inputs["To Max"].default_value = 0.0, 0.62
link(m, cam.outputs["View Distance"], far.inputs["Value"])
low = node(m, "ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
deep_in = node(m, "ShaderNodeAttribute", attribute_name="deep")
low.inputs["From Min"].default_value, low.inputs["From Max"].default_value = 0.10, 0.85
low.inputs["To Min"].default_value, low.inputs["To Max"].default_value = 0.0, 0.97
link(m, deep_in.outputs["Fac"], low.inputs["Value"])
mx2 = node(m, "ShaderNodeMath", operation="ADD")
mx2.use_clamp = True
link(m, far.outputs[0], mx2.inputs[0])
link(m, low.outputs[0], mx2.inputs[1])
mixs = node(m, "ShaderNodeMixShader")
link(m, mx2.outputs[0], mixs.inputs[0])
link(m, bsdf(m).outputs[0], mixs.inputs[1])
link(m, air.outputs[0], mixs.inputs[2])
link(m, mixs.outputs[0], out.inputs["Surface"])
lands = []
for k, (v, f, deep) in enumerate(parts):
    o = mesh(f"land{k}", v, f, m)
    at = o.data.attributes.new("deep", "FLOAT", "POINT")
    at.data.foreach_set("value", deep.astype(np.float32))
    lands.append(o)

c = camera(CAM, (0, 10, 0.35 if not tall else 0.9), 30 if not tall else 38)

# Sky: a gradient by height, changing with the time of day, plus stars at night.
w = s.world
nt = w.node_tree
tc = nt.nodes.new("ShaderNodeTexCoord")
sp = nt.nodes.new("ShaderNodeSeparateXYZ")
nt.links.new(tc.outputs["Generated"], sp.inputs[0])
sky = nt.nodes.new("ShaderNodeValToRGB")
nt.links.new(sp.outputs[2], sky.inputs[0])
for _ in range(2):
    sky.color_ramp.elements.new(0.5)
bg = nt.nodes["Background"]
nt.links.new(sky.outputs[0], bg.inputs[0])

sun = bpy.data.lights.new("sun", "SUN")
sun.angle = math.radians(1.2)
so = bpy.data.objects.new("sun", sun)
bpy.context.collection.objects.link(so)

# time: (sky at horizon, low, mid, top), haze, sun colour, sun power, elevation, azimuth (0 = right, 90 = behind the range), world strength
KEYS = [
    (0.00, ["#5a5596", "#3a3f86", "#1c2460", "#080b26"], "#3d427f", "#a9b8ff", 0.8, 30, 150, 0.7),
    (0.30, ["#ffb07a", "#ee7d86", "#6a5aa8", "#1c2560"], "#b56f8f", "#ff8a5c", 3.0, 4, 14, 0.85),
    (0.60, ["#ffe3ad", "#ffc08c", "#a7a9dc", "#3d64b8"], "#f3b99a", "#ffb36b", 8.0, 13, 14, 0.9),
    (1.00, ["#f3f8fd", "#c4e2f8", "#69b1ee", "#1f6cc4"], "#cfe3f4", "#fff0d6", 7.0, 34, 18, 0.9),
]


def blend(t):
    for a, b in zip(KEYS, KEYS[1:]):
        if t <= b[0]:
            k = (t - a[0]) / (b[0] - a[0])
            mixc = lambda p, q: tuple(x + (y - x) * k for x, y in zip(rgb(p), rgb(q)))
            return ([mixc(p, q) for p, q in zip(a[1], b[1])], mixc(a[2], b[2]), mixc(a[3], b[3]), *[x + (y - x) * k for x, y in zip(a[4:], b[4:])])


def set_time(t):
    skyc, haze, sc, power, elev, azim, amb = blend(t)
    for e, p, col in zip(sky.color_ramp.elements, (0.0, 0.10, 0.27, 0.62), skyc):
        e.position = p
        e.color = (*col, 1)
    bg.inputs[1].default_value = amb
    air.inputs[0].default_value = (*haze, 1)
    air.inputs[1].default_value = 1.0
    sun.color, sun.energy = sc, power
    el, az = math.radians(elev), math.radians(azim)
    d = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)))
    so.rotation_euler = d.to_track_quat("Z", "Y").to_euler()


name = "fund-tall" if tall else "fund"
lines = []
for f, mx, cz, cy in crests:
    pts = project([(x, y, z) for x, y, z in zip(mx, cy, cz)])
    lines.append({"code": FUNDS[f]["code"], "at": [[round(p[0], 4), round(p[1], 4)] for p in pts]})
json.dump(lines, open(os.path.join(OUT, name + "-lines.json"), "w"))
if mode in ("still", "draft"):
    for t in [float(x) for x in ARGS.get("t", "0,0.35,0.6,1").split(",")]:
        set_time(t)
        render(f"{name}-{int(t * 100):03d}.png")
elif mode == "matte":
    # What stands in front of the big word: the first ridges only.
    keep = int(ARGS.get("rows", 3))
    white = mat("w", "#fff", emit="#ffffff", power=1)
    for k, one in enumerate(lands):
        one.hide_render = k >= keep
        one.data.materials[0] = white
    s.render.film_transparent = True
    s.render.image_settings.color_mode = "RGBA"
    render(f"{name}-matte.png")
else:
    n = int(ARGS.get("n", 48))
    for q in range(int(ARGS.get("from", 0)), n):
        set_time(q / (n - 1))
        render(f"{name}/{q:03d}.png")
