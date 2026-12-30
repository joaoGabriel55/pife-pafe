import { CanvasTexture, Matrix4, Object3D, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three'

export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
/** Tela de toque: celular ou tablet, com menos folga de GPU. */
export const coarse = matchMedia('(pointer: coarse)').matches

/** Aleatório determinístico: a cena é igual para todos e entre renders. */
export function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D, rnd: () => number) => void, repeat = 1) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!, seeded(w * 7 + h))
  const t = new CanvasTexture(canvas)
  t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.anisotropy = 8
  return t
}

const dummy = new Object3D()
type V3 = [number, number, number]
export function matrix(pos: V3, rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]) {
  dummy.position.set(...pos)
  dummy.rotation.set(...rot)
  dummy.scale.set(...scale)
  dummy.updateMatrix()
  return dummy.matrix.clone()
}

/** Cilindro/caixa unitária em Y esticada de `a` até `b`. */
export function beam(a: V3, b: V3, thick: number) {
  const from = new Vector3(...a)
  const dir = new Vector3(...b).sub(from)
  const len = dir.length()
  dummy.position.copy(from).addScaledVector(dir, 0.5)
  dummy.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir.normalize())
  dummy.scale.set(thick, len, thick)
  dummy.updateMatrix()
  return dummy.matrix.clone() as Matrix4
}
