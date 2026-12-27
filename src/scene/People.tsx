import { useFrame, useLoader } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BufferGeometry, CanvasTexture, Float32BufferAttribute, type Group, MathUtils, type Mesh, Quaternion, SRGBColorSpace, type Texture, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { colorsOf, isWoman, type Look } from '../../shared/look'
import { Fan, gripOf, REST, toBody } from './Fan'
import { drawFace, FACE_SIZE, type Mood } from './face'
import { Limb, Toon } from './toon'
import { paint, reducedMotion } from './util'

/** Peças esculpidas por `tools/characters.py`. */
const PARTS = '/characters.glb'
useLoader.preload(GLTFLoader, PARTS)

type V3 = [number, number, number]
const { lerp } = MathUtils

function useParts() {
  const { nodes } = useLoader(GLTFLoader, PARTS)
  return (name: string) => {
    const { geometry } = nodes[name] as Mesh
    // o arquivo vem sem normais para pesar menos
    if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals()
    return geometry
  }
}

/** Uma peça, pintada com cor lisa ou com a estampa `cloth`. */
function Part({ name, ...toon }: { name: string } & Omit<Parameters<typeof Toon>[0], 'name'>) {
  return <Toon geometry={useParts()(name)} {...toon} />
}

/** Um hibisco de raio `s` na origem. */
function flower(g: CanvasRenderingContext2D, s: number, [petal, heart, leaf]: string[]) {
  const oval = (a: number, at: number, long: number, wide: number) => {
    g.beginPath()
    g.ellipse(Math.cos(a) * s * at, Math.sin(a) * s * at, s * long, s * wide, a, 0, 7)
    g.fill()
  }
  g.fillStyle = leaf
  for (const a of [0.3, 0.75, 1.2]) oval(a, 1.35, 0.95, 0.24)
  g.fillStyle = petal
  for (let p = 0; p < 5; p++) oval((p * Math.PI * 2) / 5, 0.6, 0.62, 0.45)
  g.fillStyle = heart
  oval(0, 0, 0.26, 0.26)
}

/** Hibiscos e folhas sobre fundo liso. */
function flowers(g: CanvasRenderingContext2D, rnd: () => number, [base, petalA, petalB, leaf]: string[], n: number) {
  const { width: w, height: h } = g.canvas
  g.fillStyle = base
  g.fillRect(0, 0, w, h)
  for (let i = 0; i < n; i++) {
    const [x, y, s] = [rnd() * w, rnd() * h, 13 + rnd() * 10]
    const spin = rnd() * 6
    // repete além da borda: a estampa emenda consigo mesma
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
      if (x + dx < -40 || x + dx > w + 40 || y + dy < -40 || y + dy > h + 40) continue
      g.save()
      g.translate(x + dx, y + dy)
      g.rotate(spin)
      flower(g, s, i % 3 ? [petalA, petalB, leaf] : [petalB, petalA, leaf])
      g.restore()
    }
  }
}

const clothMap = (colors: string[]) => paint(256, 256, (g, rnd) => flowers(g, rnd, colors, 17))

/** Recorte da frente de cada cabeça com a textura projetada de frente. */
const faces = new WeakMap<BufferGeometry, BufferGeometry>()
function faceOf(head: BufferGeometry) {
  let face = faces.get(head)
  if (!face) {
    const pos = head.getAttribute('position')
    const uv: number[] = []
    for (let i = 0; i < pos.count; i++) uv.push(pos.getX(i) / FACE_SIZE + 0.5, pos.getY(i) / FACE_SIZE + 0.5)
    const all = head.getIndex()!.array
    const index: number[] = []
    for (let i = 0; i < all.length; i += 3) if ([0, 1, 2].every((k) => pos.getZ(all[i + k]) > 0.015)) index.push(all[i], all[i + 1], all[i + 2])
    face = new BufferGeometry()
    face.setAttribute('position', pos)
    face.setAttribute('normal', head.getAttribute('normal'))
    face.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    face.setIndex(index)
    faces.set(head, face)
  }
  return face
}

function Hair({ look, color }: { look: Look; color: string }) {
  if (look.hair === 5) return null
  const name = look.hair === 0 ? (isWoman(look) ? 'hair_0_woman' : 'hair_0_man') : look.hair === 2 && look.hat ? 'hair_2_hat' : `hair_${look.hair}`
  return (
    <>
      <Part name={name} color={color} />
      {look.hair === 3 && <Part name="bun" position={look.hat ? [0, 0, -0.19] : [0, 0.19, -0.075]} color={color} />}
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
  const part = useParts()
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
    <mesh geometry={faceOf(part(woman ? 'head_woman' : 'head_man'))} receiveShadow>
      <meshLambertMaterial map={map} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} emissive="#fff" emissiveMap={map} emissiveIntensity={0.25} />
    </mesh>
  )
}

/** Comprimento da peça `forearm`. */
const FOREARM = 0.25
/** Antebraço do cotovelo até a mão, com o relógio no braço esquerdo. */
function Forearm({ s, skin, cards }: { s: number; skin: string; cards: number }) {
  const { hand, wrist, turn, length, elbow } = useMemo(() => {
    const elbow: V3 = [s * 0.283, 0.155, 0.075]
    const hand = cards ? gripOf(s, cards) : REST(s)
    const wrist = cards ? toBody(hand, s * 0.03, -0.034, -0.042) : toBody(hand, 0, 0.004, -0.03)
    const dir = new Vector3(...wrist).sub(new Vector3(...elbow))
    const length = dir.length()
    return { hand, wrist, elbow, length, turn: new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.normalize()) }
  }, [s, cards])
  const along = (t: number, up = 0): V3 => [lerp(elbow[0], wrist[0], t), lerp(elbow[1], wrist[1], t) + up, lerp(elbow[2], wrist[2], t)]
  return (
    <>
      <Part name="forearm" position={elbow} quaternion={turn} scale={[1, length / FOREARM, 1]} color={skin} />
      <group matrix={hand} matrixAutoUpdate={false}>
        <Part name={cards ? 'hand_grip' : 'hand_rest'} scale-x={s} color={skin} />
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
  const who = woman ? 'woman' : 'man'
  const cloth = useMemo(() => clothMap(colors), [colors])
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
      <Part name={`body_${who}`} color={skin} />
      <Part name="legs" color={skin} />
      <Part name="sandals" color="#3c5f9a" />
      <Part name="straps" color="#2f4d80" ink={false} />
      {dress ? (
        <Part name="dress" cloth={cloth} />
      ) : (
        <>
          <Part name={`shirt_${who}`} cloth={cloth} />
          <Part name={`collar_${who}`} color={colors[0]} />
          <Part name={`buttons_${who}`} color="#fffaf0" ink={false} />
        </>
      )}
      {outfit === 0 && <Part name="shorts" color="#b79c6c" />}
      {/* key: o material não troca cor lisa por estampa depois de montado */}
      {outfit > 0 && <Part key={outfit} name={outfit === 3 ? 'skirt_long' : 'skirt_short'} {...(dress ? { cloth } : { color: colors[3] })} />}
      {[-1, 1].map((s) => (
        <Forearm key={s} s={s} skin={skin} cards={cards} />
      ))}
      <Fan n={cards} />
      {look.jewel === 1 && <Part name={`necklace_${who}`} color="#ffd257" ink={false} />}

      <group ref={head} position-y={0.675}>
        <Part name={`head_${who}`} color={skin} />
        <Face mood={mood} brow={hair} seed={seed} woman={woman} />
        {look.jewel === 1 &&
          [-1, 1].map((s) => (
            <Toon key={s} position={[s * 0.136, -0.058, -0.004]} color="#ffd257" ink={false}>
              <sphereGeometry args={[0.013, 12, 10]} />
            </Toon>
          ))}
        {!woman && look.face > 0 && <Part name="mustache" color={hair} />}
        {!woman && look.face === 2 && <Part name="beard" color={hair} />}
        <Hair look={look} color={hair} />
        {look.glasses > 0 && <Glasses dark={look.glasses === 2} />}
        {look.hat === 1 && <StrawHat />}
        {look.hat === 2 && <Cap />}
      </group>
    </group>
  )
}
