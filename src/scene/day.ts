import { Color, type ColorRepresentation, type MeshStandardMaterial, Vector3 } from 'three'

/** Uma volta completa: meio-dia → pôr do sol → noite → madrugada → meio-dia. */
export const LOOP_MS = 10 * 60_000

// Cores como hex (sRGB) ou [r, g, b] já em espaço linear.
type Tone = ColorRepresentation | [number, number, number]
const COLORS = ['low', 'mid', 'top', 'halo', 'core', 'disc', 'cloud', 'cloudSun', 'rim', 'deep', 'shallow', 'spec', 'foam', 'haze', 'sun', 'above', 'below', 'fill', 'tint', 'hillA', 'hillB', 'hillC'] as const
const NUMBERS = ['stars', 'sunPower', 'abovePower', 'fillPower', 'env', 'bounce', 'lamp'] as const
type State = Record<(typeof COLORS)[number], Color> & Record<(typeof NUMBERS)[number], number> & { body: Vector3 }
type Key = { at: number; body: [number, number] } & Record<(typeof COLORS)[number], Tone> & Record<(typeof NUMBERS)[number], number>

/** Astro sempre à frente da varanda: altura em graus e desvio lateral. */
const place = ([elevation, side]: [number, number]) => new Vector3(side, Math.tan((elevation * Math.PI) / 180), -1).normalize()

const SUNSET = {
  body: [4.86, 0.13] as [number, number],
  low: [0.684, 0.259, 0.05], mid: [0.576, 0.194, 0.065], top: [0.144, 0.094, 0.122],
  halo: [0.38, 0.16, 0.027], core: [0.75, 0.495, 0.15], disc: [1, 0.93, 0.62],
  cloud: [0.26, 0.1, 0.08], cloudSun: [0.85, 0.33, 0.09], rim: [1, 0.55, 0.16],
  deep: [0.008, 0.07, 0.075], shallow: [0.03, 0.27, 0.24], spec: [1, 0.6, 0.18], foam: [0.9, 0.62, 0.4], haze: [0.8, 0.32, 0.08],
  sun: '#ffa552', above: '#ffd9b5', below: '#c98a66', fill: '#ffe3c4', tint: '#ffffff',
  hillA: '#a4552a', hillB: '#70381d', hillC: '#33230f',
  stars: 0, sunPower: 3.2, abovePower: 0.7, fillPower: 1.25, env: 0.32, bounce: 1, lamp: 0,
} satisfies Omit<Key, 'at'>

const NOON = {
  body: [62, 0.13] as [number, number],
  low: '#bfe6f2', mid: '#74bdea', top: '#2b7fd0',
  halo: [0.1, 0.1, 0.07], core: [0.3, 0.28, 0.2], disc: '#fffbe8',
  cloud: '#f2f7fa', cloudSun: '#ffffff', rim: [0.12, 0.12, 0.1],
  deep: '#0a6a86', shallow: '#35c2b4', spec: [0.5, 0.5, 0.42], foam: '#fbfaf0', haze: '#a9d9e8',
  sun: '#fff0d2', above: '#e6f3ff', below: '#d8b08a', fill: '#fff6e8', tint: '#ffffff',
  hillA: '#6f9f7c', hillB: '#4c8455', hillC: '#2f5f3a',
  stars: 0, sunPower: 3.3, abovePower: 1.15, fillPower: 1.2, env: 0.42, bounce: 0.9, lamp: 0,
} satisfies Omit<Key, 'at'>

const NIGHT = {
  body: [5.5, -0.16] as [number, number],
  low: '#22406e', mid: '#132a55', top: '#070f2b',
  halo: [0.05, 0.08, 0.15], core: [0.12, 0.16, 0.24], disc: '#f3f5ff',
  cloud: '#1b2c50', cloudSun: '#52699a', rim: [0.1, 0.14, 0.22],
  deep: '#03131f', shallow: '#0d3f52', spec: [0.5, 0.6, 0.78], foam: '#8fb0c8', haze: '#1b3560',
  sun: '#8fabe8', above: '#6f86c4', below: '#4a3a4c', fill: '#ffc48a', tint: '#3d4c78',
  hillA: '#16264a', hillB: '#0f1c38', hillC: '#0a1326',
  stars: 1, sunPower: 1.2, abovePower: 0.55, fillPower: 0.6, env: 0.14, bounce: 0.3, lamp: 1,
} satisfies Omit<Key, 'at'>

const BLACK = [0, 0, 0] as [number, number, number]
/** Entre sol e lua o brilho zera, e aí a troca de astro não aparece. */
const unlit = { halo: BLACK, core: BLACK, spec: BLACK }

export const KEYS = (
  [
    { at: 0, ...NOON },
    { at: 0.16, ...NOON, body: [30, 0.13], low: '#e9e2c4', mid: '#8cc0dc', top: '#3f86c4', sun: '#ffdfab', haze: '#dcd3b4' },
    { at: 0.3, ...SUNSET },
    { at: 0.4, ...SUNSET, body: [2.6, 0.13] },
    {
      at: 0.47, ...SUNSET, ...unlit, body: [-3, 0.13], low: '#d9705a', mid: '#7a3f70', top: '#1d2150', cloud: '#5a3560', cloudSun: '#c4665e', rim: [0.3, 0.12, 0.12],
      deep: '#0a2436', shallow: '#1f5a66', foam: '#c99a98', haze: '#8d4a68', sun: '#c58ab0', tint: '#a07a9a', hillA: '#5c3350', hillB: '#3d2440', hillC: '#22162b',
      stars: 0.25, sunPower: 1.5, fillPower: 0.9, env: 0.22, bounce: 0.6, lamp: 0.7,
    },
    { at: 0.51, ...NIGHT, ...unlit, body: [-3, -0.2] },
    { at: 0.58, ...NIGHT },
    { at: 0.8, ...NIGHT, body: [8, -0.04] },
    { at: 0.86, ...NIGHT, ...unlit, body: [9.5, 0] },
    {
      at: 0.9, ...SUNSET, ...unlit, body: [-2, 0.13], low: '#f2b096', mid: '#a98bb8', top: '#3d5590', cloud: '#8d7aa6', cloudSun: '#f0a898', rim: [0.3, 0.18, 0.16],
      deep: '#0f3a50', shallow: '#3b8a92', foam: '#ecc8ba', haze: '#d49a98', sun: '#ffc0a0', tint: '#c8a8b4', hillA: '#8a6a86', hillB: '#5f4c68', hillC: '#38304a',
      stars: 0.1, sunPower: 1.8, env: 0.26, bounce: 0.7, lamp: 0.25,
    },
    { at: 0.95, ...SUNSET, body: [8, 0.13], low: '#ffd9a8', mid: '#dfb9b4', top: '#6a9acb', cloud: '#d8b6b8', cloudSun: '#ffd9b8', deep: '#0f5a70', shallow: '#46aaa4', haze: '#f0c8a8', hillA: '#94876f', hillB: '#667553', hillC: '#3f5238', sun: '#ffd0a0' },
    { at: 1, ...NOON },
  ] as Key[]
).map(({ at, body, ...rest }) => {
  const state = { ...rest, body: place(body) } as unknown as State
  for (const c of COLORS) state[c] = Array.isArray(rest[c]) ? new Color(...(rest[c] as [number, number, number])) : new Color(rest[c] as ColorRepresentation)
  return { at, state }
})

function mix(out: State, a: State, b: State, k: number) {
  for (const c of COLORS) out[c].lerpColors(a[c], b[c], k)
  for (const n of NUMBERS) out[n] = a[n] + (b[n] - a[n]) * k
  out.body.lerpVectors(a.body, b.body, k).normalize()
}
const copyOf = (s: State) => {
  const copy = { ...s, body: s.body.clone() }
  for (const c of COLORS) copy[c] = s[c].clone()
  return copy
}

const sunset = KEYS[2].state
/** Estado atual do céu e das luzes; muda a cada quadro. */
export const day = copyOf(sunset)
const target = copyOf(sunset)

/** Leva o céu até o momento da partida. Sem tempo de partida, fica no pôr do sol. */
export function advance(elapsedMs: number | null, k: number) {
  if (elapsedMs === null) mix(target, sunset, sunset, 0)
  else {
    const at = (elapsedMs / LOOP_MS) % 1
    const i = KEYS.findIndex((key) => key.at > at)
    const [a, b] = [KEYS[i - 1], KEYS[i]]
    mix(target, a.state, b.state, (at - a.at) / (b.at - a.at))
  }
  mix(day, day, target, k)
  for (const [material, base] of bounced) material.emissiveIntensity = base * day.bounce
}

const bounced = new Map<MeshStandardMaterial, number>()
/** `ref` de material cuja emissão imita luz rebatida, e por isso escurece à noite. */
export const bounce = (base: number) => (material: MeshStandardMaterial | null) => {
  if (!material) return
  bounced.set(material, base)
  return () => void bounced.delete(material)
}
