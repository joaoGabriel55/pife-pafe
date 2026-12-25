import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BufferGeometry, CanvasTexture, CatmullRomCurve3, Float32BufferAttribute, type Group, LatheGeometry, MathUtils, SphereGeometry, SRGBColorSpace, type Texture, Vector2, Vector3 } from 'three'
import { colorsOf, isWoman, type Look } from '../../shared/look'
import { Fan, gripOf, REST, toBody } from './Fan'
import { drawFace, FACE_SIZE, type Mood } from './face'
import { Limb, rbox, Toon } from './toon'
import { paint, reducedMotion, seeded } from './util'

type V3 = [number, number, number]
const { lerp, smoothstep } = MathUtils

/** Hibiscos e folhas sobre fundo liso. */
function flowers(g: CanvasRenderingContext2D, rnd: () => number, [base, petalA, petalB, leaf]: string[], n: number) {
  const { width: w, height: h } = g.canvas
  g.fillStyle = base
  g.fillRect(0, 0, w, h)
  for (let i = 0; i < n; i++) {
    const [x, y, s] = [rnd() * w, rnd() * h, 13 + rnd() * 10]
    const spin = rnd() * 6
    g.fillStyle = leaf
    for (const side of [0.3, 0.75, 1.2]) {
      g.beginPath()
      g.ellipse(x + Math.cos(spin + side) * s * 1.35, y + Math.sin(spin + side) * s * 1.35, s * 0.95, s * 0.24, spin + side, 0, 7)
      g.fill()
    }
    g.fillStyle = i % 3 ? petalA : petalB
    for (let p = 0; p < 5; p++) {
      const a = spin + (p * Math.PI * 2) / 5
      g.beginPath()
      g.ellipse(x + Math.cos(a) * s * 0.6, y + Math.sin(a) * s * 0.6, s * 0.62, s * 0.45, a, 0, 7)
      g.fill()
    }
    g.fillStyle = i % 3 ? petalB : petalA
    g.beginPath()
    g.arc(x, y, s * 0.26, 0, 7)
    g.fill()
  }
}

/** Camisa aberta: a emenda da textura fica na frente do tronco e vira a carreira de botões. */
const shirtMap = (colors: string[], skin: string) =>
  paint(1024, 512, (g, rnd) => {
    flowers(g, rnd, colors, 110)
    const line = 'rgba(56,25,26,.6)'
    g.strokeStyle = line
    g.lineWidth = 3
    g.strokeRect(82, 170, 74, 84)
    g.beginPath()
    g.moveTo(16, 60)
    g.lineTo(16, 512)
    g.stroke()
    for (const x of [0, 1024]) {
      g.fillStyle = skin
      g.beginPath()
      g.moveTo(x - 90, 0)
      g.lineTo(x, 175)
      g.lineTo(x + 90, 0)
      g.fill()
      g.fillStyle = '#fffaf0'
      for (let y = 215; y < 500; y += 72) {
        g.beginPath()
        g.arc(x, y, 7, 0, 7)
        g.fill()
        g.stroke()
      }
    }
  })
/** Vestido de alças: ombros à mostra acima do decote reto. */
const dressMap = (colors: string[], skin: string) =>
  paint(1024, 512, (g, rnd) => {
    flowers(g, rnd, colors, 110)
    g.fillStyle = skin
    g.fillRect(0, 0, 1024, 205)
    g.fillStyle = colors[0]
    for (const x of [100, 412, 612, 924]) g.fillRect(x - 17, 0, 34, 207)
    g.fillStyle = colors[3]
    g.fillRect(0, 203, 1024, 9)
  })
const clothMap = (colors: string[]) => paint(256, 256, (g, rnd) => flowers(g, rnd, colors, 17))

/** Tronco torneado a partir do contorno [raio, altura]. */
const torso = (outline: [number, number][]) => {
  const curve = new CatmullRomCurve3(outline.map(([r, y]) => new Vector3(r, y, 0)))
  return new LatheGeometry(curve.getPoints(24).map((p) => new Vector2(p.x, p.y)), 40)
}
const TORSO = torso([[0.176, -0.05], [0.18, 0.04], [0.174, 0.16], [0.18, 0.28], [0.172, 0.355], [0.125, 0.415], [0.07, 0.445], [0.045, 0.45]])
/** Com cintura. */
const TORSO_WOMAN = torso([[0.184, -0.05], [0.178, 0.04], [0.136, 0.15], [0.17, 0.27], [0.158, 0.355], [0.115, 0.415], [0.066, 0.445], [0.045, 0.45]])

/** Cabeça comprida de queixo marcado. `puff` afasta a superfície; recebe a direção e o ângulo a partir do rosto. */
function skull(puff?: (y: number, a: number) => number) {
  const geometry = new SphereGeometry(1, 56, 42)
  const pos = geometry.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)]
    const k = puff?.(y, Math.atan2(Math.abs(x), z)) ?? 1
    const jaw = 1 + 0.22 * smoothstep(-y, 0.35, 0.85)
    const back = z < 0 ? lerp(0.86, 1.08, smoothstep(y, -0.6, 0.2)) : 1 + 0.12 * smoothstep(-y, 0.5, 0.85)
    pos.setXYZ(i, x * 0.124 * jaw * k, y * (y < 0 ? 0.178 : 0.165) * k, z * 0.138 * back * k)
  }
  geometry.computeVertexNormals()
  return geometry
}
const HEAD = skull()

/** Recorte da frente da cabeça com a textura projetada de frente. */
const FACE = (() => {
  const pos = HEAD.getAttribute('position')
  const uv: number[] = []
  for (let i = 0; i < pos.count; i++) uv.push(pos.getX(i) / FACE_SIZE + 0.5, pos.getY(i) / FACE_SIZE + 0.5)
  const all = HEAD.getIndex()!.array
  const index: number[] = []
  for (let i = 0; i < all.length; i += 3) if ([0, 1, 2].every((k) => pos.getZ(all[i + k]) > 0.015)) index.push(all[i], all[i + 1], all[i + 2])
  const face = new BufferGeometry()
  face.setAttribute('position', pos)
  face.setAttribute('normal', HEAD.getAttribute('normal'))
  face.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  face.setIndex(index)
  return face
})()

/** Casca de cabelo: cresce acima da linha `edge` e afunda na cabeça abaixo dela. [ângulo desde o rosto, altura] */
const shell = (edge: [number, number][], volume: (y: number, a: number) => number, flip = false) =>
  skull((y, a) => {
    const j = Math.max(1, edge.findIndex(([at]) => a <= at))
    const [[a0, h0], [a1, h1]] = [edge[j - 1], edge[j]]
    const h = lerp(h0, h1, (a - a0) / (a1 - a0))
    const inside = flip ? smoothstep(-y, -h - 0.05, -h + 0.05) : smoothstep(y, h - 0.05, h + 0.05)
    return lerp(0.92, volume(y, a), inside)
  })
/** Mechas penteadas para trás. */
const locks = (y: number, a: number) => 0.016 * Math.sin(a * 11 + y * 5)
const SWEPT = shell([[0, 0.79], [0.55, 0.74], [1, 0.42], [1.25, -0.06], [1.42, -0.06], [1.6, 0.3], [1.85, -0.35], [3.2, -0.55]], (y, a) => 1.1 + 0.05 * smoothstep(a, 1, 2) + locks(y, a))
const SIDES = shell([[0, 1.5], [1.12, 1.5], [1.2, -0.06], [1.42, -0.06], [1.6, 0.3], [1.85, -0.35], [3.2, -0.55]], (y, a) => lerp(1.13, 0.92, smoothstep(y, 0.38, 0.62)) + locks(y, a))
const FULL = shell([[0, 0.56], [0.8, 0.5], [1.15, 0.1], [1.42, 0], [1.6, 0.28], [1.85, -0.35], [3.2, -0.55]], (y, a) => 1.12 + locks(y, a))
const BOB = shell([[0, 0.55], [0.75, 0.42], [1.05, 0], [1.2, -0.7], [3.2, -0.8]], (y, a) => 1.13 + 0.17 * smoothstep(-y, -0.2, 0.6) + locks(y, a))
/** Comprido, repartido na testa; o que cai nas costas é outra malha. */
const LONG = shell([[0, 0.66], [0.5, 0.55], [0.95, 0.2], [1.2, -0.6], [3.2, -0.9]], (y, a) => 1.13 + 0.1 * smoothstep(-y, -0.2, 0.6) + locks(y, a))
const BEARD = shell([[0, -0.66], [0.35, -0.62], [0.6, -0.34], [1, -0.16], [1.3, 0], [1.5, -0.1], [1.7, -1.3], [3.2, -1.3]], (y, a) => 1.09 + 0.05 * smoothstep(-y, 0.5, 1) + 0.014 * Math.sin(a * 22), true)

const CURLS = (() => {
  const rnd = seeded(4)
  const out: { at: V3; r: number }[] = []
  for (let i = 0; i < 46; i++) {
    const y = 1 - i / 33
    const a = i * 2.4
    const s = Math.sqrt(Math.max(0, 1 - y * y))
    const [x, z] = [Math.cos(a) * s, Math.sin(a) * s]
    if (z > 0.2 && y < 0.66) continue
    out.push({ at: [x * 0.135, y * 0.165 + 0.02, z * 0.145 - 0.012], r: 0.05 + rnd() * 0.02 })
  }
  return out
})()

function Hair({ look, color }: { look: Look; color: string }) {
  const long = isWoman(look) && look.hair === 0
  const shape = long ? LONG : [SWEPT, SIDES, null, FULL, BOB, null][look.hair]
  return (
    <>
      {shape && <Toon geometry={shape} color={color} />}
      {long && (
        <>
          <Toon position={[0, -0.16, -0.095]} scale={[0.14, 0.2, 0.06]} color={color}>
            <sphereGeometry args={[1, 28, 20]} />
          </Toon>
          {[-1, 1].map((s) => (
            <Limb key={s} a={[s * 0.125, -0.07, -0.03]} b={[s * 0.115, -0.25, 0.03]} r={0.034} color={color} />
          ))}
        </>
      )}
      {look.hair === 2 &&
        CURLS.filter(({ at }) => !look.hat || at[1] < 0.07).map(({ at, r }, i) => (
          <Toon key={i} position={at} color={color}>
            <sphereGeometry args={[r, 14, 10]} />
          </Toon>
        ))}
      {look.hair === 3 && (
        <Toon position={look.hat ? [0, 0, -0.18] : [0, 0.2, -0.07]} color={color}>
          <sphereGeometry args={[0.065, 18, 14]} />
        </Toon>
      )}
    </>
  )
}

function StrawHat() {
  return (
    // jogado para trás, para o rosto aparecer
    <group position={[0, 0.112, -0.02]} rotation-x={-0.2} scale={[1, 1, 1.12]}>
      <Toon color="#e9c27a">
        <cylinderGeometry args={[0.24, 0.25, 0.018, 36]} />
      </Toon>
      <Toon position-y={0.07} color="#e9c27a">
        <cylinderGeometry args={[0.115, 0.15, 0.14, 28]} />
      </Toon>
      <Toon position-y={0.028} color="#6b3a24" ink={false}>
        <cylinderGeometry args={[0.146, 0.153, 0.04, 28]} />
      </Toon>
    </group>
  )
}

function Cap() {
  return (
    <group position={[0, 0.075, -0.012]} rotation-x={-0.1}>
      <Toon scale={[1, 0.88, 1.12]} color="#e4572e">
        <sphereGeometry args={[0.147, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </Toon>
      <Toon position={[0, 0.006, 0.17]} rotation-x={0.12} scale={[1, 1, 1.05]} color="#264653">
        <cylinderGeometry args={[0.105, 0.108, 0.014, 28]} />
      </Toon>
      <Toon position-y={0.13} color="#264653" ink={false}>
        <sphereGeometry args={[0.014, 10, 8]} />
      </Toon>
    </group>
  )
}

function Glasses({ dark }: { dark: boolean }) {
  const frame = dark ? '#241a20' : '#5b3524'
  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s}>
          <group position={[s * 0.052, 0.016, 0.142]} rotation-y={s * 0.22} scale={[1.12, 0.92, 1]}>
            <Toon color={frame} ink={false}>
              <torusGeometry args={[0.036, 0.0052, 8, 28]} />
            </Toon>
            <mesh>
              <circleGeometry args={[0.035, 24]} />
              <meshBasicMaterial color={dark ? '#1d1a26' : '#dff4ff'} transparent opacity={dark ? 0.93 : 0.16} depthWrite={false} />
            </mesh>
          </group>
          <Limb a={[s * 0.092, 0.022, 0.132]} b={[s * 0.13, 0.022, 0]} r={0.0045} color={frame} ink={false} />
        </group>
      ))}
      <Limb a={[-0.014, 0.022, 0.153]} b={[0.014, 0.022, 0.153]} r={0.0045} color={frame} ink={false} />
    </>
  )
}

/** Traços do rosto numa textura só, redesenhada quando a expressão muda ou o olho pisca. */
function Face({ mood, brow, seed, woman }: { mood: Mood; brow: string; seed: number; woman: boolean }) {
  const map = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 8
    return texture
  }, [])
  useEffect(() => () => map.dispose(), [map])
  const drawn = useRef('')
  useFrame(({ clock }) => {
    const blink = !reducedMotion && (clock.elapsedTime + seed * 1.7) % 3.7 < 0.13
    const key = `${mood}${blink}${brow}${woman}`
    if (key === drawn.current) return
    drawn.current = key
    drawFace((map.image as HTMLCanvasElement).getContext('2d')!, mood, blink, brow, woman)
    map.needsUpdate = true
  })
  return (
    <mesh geometry={FACE} receiveShadow>
      <meshLambertMaterial map={map} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} emissive="#fff" emissiveMap={map} emissiveIntensity={0.25} />
    </mesh>
  )
}

/** Mão no canto do leque: dedos dobrados sobre o verso, palma e polegar do lado de quem joga. */
function Grip({ s, skin }: { s: number; skin: string }) {
  return (
    <>
      <Toon position={[s * 0.02, -0.012, -0.03]} rotation-z={s * -0.25} scale={[0.72, 1.1, 0.62]} color={skin}>
        <sphereGeometry args={[0.04, 18, 14]} />
      </Toon>
      {[0.024, 0.029, 0.026, 0.018].map((reach, i) => {
        const y = 0.022 - i * 0.0185
        return (
          <group key={i}>
            <Limb a={[s * 0.026, y - 0.004, -0.022]} b={[s * 0.011, y, 0.009]} r={0.0105} color={skin} />
            <Limb a={[s * 0.011, y, 0.009]} b={[s * -reach, y + 0.007, 0.0115]} r={0.0098} color={skin} />
          </group>
        )
      })}
      <Limb a={[s * 0.012, 0.012, -0.036]} b={[s * -0.022, 0.04, -0.027]} r={0.0125} color={skin} />
    </>
  )
}

/** Mão pousada na mesa, quando não há cartas. */
function Rest({ s, skin }: { s: number; skin: string }) {
  return (
    <>
      <Toon scale={[1, 0.5, 1.1]} color={skin}>
        <sphereGeometry args={[0.04, 18, 14]} />
      </Toon>
      {[-1.5, -0.5, 0.5, 1.5].map((k) => (
        <Limb key={k} a={[k * 0.017, 0, 0.025]} b={[k * 0.021, -0.006, 0.078 - Math.abs(k) * 0.006]} r={0.01} color={skin} />
      ))}
      <Limb a={[s * -0.028, 0, 0.005]} b={[s * -0.054, -0.004, 0.036]} r={0.0115} color={skin} />
    </>
  )
}

/** Antebraço do cotovelo até a mão, com o relógio no braço esquerdo. */
function Forearm({ s, skin, cards }: { s: number; skin: string; cards: number }) {
  const { hand, wrist } = useMemo(() => {
    const hand = cards ? gripOf(s, cards) : REST(s)
    return { hand, wrist: cards ? toBody(hand, s * 0.03, -0.03, -0.04) : toBody(hand, 0, 0.004, -0.03) }
  }, [s, cards])
  const elbow: V3 = [s * 0.283, 0.155, 0.075]
  const along = (t: number, up = 0): V3 => [lerp(elbow[0], wrist[0], t), lerp(elbow[1], wrist[1], t) + up, lerp(elbow[2], wrist[2], t)]
  return (
    <>
      <Limb a={elbow} b={wrist} r={0.034} color={skin} />
      <group matrix={hand} matrixAutoUpdate={false}>
        {cards ? <Grip s={s} skin={skin} /> : <Rest s={s} skin={skin} />}
      </group>
      {s === 1 && (
        <>
          <Limb a={along(0.74)} b={along(0.83)} r={0.039} r2={0.039} color="#6b3d28" />
          <Toon position={along(0.785, 0.038)} scale={[1, 0.45, 1]} rotation-z={-0.3} color="#f3ead6">
            <sphereGeometry args={[0.021, 16, 10]} />
          </Toon>
        </>
      )}
    </>
  )
}

/** Saia de quem está sentada: cobre o colo e, se longa, desce até o tornozelo. */
function Skirt({ long, ...cloth }: { long: boolean; map?: Texture; color?: string }) {
  return (
    <>
      <Toon geometry={rbox(0.42, 0.2, 0.44, 0.09)} position={[0, 0.035, 0.13]} {...cloth} />
      {long && <Toon geometry={rbox(0.42, 0.5, 0.17, 0.08)} position={[0, -0.13, 0.335]} {...cloth} />}
    </>
  )
}

function Legs({ s, skin, shorts }: { s: number; skin: string; shorts: boolean }) {
  const x = s * 0.125
  return (
    <>
      {shorts && <Limb a={[s * 0.09, 0.02, 0]} b={[x, 0.03, 0.31]} r={0.088} r2={0.086} color="#b79c6c" />}
      <Limb a={[s * 0.115, 0.03, 0.2]} b={[x, 0.02, 0.35]} r={0.05} color={skin} />
      <Limb a={[x, 0, 0.36]} b={[x, -0.41, 0.33]} r={0.037} color={skin} />
      {/* chinelo de dedo */}
      <Limb a={[x, -0.446, 0.33]} b={[s * 0.135, -0.452, 0.45]} r={0.032} color={skin} />
      <Toon geometry={rbox(0.095, 0.024, 0.24, 0.011)} position={[s * 0.131, -0.486, 0.4]} rotation-y={s * 0.08} color="#3c5f9a" />
      {[-1, 1].map((k) => (
        <Limb key={k} a={[s * 0.135, -0.422, 0.46]} b={[s * 0.131 + k * 0.042, -0.462, 0.385]} r={0.008} color="#2f4d80" ink={false} />
      ))}
    </>
  )
}

interface PersonProps {
  look: Look
  mood: Mood
  active: boolean
  seed: number
  cards: number
}

export function Person({ look, mood, active, seed, cards }: PersonProps) {
  const [skin] = colorsOf('skin', look)
  const [hair] = colorsOf('hairColor', look)
  const colors = colorsOf('shirt', look)
  const woman = isWoman(look)
  const outfit = woman ? look.outfit : 0
  const dress = outfit >= 2
  const shirt = useMemo(() => (dress ? dressMap : shirtMap)(colors, skin), [colors, skin, dress])
  const cloth = useMemo(() => clothMap(colors), [colors])
  useEffect(() => () => shirt.dispose(), [shirt])
  useEffect(() => () => cloth.dispose(), [cloth])

  const body = useRef<Group>(null!)
  const head = useRef<Group>(null!)
  useFrame(({ clock }) => {
    if (reducedMotion) return
    const t = clock.elapsedTime + seed * 1.7
    body.current.rotation.x = Math.sin(t * 1.2) * 0.012 + (active ? 0.05 : 0.01)
    body.current.position.y = 0.5 + (mood === 'laugh' ? Math.abs(Math.sin(t * 7)) * 0.03 : 0)
    head.current.rotation.set(active ? 0.13 : 0.03 + Math.sin(t * 0.8) * 0.03, Math.sin(t * 0.45) * (active ? 0.06 : 0.22), Math.sin(t * 0.6) * 0.04 + (mood === 'puzzled' ? 0.1 : 0))
  })

  return (
    <group ref={body} position-y={0.5}>
      <Toon geometry={woman ? TORSO_WOMAN : TORSO} scale={[1.1, 1, 0.76]} map={shirt} />
      <Limb a={[0, 0.41, -0.005]} b={[0, 0.54, 0.01]} r={0.054} color={skin} />
      {/* key: o material não troca cor lisa por textura depois de montado */}
      {outfit > 0 && <Skirt key={outfit} long={outfit === 3} {...(dress ? { map: cloth } : { color: colors[3] })} />}
      {/* gola */}
      {!dress && [-1, 1].map((s) => (
        <Toon key={s} geometry={rbox(0.05, 0.12, 0.014, 0.006)} position={[s * 0.066, 0.412, 0.078]} rotation={[-0.72, s * 0.5, s * 0.5]} color={colors[0]} />
      ))}
      {[-1, 1].map((s) => (
        <group key={s}>
          {dress ? (
            <Limb a={[s * 0.16, 0.335, 0]} b={[s * 0.24, 0.22, 0.045]} r={0.047} color={skin} />
          ) : (
            <>
              <Limb a={[s * 0.165, 0.335, 0]} b={[s * 0.262, 0.19, 0.055]} r={0.066} r2={0.08} map={cloth} />
              <Toon position={[s * 0.165, 0.337, 0]} map={cloth}>
                <sphereGeometry args={[0.066, 18, 14]} />
              </Toon>
            </>
          )}
          <Limb a={[s * 0.22, 0.25, 0.03]} b={[s * 0.283, 0.155, 0.075]} r={0.041} color={skin} />
          <Forearm s={s} skin={skin} cards={cards} />
          <Legs s={s} skin={skin} shorts={!outfit} />
        </group>
      ))}
      <Fan n={cards} />
      {look.jewel === 1 &&
        Array.from({ length: 11 }, (_, i) => {
          const a = ((i - 5) / 5) * 1.3
          return (
            <Toon key={i} position={[Math.sin(a) * 0.082, 0.425 - Math.cos(a) * 0.05, 0.022 + Math.cos(a) * 0.09]} color="#ffd257" ink={false}>
              <sphereGeometry args={[0.013, 10, 8]} />
            </Toon>
          )
        })}

      <group ref={head} position-y={0.675} scale-x={woman ? 0.93 : 1}>
        <Toon geometry={HEAD} color={skin} />
        <Face mood={mood} brow={hair} seed={seed} woman={woman} />
        <Limb a={[0, 0.022, 0.134]} b={[0, -0.018, 0.156]} r={0.0135} color={skin} ink={false} />
        <Toon position={[0, -0.022, 0.156]} scale={[1, 0.88, 0.95]} color={skin}>
          <sphereGeometry args={[0.025, 18, 14]} />
        </Toon>
        {[-1, 1].map((s) => (
          <group key={s}>
            <Toon position={[s * 0.02, -0.027, 0.147]} color={skin} ink={false}>
              <sphereGeometry args={[0.0145, 12, 10]} />
            </Toon>
            <Toon position={[s * 0.13, -0.004, -0.008]} rotation-y={s * -0.35} scale={[0.42, 1, 0.68]} color={skin}>
              <sphereGeometry args={[0.044, 18, 14]} />
            </Toon>
            {look.jewel === 1 && (
              <Toon position={[s * 0.138, -0.058, 0]} color="#ffd257" ink={false}>
                <sphereGeometry args={[0.013, 10, 8]} />
              </Toon>
            )}
            {!woman && look.face > 0 && <Limb a={[s * 0.012, -0.05, 0.146]} b={[s * 0.056, -0.066, 0.122]} r={0.0135} color={hair} />}
          </group>
        ))}
        {!woman && look.face === 2 && <Toon geometry={BEARD} color={hair} />}
        <Hair look={look} color={hair} />
        {look.glasses > 0 && <Glasses dark={look.glasses === 2} />}
        {look.hat === 1 && <StrawHat />}
        {look.hat === 2 && <Cap />}
      </group>
    </group>
  )
}
