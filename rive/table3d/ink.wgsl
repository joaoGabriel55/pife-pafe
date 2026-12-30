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

// Casco invertido: afasta a superfície na direção da normal, com espessura quase constante na tela.
@vertex fn vs(@location(0) at: vec4<i32>, @location(1) normal: vec4<f32>) -> @builtin(position) vec4<f32> {
  let m = f.view * f.groups[at.w];
  var p = m * vec4<f32>(vec3<f32>(at.xyz) * f.info.x, 1.0);
  let n = normalize((m * vec4<f32>(normal.xyz, 0.0)).xyz);
  p = vec4<f32>(p.xyz + n * min(-p.z, 9.0) * 0.0019, 1.0);
  return f.proj * p;
}
// a paisagem não se mexe e já vem em metros
@vertex fn vsScenery(@location(0) at: vec3<f32>, @location(1) normal: vec4<f32>) -> @builtin(position) vec4<f32> {
  var p = f.view * vec4<f32>(at, 1.0);
  let n = normalize((f.view * vec4<f32>(normal.xyz, 0.0)).xyz);
  p = vec4<f32>(p.xyz + n * min(-p.z, 9.0) * 0.0019, 1.0);
  return f.proj * p;
}
@fragment fn fs() -> @location(0) vec4<f32> { return vec4<f32>(0.169, 0.090, 0.125, 1.0); }
