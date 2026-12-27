"""Esculpe as peças dos personagens e grava public/characters.glb.

    blender -b --python tools/characters.py

Cada peça é uma malha sem cor: o jogo pinta pele, cabelo e estampa (src/scene/People.tsx).
Eixos do jogo: +x lado, +y cima, +z frente. Peças da cabeça têm origem no centro dela;
as do corpo, no assento; as mãos, no canto da carta que seguram.
"""
import os
import bpy
import numpy as np
import openvdb

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'characters.glb')


DETAIL = 0.75  # fração dos triângulos pedidos em cada peça


# ---------- volumes: distância negativa = dentro ----------
class Space:
    def __init__(self, lo, hi, h):
        self.lo, self.h = np.array(lo, float), h
        axes = [np.arange(a, b, h, dtype=np.float32) for a, b in zip(lo, hi)]
        self.x, self.y, self.z = np.meshgrid(*axes, indexing='ij', sparse=True)
        self.ax = np.abs(self.x)  # simetria: esculpe só o lado +x

    def ball(self, c, r, side=False):
        r = (r,) * 3 if np.isscalar(r) else r
        p = [(self.ax if side else self.x) - c[0], self.y - c[1], self.z - c[2]]
        k0 = np.sqrt(sum((q / s) ** 2 for q, s in zip(p, r)))
        k1 = np.sqrt(sum((q / s**2) ** 2 for q, s in zip(p, r))) + 1e-6
        return k0 * (k0 - 1) / k1

    def limb(self, a, b, r, r2=None, side=False):
        a, b = np.array(a, float), np.array(b, float)
        d = b - a
        p = [(self.ax if side else self.x) - a[0], self.y - a[1], self.z - a[2]]
        t = np.clip(sum(q * e for q, e in zip(p, d)) / (d @ d), 0, 1)
        return np.sqrt(sum((q - t * e) ** 2 for q, e in zip(p, d))) - (r + ((r if r2 is None else r2) - r) * t)

    def box(self, c, half, r, side=False):
        q = [np.abs(v - m) - s + r for v, m, s in zip((self.ax if side else self.x, self.y, self.z), c, half)]
        return np.sqrt(sum(np.maximum(v, 0) ** 2 for v in q)) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r

    def plane(self, point, normal, side=False):
        n = np.array(normal, float) / np.linalg.norm(normal)
        return (self.ax if side else self.x) * n[0] + self.y * n[1] + self.z * n[2] - np.dot(point, n)


def join(k, *ds):
    out = ds[0]
    for d in ds[1:]:
        t = np.maximum(k - np.abs(out - d), 0) / k
        out = np.minimum(out, d) - t * t * k / 4
    return out


def cut(k, a, b):
    """Interseção suave; use -b para subtrair b."""
    return -join(k, -a, -b)


def step(v, a, b):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bump(v, c, w):
    return np.exp(-(((v - c) / w) ** 2))


# ---------- volume -> malha ----------
def mesh(name, space, d, faces):
    d = np.clip(np.broadcast_to(d, np.broadcast_shapes(d.shape, space.x.shape, space.y.shape, space.z.shape)), -4 * space.h, 4 * space.h)
    grid = openvdb.FloatGrid(4 * space.h)
    grid.copyFromArray(np.ascontiguousarray(d, np.float32))
    points, quads = grid.convertToQuads(0.0)
    assert len(quads), f'{name}: volume vazio'
    points = points * space.h + space.lo
    a, b, c, e = (points[quads[:, i]] for i in range(4))
    if np.einsum('ij,ij->i', a, np.cross(b, c)).sum() + np.einsum('ij,ij->i', a, np.cross(c, e)).sum() < 0:
        quads = quads[:, ::-1]
    data = bpy.data.meshes.new(name)
    data.from_pydata(points.tolist(), [], quads.tolist())
    data.shade_smooth()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    relax = obj.modifiers.new('relax', 'SMOOTH')
    relax.factor, relax.iterations = 0.5, 2
    less = obj.modifiers.new('less', 'DECIMATE')
    less.ratio = min(1, DETAIL * faces / (2 * len(quads)))
    print(f'PART {name}: {2 * len(quads)} -> {faces}')


# ---------- cabeça ----------
HEAD = Space((-0.21, -0.25, -0.22), (0.2115, 0.25, 0.235), 0.003)  # x simétrico
s = HEAD
ANGLE = np.arctan2(s.ax, s.z)  # 0 = rosto, pi = nuca
CRANIUM = s.ball((0, 0.04, -0.012), (0.122, 0.128, 0.142))


def blur(d, sigma):
    n = int(np.ceil(2.5 * sigma / s.h))
    k = np.exp(-0.5 * (np.arange(-n, n + 1) * s.h / sigma) ** 2)
    for axis in range(3):
        pad = [(n, n) if i == axis else (0, 0) for i in range(3)]
        e = np.pad(d, pad, mode='edge')
        d = sum(w * np.take(e, range(i, i + d.shape[axis]), axis) for i, w in enumerate(k / k.sum()))
    return d.astype(np.float32)


BAND = 24  # voxels com distância exata: mais que o cabelo mais grosso


def head(woman):
    """Cabeça gerada no Tripo Studio (tools/head.npz), ajustada às medidas do jogo."""
    w = float(woman)
    src = np.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'head.npz'))
    v = src['v'] * (0.404, 0.374, 0.374) + (0, -0.019, 0.03)
    x, y, z = v.T
    near = np.exp(-((np.hypot(x, y + 0.02) / 0.05) ** 4)) * step(z, 0.115, 0.14)  # nariz
    v += near[:, None] * (0.2 + 0.24 * w) * (np.array([0, -0.022, 0.118]) - v)
    ear = step(np.abs(x), 0.106, 0.122) * step(-np.abs(y + 0.02), -0.075, -0.06)
    v += (ear * (0.22 + 0.2 * w))[:, None] * (np.stack([np.sign(x) * 0.108, 0 * y - 0.012, 0 * z - 0.014], 1) - v)
    v[:, 0] *= 1 - w * 0.11 * step(-y, 0.02, 0.16)
    v[:, 1] += w * 0.012 * step(-y, 0.09, 0.17)
    grid = openvdb.FloatGrid.createLevelSetFromPolygons((v - s.lo) / s.h, triangles=src['f'], halfWidth=BAND)
    d = np.full((s.x.shape[0], s.y.shape[1], s.z.shape[2]), BAND, np.float32)
    grid.copyToArray(d)
    d *= s.h
    half = d.shape[0] // 2
    d[:half] = d[: half : -1]  # o lado visto na referência vale para os dois
    # o jogo desenha olhos, sobrancelhas e boca: aqui eles viram superfície lisa
    soft, softer = blur(d, 0.005), blur(d, 0.011)
    front = step(s.z, 0.03, 0.06)
    brow = np.exp(-(((s.ax - 0.056) / 0.046) ** 4) - ((s.y - 0.066) / 0.026) ** 4) * front
    mouth = np.exp(-((s.ax / 0.066) ** 4) - ((s.y + 0.076) / 0.02) ** 4) * front
    eyes = np.exp(-(((s.ax - 0.054) / 0.032) ** 4) - ((s.y - 0.016) / 0.022) ** 4) * front
    seam = np.exp(-((s.x / 0.008) ** 2))
    d = d + (soft - d) * np.maximum(np.maximum(eyes, seam), w * step(s.y, 0.02, 0.05))
    d = d + (softer - d) * np.maximum(brow, mouth * 0.85)
    # o pescoço é do corpo
    neck = np.maximum(np.sqrt(s.x**2 + (s.z + 0.012) ** 2) - 0.056, s.y + 0.108)
    neck = np.minimum(neck, np.maximum(s.y + 0.1, s.z + 0.012))
    return cut(0.012, d, -neck)


MAN, WOMAN = head(False), head(True)
mesh('head_man', s, MAN, 9000)
mesh('head_woman', s, WOMAN, 9000)
print('NOSE', [round(float(np.nonzero((q < 0).any(axis=(0, 1)))[0].max() * s.h + s.lo[2]), 3) for q in (MAN, WOMAN)])


def line(points):
    """Altura da linha do cabelo conforme o ângulo desde o rosto."""
    return np.interp(ANGLE, *zip(*points)).astype(np.float32)


# cabelo cobre os dois rostos: cresce a partir da união deles, sem nariz nem orelhas
SCALP = np.minimum(join(0.05, CRANIUM, s.ball((0, -0.062, 0.018), (0.1, 0.115, 0.104))), cut(0.01, blur(np.minimum(MAN, WOMAN), 0.005), np.maximum(s.ax - 0.114, s.z - 0.125)))
COMB = np.arctan2(s.x, s.y + 0.03)  # mechas da testa para a nuca
FALL = np.arctan2(s.x, s.z)  # mechas que caem


def strands(phase, n, wave=0.0):
    p = phase * n + wave
    return 0.0085 * np.sqrt(np.abs(np.sin(p))) + 0.002 * np.sin(2.7 * p + 1) - 0.003


def grown(edge, thick, lines, soft=0.012):
    inside = step(s.y - line(edge), -soft, soft)
    return SCALP - (thick + lines) * inside + 0.05 * (1 - inside)  # fora da linha, some dentro da cabeça


wave = 6 * s.z + 0.6 * np.sin(18 * s.z)
SIDE = [(1.18, -0.02), (1.4, -0.02), (1.58, 0.052), (1.88, 0.02), (2.05, -0.07), (3.2, -0.1)]
swept = grown([(0, 0.128), (0.5, 0.13), (0.8, 0.105), (1.02, 0.06), *SIDE], 0.013 + 0.01 * step(ANGLE, 0.9, 2) + 0.006 * bump(ANGLE, 0.3, 0.5), strands(COMB, 11, wave))
mesh('hair_0_man', s, swept, 7000)
sides = grown([(0, 0.3), (1.2, 0.3), (1.28, 0.0), *SIDE[1:]], 0.017, strands(COMB, 11, wave))
mesh('hair_1', s, cut(0.02, sides, s.y - 0.082 + 0.02 * np.cos(ANGLE)), 6000)


def curls(top):
    rnd = np.random.default_rng(4)
    d = SCALP + 0.004 + 0.05 * (1 - step(s.y - line([(0, 0.12), (0.7, 0.1), (1.05, 0.03), (1.3, -0.05), (3.2, -0.11)]), -0.012, 0.012))
    n = 150
    for i in range(n):
        y = 1 - 1.72 * (i + 0.5) / n
        a = i * 2.39996
        r = np.sqrt(1 - y * y)
        x, z = np.cos(a) * r, np.sin(a) * r
        front = np.arctan2(abs(x), z)
        c = np.array([x * 0.137, y * 0.148 + 0.03, z * 0.152 - 0.016])
        if c[1] < np.interp(front, [0, 0.7, 1.05, 1.3, 3.2], [0.135, 0.12, 0.045, -0.05, -0.11]) or c[1] > top:
            continue
        size = 0.027 + rnd.random() * 0.012
        lo = np.maximum(((c - size - 0.02 - s.lo) / s.h).astype(int), 0)
        hi = ((c + size + 0.02 - s.lo) / s.h).astype(int)
        w = tuple(slice(p, q) for p, q in zip(lo, hi))
        px, py, pz = s.x[w[0]] - c[0], s.y[:, w[1]] - c[1], s.z[:, :, w[2]] - c[2]
        dist = np.sqrt(px**2 + py**2 + pz**2)
        # caracol: um sulco em espiral por cacho
        curl = 0.0022 * np.sin(np.arctan2(py, px * np.sign(z + 0.01)) + dist * 260 + i)
        d[w] = join(0.007, d[w], dist - size - curl)
    return d


mesh('hair_2', s, curls(1), 12000)
mesh('hair_2_hat', s, curls(0.075), 9000)

bun_line = [(0, 0.112), (0.7, 0.095), (1.05, 0.035), (1.18, 0.0), (1.4, 0.0), (1.58, 0.052), (1.88, 0.0), (3.2, -0.09)]
pulled = grown(bun_line, 0.016, strands(COMB, 10, wave))
mesh('hair_3', s, pulled, 7000)
KNOT = Space((-0.09, -0.09, -0.09), (0.09, 0.09, 0.09), 0.0025)
k = KNOT
twist = np.arctan2(k.y, k.x) * 3 + np.sqrt(k.x**2 + k.y**2 + k.z**2) * 60 + k.z * 40
mesh('bun', k, k.ball((0, 0, 0), (0.06, 0.056, 0.058)) - 0.0035 * np.abs(np.sin(twist)), 2500)

bob_line = [(0, 0.112), (0.6, 0.098), (0.95, 0.04), (1.12, -0.1), (1.3, -0.128), (3.2, -0.135)]
low = step(-s.y, -0.06, 0.09)
bob = grown(bob_line, 0.02 + 0.026 * low * step(ANGLE, 0.8, 1.3), strands(FALL, 9, 14 * s.y))
mesh('hair_4', s, bob, 8000)
long_line = [(0, 0.122), (0.5, 0.108), (0.9, 0.045), (1.12, -0.12), (1.3, -0.15), (3.2, -0.16)]
mane = s.ball((0, -0.12, -0.098), (0.135, 0.125, 0.06))
mane = join(0.04, mane, s.limb((0.12, -0.03, -0.03), (0.118, -0.19, 0.012), 0.03, 0.022, True))
mane = join(0.03, mane, s.ball((0.122, -0.01, -0.012), (0.04, 0.07, 0.05), True))  # por cima da orelha
long = join(0.03, grown(long_line, 0.018 + 0.012 * low, strands(FALL, 9, 9 * s.y)), mane - strands(FALL, 9, 9 * s.y))
mesh('hair_0_woman', s, long, 10000)

def surface(d, x, y, frm=0.4):
    """z da frente da superfície em (x, y)."""
    d = np.broadcast_to(d, (s.x.shape[0], s.y.shape[1], s.z.shape[2]))
    i, j = (int(round((v - o) / s.h)) for v, o in zip((x, y), s.lo))
    k = np.nonzero(d[i, j] < 0)[0]
    k = k[k * s.h + s.lo[2] < frm]
    return float(k.max() * s.h + s.lo[2])


# barba e bigode
beard_top = np.interp(ANGLE, [0, 0.3, 0.55, 0.85, 1.2, 1.42, 1.6], [-0.098, -0.092, -0.05, -0.034, -0.012, 0.02, 0.02]).astype(np.float32)
grow = step(beard_top - s.y, -0.008, 0.01) * step(1.62 - ANGLE, -0.02, 0.1)
beard = cut(0.01, blur(MAN, 0.004), s.ax - 0.114) - (0.015 + 0.012 * bump(ANGLE, 0, 0.6) + strands(FALL, 13, 10 * s.y)) * grow + 0.05 * (1 - grow)
mesh('beard', s, beard, 6000)
tip = [(x, y, surface(MAN, x, y) + 0.002) for x, y in ((0.009, -0.058), (0.036, -0.061), (0.064, -0.072))]
stache = join(0.012, s.limb(tip[0], tip[1], 0.0125, 0.0115, True), s.limb(tip[1], tip[2], 0.0115, 0.004, True))
mesh('mustache', s, stache - 0.0014 * np.sin(s.ax * 420 + s.y * 160), 2500)


# ---------- corpo ----------
BODY = Space((-0.38, -0.51, -0.24), (0.38, 0.57, 0.58), 0.005)
s = BODY
SHOULDER, SLEEVE, ELBOW = (0.16, 0.335, -0.004), (0.262, 0.19, 0.055), (0.283, 0.155, 0.075)
AROUND = np.arctan2(s.ax, s.z)


def trunk(woman):
    if woman:
        d = join(0.09, s.ball((0, 0.285, -0.012), (0.15, 0.13, 0.095)), s.ball((0, 0.12, 0), (0.135, 0.14, 0.108)), s.ball((0, -0.02, -0.005), (0.18, 0.11, 0.135)))
        d = join(0.04, d, s.ball((0.062, 0.235, 0.062), (0.058, 0.058, 0.05), True))
    else:
        d = join(0.09, s.ball((0, 0.28, -0.012), (0.17, 0.14, 0.102)), s.ball((0, 0.1, 0.018), (0.165, 0.15, 0.132)), s.ball((0, -0.02, -0.005), (0.168, 0.1, 0.13)))
    r = 0.044 if woman else 0.052
    d = join(0.05, d, s.limb((0.05, 0.375, -0.015), SHOULDER, r, side=True))
    return join(0.045, d, s.limb((0, 0.38, -0.012), (0, 0.55, 0.008), r + 0.002))


def arms(woman):
    r = 0.04 if woman else 0.043
    return join(0.02, s.limb(SHOULDER, (0.235, 0.232, 0.038), r + 0.004, r, True), s.limb((0.235, 0.232, 0.038), ELBOW, r, r - 0.006, True))


def folds(amount):
    return amount * (np.sin(s.y * 62 + 9 * s.ax) * bump(s.y, 0.05, 0.07) + 0.6 * np.sin(AROUND * 9 + s.y * 12) * step(-s.y, -0.12, 0.03))


def shirt(torso, name):
    sleeve = cut(0.006, s.limb(SHOULDER, np.array(SLEEVE) * 1.25 - np.array(SHOULDER) * 0.25, 0.062, 0.084, True), s.plane(SLEEVE, np.subtract(SLEEVE, SHOULDER), True))
    base = join(0.035, torso - 0.013, sleeve) - folds(0.0035)
    base -= 0.003 * step(0.015 - s.ax, -0.002, 0.002) * step(s.z, 0, 0.02)  # carcela
    pocket = np.maximum(np.abs(s.x - 0.085) - 0.034, np.abs(s.y - 0.245) - 0.038)
    base -= 0.004 * step(-pocket, -0.003, 0.003) * step(s.z, 0, 0.02)
    vee = cut(0.01, 0.285 + 1.75 * s.ax - s.y, -s.z)  # decote aberto
    body = cut(0.008, cut(0.008, base, s.y - 0.44), -vee)
    body = cut(0.012, body, -0.055 - s.y)
    # gola: aba em cone em volta do pescoço, com as pontas caindo na frente
    radius = np.sqrt((s.x / 1.06) ** 2 + (s.z + 0.006) ** 2)
    flap = np.abs(radius - (0.07 + (0.452 - s.y) * 0.72)) * 0.8 - 0.0055
    ends = 0.4 - 0.05 * bump(AROUND, 0.62, 0.26)
    flap = cut(0.005, cut(0.005, flap, s.y - 0.455), ends - s.y)
    flap = cut(0.006, flap, 0.36 - AROUND)
    mesh(name, s, body, 9000)
    mesh(name.replace('shirt', 'collar'), s, flap, 2500)
    return base


def beads(name, spots, r):
    lo = np.min([p for p in spots], axis=0) - 0.03
    hi = np.max([p for p in spots], axis=0) + 0.03
    f = Space(lo, hi, 0.0025)
    d = None
    for p in spots:
        q = f.ball(p, r)
        d = q if d is None else np.minimum(d, q)
    mesh(name, f, d, 160 * len(spots))


for woman in (False, True):
    who = 'woman' if woman else 'man'
    torso = trunk(woman)
    mesh(f'body_{who}', s, cut(0.01, join(0.03, torso, arms(woman)), -0.03 - s.y), 7000)  # abaixo é só roupa
    worn = shirt(torso, f'shirt_{who}')
    beads(f'buttons_{who}', [(0, y, surface(worn, 0, y) + 0.002) for y in (0.25, 0.18, 0.11, 0.04)], (0.008, 0.008, 0.005))
    spots = []
    for a in np.linspace(-1.75, 1.75, 23):
        x, y = np.sin(a) * 0.083, 0.41 - max(np.cos(a), -0.1) * 0.062
        spots.append((x, y, (surface(torso, x, y) if abs(a) < 1.35 else np.cos(a) * 0.07) + 0.004))
    beads(f'necklace_{who}', spots, 0.0085)
    if woman:
        bodice = torso - 0.011 - folds(0.002)
        neckline = 0.335 - 0.045 * bump(s.x, 0, 0.075) * step(s.z, -0.03, 0.03)
        top = cut(0.01, bodice, s.y - neckline)
        strap = np.maximum(torso - 0.009, np.maximum(np.abs(s.ax - 0.094) - 0.017, 0.3 - s.y))
        # as alças param no ombro: acima dele só haveria pescoço
        dress = cut(0.012, join(0.012, top, strap), -0.055 - s.y)
        mesh('dress', s, dress, 7000)

# pernas sentadas, chinelos
knee = (0.122, 0.0, 0.352)
leg = join(0.035, s.limb((0.1, 0.02, 0.05), knee, 0.066, 0.05, True), s.limb(knee, (0.125, -0.41, 0.33), 0.044, 0.03, True))
leg = join(0.03, leg, s.ball((0.123, -0.15, 0.318), (0.042, 0.1, 0.042), True))  # panturrilha
foot = join(0.03, s.limb((0.125, -0.42, 0.325), (0.133, -0.452, 0.43), 0.032, 0.024, True), s.ball((0.125, -0.448, 0.312), (0.03, 0.026, 0.03), True))
for i, x in enumerate((0.112, 0.128, 0.141, 0.152, 0.161)):
    foot = join(0.006, foot, s.ball((x, -0.46, 0.478 - i * 0.007), (0.0105 if i == 0 else 0.0078, 0.011, 0.018), True))
mesh('legs', s, join(0.03, leg, foot), 8000)
sole = np.sqrt(((s.ax - 0.134) / 0.05) ** 2 + ((s.z - 0.395) / 0.118) ** 2)
sole = np.maximum((sole - 1) * 0.05, np.abs(s.y + 0.486) - 0.012)
mesh('sandals', s, sole, 2500)
STRAP = Space((-0.21, -0.49, 0.29), (0.21, -0.38, 0.5), 0.003)
straps = [STRAP.limb((0.121, -0.452, 0.468), (0.134 + e * 0.036, -0.468, 0.378), 0.0062, side=True) for e in (-1, 1)]
arch = [STRAP.limb((0.121, -0.452, 0.468), (0.134 + e * 0.02, -0.424, 0.418), 0.0062, side=True) for e in (-1, 1)]
drop = [STRAP.limb((0.134 + e * 0.02, -0.424, 0.418), (0.134 + e * 0.04, -0.474, 0.372), 0.0062, side=True) for e in (-1, 1)]
mesh('straps', STRAP, join(0.004, *arch, *drop), 2500)

short = s.limb((0.088, 0.018, 0.02), (0.124, 0.014, 0.42), 0.092, 0.094, True)
short = cut(0.008, short, s.plane((0.12, 0, 0.275), (0.05, 0, 1), True))
short = join(0.04, short, s.ball((0, 0.0, -0.005), (0.178, 0.1, 0.138)), s.ball((0, 0.0, 0.1), (0.07, 0.07, 0.1)))
short = short - 0.0035 * np.sin(s.z * 55 + s.ax * 30) * bump(s.z, 0.12, 0.09)
mesh('shorts', s, cut(0.012, short, -0.1 - s.y), 6000)

pleats = 0.005 * np.sin(s.x * 95) * step(s.z, 0.1, 0.32)
lap = join(0.06, s.ball((0, 0.0, -0.005), (0.185, 0.105, 0.14)), s.box((0, 0.012, 0.17), (0.2, 0.086, 0.21), 0.07))
hem = s.box((0, -0.06, 0.352), (0.205, 0.13, 0.066), 0.05)
mesh('skirt_short', s, cut(0.01, join(0.05, lap, hem) - pleats, -0.15 - s.y), 7000)
fall = s.box((0, -0.2, 0.335), (0.205 + 0.03 * step(-s.y, 0, 0.4), 0.27, 0.085), 0.06)
mesh('skirt_long', s, cut(0.01, join(0.05, lap, fall) - 1.4 * pleats, -0.41 - s.y), 8000)

# ---------- braço e mãos: lado +x; o jogo espelha o outro ----------
ARM = Space((-0.06, -0.05, -0.06), (0.06, 0.3, 0.06), 0.003)
# do cotovelo (y = 0) ao pulso (y = 0.25)
mesh('forearm', ARM, join(0.03, ARM.limb((0, 0, 0), (0, 0.25, 0), 0.036, 0.0255), ARM.ball((0.003, 0.07, 0), (0.041, 0.075, 0.039))), 1800)

HAND = Space((-0.08, -0.075, -0.09), (0.085, 0.085, 0.12), 0.0016)
f = HAND
grip = join(0.02, f.ball((0.024, -0.008, -0.033), (0.027, 0.041, 0.022)), f.limb((0.024, -0.02, -0.036), (0.03, -0.034, -0.042), 0.025))
for i, reach in enumerate((0.024, 0.029, 0.026, 0.018)):
    y = 0.022 - i * 0.0185
    finger = join(0.004, f.limb((0.028, y - 0.004, -0.024), (0.0135, y, 0.0085), 0.0108, 0.0102), f.limb((0.0135, y, 0.0085), (-reach, y + 0.007, 0.0118), 0.0102, 0.0086))
    grip = np.minimum(grip, finger) if i == 0 else join(0.0035, grip, finger)
thumb = join(0.008, f.limb((0.02, -0.008, -0.044), (0.002, 0.022, -0.034), 0.0145, 0.0122), f.limb((0.002, 0.022, -0.034), (-0.023, 0.041, -0.0275), 0.0122, 0.0102))
mesh('hand_grip', f, join(0.008, grip, thumb), 4500)

rest = join(0.02, f.ball((0, 0.002, 0.004), (0.038, 0.019, 0.04)), f.limb((0, 0.004, -0.03), (0, 0.003, 0), 0.024))
for i, (x, reach) in enumerate(((-0.0265, 0.07), (-0.009, 0.08), (0.009, 0.077), (0.0265, 0.064))):
    rest = join(0.006, rest, join(0.004, f.limb((x * 0.95, 0.002, 0.022), (x * 1.12, 0.007, 0.05), 0.0108, 0.01), f.limb((x * 1.12, 0.007, 0.05), (x * 1.25, -0.006, reach), 0.01, 0.0085)))
rest = join(0.01, rest, join(0.006, f.limb((-0.022, 0, -0.008), (-0.045, -0.001, 0.018), 0.0145, 0.0118), f.limb((-0.045, -0.001, 0.018), (-0.053, -0.005, 0.042), 0.0118, 0.0095)))
mesh('hand_rest', f, rest, 4500)

for obj in list(bpy.data.objects):
    if obj.type != 'MESH' or not obj.modifiers:
        bpy.data.objects.remove(obj)  # cena padrão do Blender
# sem conversão de eixo: as malhas já estão nos do jogo. Sem normais: o jogo calcula, e o arquivo cai pela metade
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=False, export_apply=True, export_materials='NONE', export_texcoords=False, export_normals=False, export_animations=False)
print('SIZE', os.path.getsize(OUT))
