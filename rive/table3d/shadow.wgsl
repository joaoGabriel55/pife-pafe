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
}
@group(0) @binding(0) var<uniform> f: Frame;

@vertex fn vs(@location(0) at: vec4<i32>) -> @builtin(position) vec4<f32> {
  return f.sunViewProj * f.groups[at.w] * vec4<f32>(vec3<f32>(at.xyz) * f.info.x, 1.0);
}
@vertex fn vsPiece(@location(0) at: vec3<f32>, @location(4) r0: vec4<f32>, @location(5) r1: vec4<f32>, @location(6) r2: vec4<f32>, @location(7) tag: vec4<f32>) -> @builtin(position) vec4<f32> {
  let p = vec4<f32>(at, 1.0);
  // o brilho no feltro não faz sombra: vai para fora do mapa
  return f.sunViewProj * vec4<f32>(dot(r0, p), dot(r1, p) + select(0.0, 1000.0, tag.x > 1.5), dot(r2, p), 1.0);
}
@vertex fn vsScenery(@location(0) at: vec3<f32>) -> @builtin(position) vec4<f32> {
  return f.sunViewProj * vec4<f32>(at, 1.0);
}
@fragment fn fs() {}
