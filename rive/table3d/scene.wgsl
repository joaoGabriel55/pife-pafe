struct Frame {
  viewProj: mat4x4<f32>,
  view: mat4x4<f32>,
  proj: mat4x4<f32>,
  sunViewProj: mat4x4<f32>,
  groups: array<mat4x4<f32>, 10>,
  // x: unidade da posição, y: texel da sombra, z: relógio
  info: vec4<f32>,
  // expressão e piscada de cada personagem: quantos rostos pular no atlas
  blink: vec4<f32>,
  sun: vec4<f32>,
  above: vec4<f32>,
  below: vec4<f32>,
  fill: vec4<f32>,
  // céu e mar; low.w: estrelas, mid.w: lâmpada
  low: vec4<f32>,
  mid: vec4<f32>,
  top: vec4<f32>,
  halo: vec4<f32>,
  core: vec4<f32>,
  disc: vec4<f32>,
  cloud: vec4<f32>,
  cloudSun: vec4<f32>,
  rim: vec4<f32>,
  deep: vec4<f32>,
  shallow: vec4<f32>,
  spec: vec4<f32>,
  foam: vec4<f32>,
  haze: vec4<f32>,
  // direção do sol ou da lua
  body: vec4<f32>,
  town: vec4<f32>,
  porch: vec4<f32>,
  bulb: vec4<f32>,
  // paisagem distante, na cor da hora; dusk.w: luz rebatida
  dusk: vec4<f32>,
  hills: array<vec4<f32>, 3>,
}
@group(0) @binding(0) var<uniform> f: Frame;

@group(1) @binding(0) var atlas: texture_2d<f32>;
@group(1) @binding(1) var smooth_: sampler;
@group(1) @binding(2) var shade: texture_depth_2d;
@group(1) @binding(3) var compare_: sampler_comparison;

struct Out {
  @builtin(position) clip: vec4<f32>,
  @location(0) world: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) local: vec3<f32>,
  @location(3) outward: vec3<f32>,
  @location(4) color: vec4<f32>,
  @location(5) uv: vec2<f32>,
  @location(6) @interpolate(flat) tag: vec2<u32>,
}

@vertex fn vs(@location(0) at: vec4<i32>, @location(1) normal: vec4<f32>, @location(2) color: vec4<f32>, @location(3) uv: vec2<f32>, @location(4) tag: vec4<u32>) -> Out {
  var o: Out;
  let m = f.groups[at.w];
  o.local = vec3<f32>(at.xyz) * f.info.x;
  let world = m * vec4<f32>(o.local, 1.0);
  o.world = world.xyz;
  o.clip = f.viewProj * world;
  o.normal = (m * vec4<f32>(normal.xyz, 0.0)).xyz;
  o.outward = normal.xyz;
  o.color = color;
  o.uv = uv;
  var tile = tag.y;
  if (tag.x == 3u) { tile = tile + u32(f.blink[(at.w - 3) / 3]); }
  o.tag = vec2<u32>(tag.x, tile);
  return o;
}

fn linear(c: vec3<f32>) -> vec3<f32> {
  return select(pow((c + 0.055) / 1.055, vec3<f32>(2.4)), c / 12.92, c <= vec3<f32>(0.04045));
}
fn srgb(c: vec3<f32>) -> vec3<f32> {
  return select(1.055 * pow(c, vec3<f32>(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3<f32>(0.0031308));
}
// ACES do Three.js, o mesmo tom do jogo
fn aces(v: vec3<f32>) -> vec3<f32> {
  let c = v / 0.6;
  let a = vec3<f32>(dot(c, vec3<f32>(0.59719, 0.35458, 0.04823)), dot(c, vec3<f32>(0.07600, 0.90834, 0.01566)), dot(c, vec3<f32>(0.02840, 0.13383, 0.83777)));
  let b = (a * (a + 0.0245786) - 0.000090537) / (a * (0.983729 * a + 0.4329510) + 0.238081);
  return clamp(vec3<f32>(dot(b, vec3<f32>(1.60475, -0.53108, -0.07367)), dot(b, vec3<f32>(-0.10208, 1.10813, -0.00605)), dot(b, vec3<f32>(-0.00327, -0.07276, 1.07602))), vec3<f32>(0.0), vec3<f32>(1.0));
}
/// Canto e tamanho de cada textura no atlas, em pixels: medidas de tools/rive-3d/bake.tsx.
fn tileRect(tile: u32) -> vec4<f32> {
  if (tile < 100u) { return vec4<f32>(f32(tile % 12u) * 160.0, f32(tile / 12u) * 160.0, 160.0, 160.0); }
  if (tile < 102u) { return vec4<f32>(f32(tile - 100u) * 512.0, 1440.0, 512.0, 512.0); }
  if (tile == 102u) { return vec4<f32>(1024.0, 1440.0, 512.0, 256.0); }
  let k = tile - 103u;
  if (k < 2u) { return vec4<f32>(1024.0 + f32(k) * 256.0, 1696.0, 256.0, 256.0); }
  return vec4<f32>(1536.0 + f32(k % 2u) * 256.0, 1440.0 + f32(k / 4u) * 256.0, 256.0, 256.0);
}
fn tileAt(uv: vec2<f32>, tile: u32, dx: vec2<f32>, dy: vec2<f32>) -> vec4<f32> {
  let r = tileRect(tile);
  // folga de 8 pixels: nos níveis menores da textura o vizinho não vaza para dentro
  let inside = clamp(uv * r.zw, vec2<f32>(8.0), r.zw - 8.0);
  let k = 1.0 / 2048.0;
  // a estampa já traz a margem: o meio dela, de 240 pixels, é uma volta completa
  let at = select(inside, uv * 240.0 + 8.0, tile > 102u);
  let size = select(r.zw, vec2<f32>(240.0), tile > 102u);
  return textureSampleGrad(atlas, smooth_, (r.xy + at) * k, dx * size * k, dy * size * k);
}
fn lit(world: vec3<f32>, n: vec3<f32>) -> f32 {
  let p = f.sunViewProj * vec4<f32>(world + n * 0.02, 1.0);
  let uv = p.xy * vec2<f32>(0.5, -0.5) + 0.5;
  let z = p.z - 0.0006;
  let t = f.info.y;
  if (any(uv < vec2<f32>(0.0)) || any(uv > vec2<f32>(1.0))) { return 1.0; }
  return (textureSampleCompareLevel(shade, compare_, uv + vec2<f32>(-t, -t), z)
    + textureSampleCompareLevel(shade, compare_, uv + vec2<f32>(t, -t), z)
    + textureSampleCompareLevel(shade, compare_, uv + vec2<f32>(-t, t), z)
    + textureSampleCompareLevel(shade, compare_, uv + vec2<f32>(t, t), z)) * 0.25;
}
/// A lâmpada da varanda, acesa à noite: some a 9 metros, como a do Three.js.
fn bulb(world: vec3<f32>) -> vec4<f32> {
  let to = vec3<f32>(0.0, 2.25, -0.1) - world;
  let d = max(length(to), 0.1);
  let fade = clamp(1.0 - pow(d / 9.0, 4.0), 0.0, 1.0);
  return vec4<f32>(to / d, fade * fade / (d * d));
}
/// Três degraus de luz: sombra, meio-tom e luz.
fn ramp(x: f32) -> f32 {
  let k = x * 0.5 + 0.5;
  return select(select(0.412, 0.725, k > 0.3333), 1.0, k > 0.6667);
}

/// Toda a luz que chega a um ponto: sol com sombra, janela, lâmpada, céu e chão.
fn glow(world: vec3<f32>, n: vec3<f32>, toon: bool) -> vec3<f32> {
  let ns = dot(n, vec3<f32>(0.1303, 0.4234, -0.8965));
  let nf = dot(n, vec3<f32>(-0.3939, 0.4727, 0.7878));
  let lamp = bulb(world);
  let nl = dot(n, lamp.xyz);
  return f.sun.rgb * select(max(ns, 0.0), ramp(ns), toon) * lit(world, n)
    + f.fill.rgb * select(max(nf, 0.0), ramp(nf), toon)
    + f.bulb.rgb * lamp.w * select(max(nl, 0.0), ramp(nl), toon)
    + mix(f.below.rgb, f.above.rgb, n.y * 0.5 + 0.5) + select(f.sun.w, 0.0, toon);
}

@fragment fn fs(o: Out) -> @location(0) vec4<f32> {
  var n = normalize(o.normal);
  let toEye = normalize(-(transpose(mat3x3<f32>(f.view[0].xyz, f.view[1].xyz, f.view[2].xyz)) * f.view[3].xyz) - o.world);
  let facing = dot(n, toEye);
  // o vidro aparece pelos dois lados
  if (o.tag.x == 4u && facing < 0.0) { n = -n; }
  let at = o.local * 3.2;
  // derivadas fora dos desvios, como o WGSL exige
  let udx = dpdx(o.uv); let udy = dpdy(o.uv);
  let adx = dpdx(at); let ady = dpdy(at);
  // 0.38 m é o quadrado do rosto; só 72% dele têm desenho
  let face = vec2<f32>(o.local.x / 0.2736 + 0.5, 0.5 - o.local.y / 0.2736);
  let fdx = dpdx(face); let fdy = dpdy(face);
  var base = linear(o.color.rgb);
  let mode = o.tag.x;
  if (mode == 1u) {
    base = base * linear(tileAt(o.uv, o.tag.y, udx, udy).rgb);
  } else if (mode == 2u) {
    var side = pow(abs(normalize(o.outward)), vec3<f32>(6.0));
    side = side / (side.x + side.y + side.z);
    base = linear(tileAt(fract(vec2<f32>(at.z, -at.y)), o.tag.y, vec2<f32>(adx.z, -adx.y), vec2<f32>(ady.z, -ady.y)).rgb) * side.x
      + linear(tileAt(fract(vec2<f32>(at.x, -at.z)), o.tag.y, vec2<f32>(adx.x, -adx.z), vec2<f32>(ady.x, -ady.z)).rgb) * side.y
      + linear(tileAt(fract(vec2<f32>(at.x, -at.y)), o.tag.y, vec2<f32>(adx.x, -adx.y), vec2<f32>(ady.x, -ady.y)).rgb) * side.z;
  } else if (mode == 3u && o.local.z > 0.015) {
    // a imagem chega com a cor já multiplicada pela transparência
    let ink = tileAt(face, o.tag.y, fdx, fdy);
    base = mix(base, linear(clamp(ink.rgb / max(ink.a, 0.004), vec3<f32>(0.0), vec3<f32>(1.0))), ink.a);
  }
  let toon = o.color.a > 0.5;
  let light = glow(o.world, n, toon);
  // o brilho fosco que o material padrão do Three.js soma por cima da cor
  let sheen = select(0.017 * f.sun.w, 0.0, toon);
  let c = srgb(aces(base * light * 0.31831 + sheen));
  if (mode == 4u) {
    let alpha = f32(o.tag.y) / 255.0;
    // nanquim onde o copo vira de lado, na boca e no fundo; a lente já tem armação
    let edge = max(smoothstep(0.62, 0.74, 1.0 - abs(facing)), step(0.482, abs(o.uv.y - 0.5)));
    let ink = edge * step(0.3, alpha);
    let a = mix(alpha, 1.0, ink);
    return vec4<f32>(mix(c, vec3<f32>(0.169, 0.090, 0.125), ink) * a, a);
  }
  return vec4<f32>(c, 1.0);
}

// ---- Fundo: a casa de praia vista da mesa, num triângulo só atrás de tudo ----
// Cada pixel segue o raio do olho e para no primeiro plano opaco; céu e mar só são calculados onde aparecem.
// Medidas de src/scene/BeachHouse.tsx; céu e mar de src/scene/Seascape.tsx.
@group(1) @binding(4) var sheet: texture_2d<f32>;

struct Back {
  @builtin(position) clip: vec4<f32>,
  @location(0) at: vec2<f32>,
}
@vertex fn vsBack(@builtin(vertex_index) i: u32) -> Back {
  var o: Back;
  o.at = vec2<f32>(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0);
  o.clip = vec4<f32>(o.at, 1.0, 1.0);
  return o;
}

fn hash(q: vec2<f32>) -> f32 {
  var p = fract(q * vec2<f32>(123.34, 456.21));
  p = p + dot(p, p + 45.32);
  return fract(p.x * p.y);
}
fn noise(p: vec2<f32>) -> f32 {
  let i = floor(p);
  var k = fract(p);
  k = k * k * (3.0 - 2.0 * k);
  return mix(mix(hash(i), hash(i + vec2<f32>(1.0, 0.0)), k.x), mix(hash(i + vec2<f32>(0.0, 1.0)), hash(i + vec2<f32>(1.0, 1.0)), k.x), k.y);
}
fn fbm(q: vec2<f32>) -> f32 {
  var p = q;
  var s = 0.0;
  var a = 0.5;
  for (var i = 0; i < 5; i = i + 1) {
    s = s + a * noise(p);
    p = vec2<f32>(1.6 * p.x - 1.2 * p.y, 1.2 * p.x + 1.6 * p.y);
    a = a * 0.5;
  }
  return s;
}
fn sky(d: vec3<f32>) -> vec3<f32> {
  let h = clamp(d.y, 0.0, 1.0);
  let s = max(dot(d, f.body.xyz), 0.0);
  let c = mix(mix(f.low.rgb, f.mid.rgb, smoothstep(0.0, 0.14, h)), f.top.rgb, smoothstep(0.10, 0.55, h));
  return c + f.halo.rgb * pow(s, 14.0) + f.core.rgb * pow(s, 110.0);
}
fn clouds(d: vec3<f32>) -> vec3<f32> {
  let s = max(dot(d, f.body.xyz), 0.0);
  let p = d.xz / (max(d.y, 0.0) + 0.16);
  let n = fbm(p * vec2<f32>(0.75, 1.5) + vec2<f32>(f.info.z * 0.004, 3.0));
  let cloud = (smoothstep(0.50, 0.53, n) * 0.55 + smoothstep(0.60, 0.63, n) * 0.45) * smoothstep(0.02, 0.10, d.y);
  let rim = smoothstep(0.50, 0.53, n) * (1.0 - smoothstep(0.54, 0.57, n));
  let body = mix(f.cloud.rgb, f.cloudSun.rgb, pow(s, 7.0));
  var c = sky(d);
  if (f.low.w > 0.0) {
    let q = d.xz / (d.y + 0.35) * 46.0;
    let id = hash(floor(q) + 7.0);
    let star = step(0.94, hash(floor(q))) * smoothstep(0.16, 0.04, length(fract(q) - 0.5)) * (0.65 + 0.35 * sin(f.info.z * 2.0 + id * 40.0));
    c = c + vec3<f32>(0.8, 0.87, 1.0) * star * f.low.w * smoothstep(0.02, 0.14, d.y);
  }
  c = mix(c, f.disc.rgb, smoothstep(0.99915, 0.9996, s));
  return mix(c, body, cloud * 0.8) + f.rim.rgb * rim * (0.10 + pow(s, 12.0) * 0.5) * smoothstep(0.02, 0.12, d.y);
}
fn wave(p: vec2<f32>) -> f32 {
  let t = f.info.z;
  return fbm(p * vec2<f32>(0.16, 0.34) + vec2<f32>(t * 0.10, -t * 0.34)) * 1.5 + fbm(p * vec2<f32>(0.7, 1.3) - vec2<f32>(t * 0.35, t * 0.6)) * 0.42;
}
fn swell(p: vec2<f32>) -> f32 {
  let t = f.info.z;
  return pow(0.5 + 0.5 * sin(p.y * 0.42 - t * 1.15 + sin(p.x * 0.05 + t * 0.12) * 1.6 + noise(p * 0.07) * 4.0), 5.0);
}
/// `calmed`: entre que distâncias a ondulação some.
fn sea(p: vec2<f32>, dist: f32, d: vec3<f32>, calmed: vec2<f32>) -> vec3<f32> {
  let t = f.info.z;
  let e = 0.05 + dist * 0.004;
  let near = 1.0 - smoothstep(calmed.x, calmed.y, dist);
  let roll = swell(p) * near;
  let w = wave(p);
  let h = w + roll * 0.16;
  let calm = 0.55 / (1.0 + dist * 0.010) / e;
  let n = normalize(vec3<f32>((h - wave(p + vec2<f32>(e, 0.0))) * calm, 1.0, (w - wave(p + vec2<f32>(0.0, e))) * calm + (roll - swell(p + vec2<f32>(0.0, 0.6)) * near) * 0.55));
  var r = reflect(d, n);
  r.y = abs(r.y);
  let fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, -d), 0.0), 5.0);
  var c = mix(mix(f.deep.rgb, f.shallow.rgb, (smoothstep(0.95, 0.98, h) + smoothstep(1.15, 1.18, h)) * 0.5), sky(r) * 0.7, clamp(fres, 0.0, 0.68));
  let spec = max(dot(r, f.body.xyz), 0.0);
  c = c + f.spec.rgb * (smoothstep(0.30, 0.42, pow(spec, 200.0)) * 0.85 + smoothstep(0.10, 0.16, pow(spec, 60.0)) * 0.22 + pow(spec, 24.0) * 0.14);
  c = c + f.shallow.rgb * 0.38 * roll;
  c = mix(c, f.foam.rgb * 1.15, smoothstep(0.72, 0.80, roll) * smoothstep(0.53, 0.57, fbm(p * vec2<f32>(0.35, 1.1) - vec2<f32>(0.0, t * 0.45))) * 0.6);
  return mix(c, f.haze.rgb, smoothstep(120.0, 420.0, dist) * 0.4);
}

/// Um recorte da folha, em pixels de 2080x1540; a cor já vem multiplicada pela transparência.
fn piece(uv: vec2<f32>, at: vec2<f32>, size: vec2<f32>, tint: vec3<f32>) -> vec4<f32> {
  if (any(uv < vec2<f32>(0.0)) || any(uv > vec2<f32>(1.0))) { return vec4<f32>(0.0); }
  let c = textureSampleLevel(sheet, smooth_, (at + 1.0 + uv * (size - 2.0)) / vec2<f32>(2080.0, 1540.0), 0.0);
  let tone = linear(clamp(c.rgb / max(c.a, 0.004), vec3<f32>(0.0), vec3<f32>(1.0))) * tint;
  return vec4<f32>(srgb(tone) * c.a, c.a);
}
fn plain(base: vec3<f32>, world: vec3<f32>, n: vec3<f32>) -> vec3<f32> {
  return srgb(aces(base * glow(world, n, false) * 0.31831 + 0.017 * f.sun.w));
}
fn ground(p: vec3<f32>, blur: f32) -> vec3<f32> {
  let at = vec2<f32>(p.x + 4.7, p.z + 2.9) / vec2<f32>(0.5875, 0.5125);
  let k = hash(floor(at) + 3.0);
  let tile = mix(vec3<f32>(0.687, 0.527, 0.371), vec3<f32>(0.807, 0.672, 0.521), floor(k * 4.0) / 3.0);
  let edge = 0.5 - abs(fract(at) - 0.5);
  let soft = blur / 0.55;
  let grout = 1.0 - smoothstep(0.0234 - soft, 0.0234 + soft, min(edge.x, edge.y));
  return plain(mix(tile, vec3<f32>(0.376, 0.262, 0.175), grout), p, vec3<f32>(0.0, 1.0, 0.0));
}

fn turned() -> mat3x3<f32> {
  return transpose(mat3x3<f32>(f.view[0].xyz, f.view[1].xyz, f.view[2].xyz));
}
fn ray(at: vec2<f32>) -> vec3<f32> {
  return normalize(turned() * vec3<f32>(at.x / f.proj[0][0], at.y / f.proj[1][1], -1.0));
}

@fragment fn fsBack(o: Back) -> @location(0) vec4<f32> {
  let eye = -(turned() * f.view[3].xyz);
  let d = ray(o.at);
  // tamanho de um pixel no piso, para o rejunte não serrilhar
  let foot = eye + d * (eye.y / max(-d.y, 0.001));
  let blur = clamp(max(length(dpdx(foot.xz)), length(dpdy(foot.xz))), 0.002, 0.2);

  let side = eye + d * ((4.65 - eye.x * sign(d.x)) / max(abs(d.x), 0.0001));
  if (d.y < 0.0 && foot.z > -2.9 && abs(foot.x) < 4.65) { return vec4<f32>(ground(foot, blur), 1.0); }
  if (side.z > -2.9 && side.z < 5.3 && side.y < 5.15) {
    return vec4<f32>(plain(vec3<f32>(0.863, 0.791, 0.672), side, vec3<f32>(-sign(d.x), 0.0, 0.0)), 1.0);
  }

  // daqui para trás, da frente para o fundo
  let ahead = 1.0 / max(-d.z, 0.0001);
  let door = eye + d * ((eye.z + 2.9) * ahead);
  var c = piece(vec2<f32>(door.x / 9.6 + 0.5, (5.15 - door.y) / 5.2), vec2<f32>(0.0, 400.0), vec2<f32>(1920.0, 1040.0), f.porch.rgb);
  if (c.a > 0.995) { return vec4<f32>(c.rgb, 1.0); }
  // o horizonte acompanha a altura dos olhos
  let grow = 3.4742;
  let town = eye + d * ((eye.z + 14.9) * ahead);
  let uv = vec2<f32>(town.x / (10.4 * grow) + 0.5, 0.5 - (town.y - eye.y + 0.16 * grow) / (2.0 * grow));
  if (f.mid.w > 0.0) {
    // as janelas e os postes acesos somam luz sobre a vila
    c = vec4<f32>(c.rgb + piece(uv, vec2<f32>(0.0, 1440.0), vec2<f32>(520.0, 100.0), vec3<f32>(1.0)).rgb * f.mid.w * (1.0 - c.a), c.a);
  }
  c = c + piece(uv, vec2<f32>(0.0), vec2<f32>(2080.0, 400.0), f.town.rgb) * (1.0 - c.a);
  if (c.a > 0.995) { return vec4<f32>(c.rgb, 1.0); }

  let far = (eye.y + 3.6) / max(-d.y, 0.00001);
  let water = eye + d * far;
  var deep: vec3<f32>;
  if (d.y < 0.0 && water.z > -825.0) { deep = sea(water.xz, far, d, vec2<f32>(60.0, 190.0)); } else { deep = clouds(d); }
  return vec4<f32>(c.rgb + srgb(clamp(deep, vec3<f32>(0.0), vec3<f32>(1.0))) * (1.0 - c.a), 1.0);
}

// ---- Ladeira e beira-mar: malha de tools/rive-3d/scenery.ts, medidas de src/scene/{Veranda,Hillside,Seascape}.tsx ----
struct Land {
  @builtin(position) clip: vec4<f32>,
  @location(0) world: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) color: vec4<f32>,
  @location(3) @interpolate(flat) kind: i32,
}
@vertex fn vsScenery(@location(0) at: vec3<f32>, @location(1) normal: vec4<f32>, @location(2) color: vec4<f32>) -> Land {
  var o: Land;
  let t = f.info.z;
  o.kind = i32(round(normal.w * 127.0));
  o.world = at;
  // as folhas balançam mais quanto mais longe do tronco
  if (o.kind == 3) { o.world.y = at.y + sin(t * 0.9 + at.x * 0.8 + at.z * 0.3) * 0.16 * color.a; }
  // a rede gira em torno da linha entre os dois ganchos
  if (o.kind >= 12) { o.world = at + cross(vec3<f32>(-0.3140, 0.0, 0.9494), at - vec3<f32>(-3.12, 1.92, -2.7)) * sin(t * 0.8) * 0.07; }
  o.normal = normal.xyz;
  o.color = color;
  o.clip = f.viewProj * vec4<f32>(o.world, 1.0);
  return o;
}

/// Piso de peças de canto redondo. `at` conta peças; devolve o tom sorteado (0 a 3) e quanto é rejunte.
fn paved(at: vec2<f32>, size: vec2<f32>, gap: f32, corner: f32, blur: f32) -> vec2<f32> {
  let q = abs(fract(at) - 0.5) * size - (size * 0.5 - gap - corner);
  let edge = length(max(q, vec2<f32>(0.0))) + min(max(q.x, q.y), 0.0) - corner;
  return vec2<f32>(floor(hash(floor(at) + 3.0) * 4.0), smoothstep(-blur, blur, edge));
}

@fragment fn fsScenery(o: Land) -> @location(0) vec4<f32> {
  let blur = clamp(max(length(dpdx(o.world.xz)), length(dpdy(o.world.xz))) * 0.7, 0.001, 0.3);
  let base = linear(o.color.rgb);
  if (o.kind == 5) { return vec4<f32>(o.color.rgb, 1.0); }
  if (o.kind == 6) { return vec4<f32>(srgb(base * f.dusk.rgb), 1.0); }
  if (o.kind >= 7 && o.kind < 10) { return vec4<f32>(srgb(f.hills[o.kind - 7].rgb), 1.0); }
  var n = normalize(o.normal);
  // folhas, telhas e rede têm dois lados
  if (dot(n, -(turned() * f.view[3].xyz) - o.world) < 0.0) { n = -n; }
  var tone = base;
  var own = vec3<f32>(0.0);
  if (o.kind == 2) { own = base * vec3<f32>(1.0, 0.79, 0.6) * o.color.a * f.dusk.w; }
  if (o.kind == 3) { own = base * 0.16; }
  if (o.kind == 4) { own = vec3<f32>(1.0, 0.571, 0.133) * o.color.a * 2.0 * f.mid.w; }
  if (o.kind == 10) {
    let size = vec2<f32>(0.47, 0.41);
    let at = vec2<f32>(o.world.x + 4.7, o.world.z + 3.1) / size;
    let k = paved(at, size, 0.014, 0.041, blur);
    tone = mix(vec3<f32>(0.296, 0.0194, 0.0091), vec3<f32>(0.456, 0.0382, 0.0168), k.x / 3.0);
    let gleam = abs(fract(at) - vec2<f32>(0.4, 0.14)) - vec2<f32>(0.24, 0.04);
    tone = mix(tone, vec3<f32>(1.0, 0.402, 0.223), 0.06 * (1.0 - smoothstep(0.0, 0.03, max(gleam.x, gleam.y))));
    tone = mix(tone, vec3<f32>(0.127, 0.0097, 0.0048), k.y);
    // lajota encerada: reflete um pouco do céu
    own = vec3<f32>(0.024) * f.sun.w;
  }
  if (o.kind == 11) {
    let size = vec2<f32>(0.6875, 0.2844);
    let row = (o.world.z + 12.0) / size.y;
    let k = paved(vec2<f32>(o.world.x / size.x + floor(row) * 0.5, row), size, 0.012, 0.04, blur);
    tone = mix(mix(vec3<f32>(0.509, 0.376, 0.235), vec3<f32>(0.672, 0.539, 0.371), k.x / 3.0), vec3<f32>(0.352, 0.254, 0.162), k.y);
    // a sombra dos carros vem na própria peça
    tone = mix(tone, vec3<f32>(0.024, 0.0086, 0.0144), o.color.a);
  }
  if (o.kind == 12) {
    let band = i32(floor((1.0 - o.color.r) * 16.0)) % 6;
    tone = vec3<f32>(1.0, 0.871, 0.631);
    if (band == 0) { tone = vec3<f32>(1.0, 0.342, 0.0); }
    if (band == 2) { tone = vec3<f32>(0.799, 0.159, 0.082); }
    if (band == 4) { tone = vec3<f32>(0.0, 0.392, 0.305); }
    own = vec3<f32>(1.0, 0.445, 0.195) * 0.12 * f.dusk.w;
  }
  let toon = o.kind == 1;
  let light = glow(o.world, n, toon);
  return vec4<f32>(srgb(aces(tone * light * 0.31831 + own + select(0.017 * f.sun.w, 0.0, toon))), 1.0);
}

struct Water {
  @builtin(position) clip: vec4<f32>,
  @location(0) world: vec3<f32>,
}
@vertex fn vsSea(@location(0) at: vec3<f32>) -> Water {
  return Water(f.viewProj * vec4<f32>(at, 1.0), at);
}
@fragment fn fsSea(o: Water) -> @location(0) vec4<f32> {
  let way = o.world + turned() * f.view[3].xyz;
  let dist = length(way);
  let p = o.world.xz;
  let t = f.info.z;
  // na beira-mar a água fica perto dos olhos e da areia
  let near = o.world.y > -10.0;
  var c = sea(p, dist, way / dist, select(vec2<f32>(150.0, 330.0), vec2<f32>(60.0, 190.0), near));
  // espuma onde a água encontra a areia
  let shore = p.y + select(118.0, 17.0, near) + sin(p.x * 0.21) * 1.2 + sin(t * 0.8 + p.x * 0.08) * 2.0;
  if (shore > -3.2) {
    c = mix(c, f.foam.rgb, smoothstep(-3.2, 0.0, shore) * smoothstep(0.50, 0.55, fbm(p * 1.6 + t * 0.12) + 0.12 * sin(shore * 2.4 - t)) * 0.7);
  }
  return vec4<f32>(srgb(clamp(c, vec3<f32>(0.0), vec3<f32>(1.0))), 1.0);
}
@fragment fn fsSky(o: Back) -> @location(0) vec4<f32> {
  return vec4<f32>(srgb(clamp(clouds(ray(o.at)), vec3<f32>(0.0), vec3<f32>(1.0))), 1.0);
}

// ---- Peças: cartas, monte e palitos, uma cópia por instância (pieces.as) ----
@group(1) @binding(5) var cards: texture_2d<f32>;

struct Piece {
  @builtin(position) clip: vec4<f32>,
  @location(0) world: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) color: vec3<f32>,
  @location(3) uv: vec2<f32>,
  @location(4) @interpolate(flat) mode: f32,
}
@vertex fn vsPiece(@location(0) at: vec3<f32>, @location(1) normal: vec3<f32>, @location(2) color: vec3<f32>, @location(3) uv: vec2<f32>,
  @location(4) r0: vec4<f32>, @location(5) r1: vec4<f32>, @location(6) r2: vec4<f32>, @location(7) tag: vec4<f32>) -> Piece {
  var o: Piece;
  let p = vec4<f32>(at, 1.0);
  o.world = vec3<f32>(dot(r0, p), dot(r1, p), dot(r2, p));
  o.normal = vec3<f32>(dot(r0.xyz, normal), dot(r1.xyz, normal), dot(r2.xyz, normal));
  o.clip = f.viewProj * vec4<f32>(o.world, 1.0);
  o.color = color;
  o.uv = (vec2<f32>(tag.y % 8.0, floor(tag.y / 8.0)) + clamp(uv, vec2<f32>(0.01), vec2<f32>(0.99))) / vec2<f32>(8.0, 7.0);
  o.mode = tag.x;
  return o;
}
@fragment fn fsPiece(o: Piece) -> @location(0) vec4<f32> {
  let face = textureSample(cards, smooth_, o.uv);
  if (o.mode > 1.5) { return vec4<f32>(1.0, 0.718, 0.204, 1.0); }
  // #d6d0c6: o papel não estoura sob o sol
  let base = select(linear(o.color), linear(clamp(face.rgb / max(face.a, 0.004), vec3<f32>(0.0), vec3<f32>(1.0))) * vec3<f32>(0.672, 0.631, 0.565), o.mode > 0.5);
  return vec4<f32>(plain(base, o.world, normalize(o.normal)), 1.0);
}
