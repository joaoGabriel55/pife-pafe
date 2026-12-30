import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import { BufferGeometry, DoubleSide, Float32BufferAttribute, type Matrix4, MeshStandardMaterial } from 'three'
import { day } from './day'
import { Instances } from './Instances'
import { Bush, Palm } from './Plants'
import { Clay, rbox, Toon } from './toon'
import { beam, matrix, paint, seeded } from './util'

type V3 = [number, number, number]

/** Piso do estacionamento, um pouco abaixo da varanda. */
const YARD_Y = -1.2
const YARD_HALF = 11
const YARD_END = -12
const GATE_X = -3.7
const GATE_HALF = 1.7
const BEACH_Z = -103
/** A ladeira desce menos que a linha de visão por cima da mureta: assim a rua inteira aparece da mesa. */
const groundY = (z: number) => YARD_Y - 0.1 + Math.min(0, z - YARD_END) * 0.13
const streetX = (z: number) => GATE_X + (z - YARD_END) * 0.266
/** Altura dos olhos de quem está à mesa; os telhados ficam abaixo dela para o mar aparecer. */
const EYE = { y: 1.66, z: 1.95 }

/** Faixa que acompanha a rua, de x0 a x1 a partir do eixo dela. */
function strip(x0: number, x1: number, lift: number) {
  const [a, b] = [YARD_END + 0.15, BEACH_Z]
  const p = (off: number, z: number): V3 => [streetX(z) + off, groundY(z) + lift, z]
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute([p(x0, a), p(x1, a), p(x1, b), p(x0, a), p(x1, b), p(x0, b)].flat(), 3))
  g.computeVertexNormals()
  return g
}

// Janelas que acendem com a lâmpada da varanda.
export const glass = new MeshStandardMaterial({ color: '#35505c', emissive: '#ffc766', emissiveIntensity: 0, roughness: 0.4 })

/** Rua com casas dos dois lados, do portão até a praia. */
function Street() {
  useFrame(() => void (glass.emissiveIntensity = day.lamp * 1.3))
  const roads = useMemo(() => ({ walk: strip(-3.5, 3.5, 0.05), road: strip(-2.5, 2.5, 0.12) }), [])
  const { walls, tones, roofs, tiles, windows, doors, trees, greens } = useMemo(() => {
    const rnd = seeded(77)
    const walls: Matrix4[] = []
    const tones: string[] = []
    const roofs: Matrix4[] = []
    const tiles: string[] = []
    const windows: Matrix4[] = []
    const doors: Matrix4[] = []
    const trees: Matrix4[] = []
    const greens: string[] = []
    const pick = (list: string[]) => list[Math.floor(rnd() * list.length)]
    for (let z = -20; z > BEACH_Z + 6; z -= 8.5)
      for (const side of [-1, 1])
        for (let col = 0; col < 7; col++) {
          const w = 4.6 + rnd() * 1.6
          const x = streetX(z) + side * (4 + w / 2 + col * 8 + rnd())
          const at = z + (rnd() - 0.5) * 2
          const ground = groundY(at)
          const treeSize = 0.8 + rnd() * 0.7
          trees.push(matrix([x + side * (w / 2 + 1.1), ground + treeSize * 0.7, at + 1], [rnd() * 3, rnd() * 3, 0], [treeSize, treeSize, treeSize]))
          greens.push(pick(['#4f9a3a', '#6cb544', '#3c8440']))
          const roof = 1
          const h = Math.min(2.7 + (rnd() > 0.6 ? 1.8 : 0), EYE.y - (EYE.z - at) * 0.075 - roof - ground)
          if (h < 2) continue
          walls.push(matrix([x, ground + h / 2 - 0.4, at], [0, 0, 0], [w, h + 0.8, 5]))
          tones.push(pick(['#f3b35c', '#ea7f5a', '#f6e3bd', '#5fb3a6', '#e8a0a0', '#7fb2d6', '#f7f2e8']))
          roofs.push(matrix([x, ground + h + roof / 2, at], [0, 0, 0], [w + 0.7, roof, 5.7]))
          tiles.push(pick(['#c65c35', '#d2683d', '#b9502c']))
          for (let y = ground + 1.6; y < ground + h; y += 1.8)
            for (const dx of [-w * 0.3, w * 0.3]) windows.push(matrix([x + dx, y, at + 2.52], [0, 0, 0], [0.9, 0.9, 0.08]))
          doors.push(matrix([x, ground + 0.95, at + 2.52], [0, 0, 0], [0.9, 1.9, 0.08]))
        }
    return { walls, tones, roofs, tiles, windows, doors, trees, greens }
  }, [])
  // Pirâmide de base 1x1 alinhada aos eixos: telhado de quatro águas.
  const hip = useMemo(() => {
    const g = new BufferGeometry()
    const [a, b, c, d, top] = [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [0, 0.5, 0]]
    g.setAttribute('position', new Float32BufferAttribute([a, b, top, b, c, top, c, d, top, d, a, top].flat(), 3))
    g.computeVertexNormals()
    return g
  }, [])
  return (
    <>
      <mesh geometry={roads.walk}>
        <meshStandardMaterial color="#cdbb9d" roughness={1} side={DoubleSide} />
      </mesh>
      <mesh geometry={roads.road}>
        <meshStandardMaterial color="#77706c" roughness={1} side={DoubleSide} />
      </mesh>
      <Instances at={walls} colors={tones}>
        <boxGeometry />
        <meshStandardMaterial roughness={0.9} />
      </Instances>
      <Instances at={roofs} colors={tiles}>
        <primitive object={hip} attach="geometry" />
        <meshStandardMaterial roughness={0.9} flatShading />
      </Instances>
      <Instances at={windows}>
        <boxGeometry />
        <primitive object={glass} attach="material" />
      </Instances>
      <Instances at={doors}>
        <boxGeometry />
        <meshStandardMaterial color="#7a4526" roughness={0.9} />
      </Instances>
      <Instances at={trees} colors={greens}>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial roughness={0.9} flatShading />
      </Instances>
    </>
  )
}

/** Carro da família, de frente para a varanda. `tall` = perua; `shade`: cor da sombra quando o chão não é o calçamento. */
export function Car({ at, yaw, color, tall, shade }: { at: V3; yaw: number; color: string; tall?: boolean; shade?: string }) {
  const cabin = tall ? 0.72 : 0.56
  const length = tall ? 2.9 : 1.9
  return (
    <group position={at} rotation-y={yaw}>
      {/* a sombra do sol só cobre a varanda: esta é pintada */}
      <mesh rotation-x={-Math.PI / 2} position-y={0.02} scale={[1.15, 2.2, 1]}>
        <circleGeometry args={[1, 24]} />
        {shade ? <meshStandardMaterial color={shade} roughness={1} /> : <meshBasicMaterial color="#2b1720" transparent opacity={0.4} depthWrite={false} />}
      </mesh>
      <Toon geometry={rbox(1.7, 0.6, 3.9, 0.18)} position-y={0.62} color={color} />
      <Toon geometry={rbox(1.5, cabin, length, 0.16)} position={[0, 0.86 + cabin / 2, -0.25]} color={tall ? '#fbf3e2' : color} />
      <Clay geometry={rbox(1.28, cabin * 0.62, 0.06, 0.02)} position={[0, 0.88 + cabin / 2, length / 2 - 0.25]} color="#39525e" />
      {[-1, 1].map((s) => (
        <group key={s}>
          <Clay geometry={rbox(0.06, cabin * 0.58, length * 0.78, 0.02)} position={[s * 0.74, 0.88 + cabin / 2, -0.25]} color="#39525e" />
          <Toon position={[s * 0.58, 0.7, 1.94]} rotation-x={Math.PI / 2} color="#fff3c4">
            <cylinderGeometry args={[0.14, 0.14, 0.08, 16]} />
          </Toon>
          {[-1.2, 1.2].map((z) => (
            <Toon key={z} position={[s * 0.78, 0.33, z]} rotation-z={Math.PI / 2} color="#2d2a30">
              <cylinderGeometry args={[0.33, 0.33, 0.22, 18]} />
            </Toon>
          ))}
        </group>
      ))}
      <Clay geometry={rbox(1.66, 0.14, 0.12, 0.05)} position={[0, 0.42, 1.98]} color="#e9e4da" />
      <Clay geometry={rbox(0.7, 0.16, 0.06, 0.02)} position={[0, 0.62, 1.95]} color="#4a4044" />
    </group>
  )
}

/** Portão de ferro de duas folhas, aberto para dentro. */
function Gate() {
  const bars = useMemo(() => {
    const leaf: Matrix4[] = []
    const w = GATE_HALF - 0.08
    for (let i = 0; i <= 7; i++) leaf.push(beam([(i / 7) * w, 0.08, 0], [(i / 7) * w, 1.15 + Math.sin((i / 7) * (Math.PI / 2)) * 0.25, 0], 0.045))
    for (const y of [0.16, 1.05]) leaf.push(beam([0, y, 0], [w, y, 0], 0.06))
    return leaf
  }, [])
  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s} position={[GATE_X + s * GATE_HALF, YARD_Y, YARD_END]}>
          <Toon geometry={rbox(0.42, 1.6, 0.42, 0.05)} position={[s * 0.21, 0.8, 0]} color="#f7f2e8" />
          <Toon geometry={rbox(0.56, 0.12, 0.56, 0.04)} position={[s * 0.21, 1.64, 0]} color="#b8351f" />
          <mesh position={[s * 0.21, 1.84, 0]} material={lampGlass}>
            <sphereGeometry args={[0.14, 16, 12]} />
          </mesh>
          <group rotation-y={s > 0 ? Math.PI + 1.1 : -1.1}>
            <Instances at={bars}>
              <boxGeometry />
              <meshStandardMaterial color="#0b8f86" roughness={0.6} />
            </Instances>
          </group>
        </group>
      ))}
    </>
  )
}
const lampGlass = new MeshStandardMaterial({ color: '#fff4d8', emissive: '#ffc766', emissiveIntensity: 0 })

/** Estacionamento da casa, entre a varanda e a rua. */
function Yard() {
  useFrame(() => void (lampGlass.emissiveIntensity = day.lamp * 1.6))
  const paving = useMemo(
    () =>
      paint(512, 512, (g, rnd) => {
        g.fillStyle = '#a08a70'
        g.fillRect(0, 0, 512, 512)
        for (let y = 0; y < 8; y++)
          for (let x = -1; x < 8; x++) {
            g.fillStyle = ['#cdb797', '#c4ac8a', '#d6c2a4', '#bda585'][Math.floor(rnd() * 4)]
            g.beginPath()
            g.roundRect(x * 64 + (y % 2) * 32 + 2, y * 64 + 2, 60, 60, 8)
            g.fill()
          }
      }, 4),
    [],
  )
  const depth = -2.9 - YARD_END
  const wall = (x0: number, x1: number) => (
    <group key={x0} position={[(x0 + x1) / 2, YARD_Y, YARD_END]}>
      <Toon geometry={rbox(x1 - x0, 0.42, 0.24, 0.04)} position-y={0.2} color="#f7f2e8" />
      <Toon geometry={rbox(x1 - x0, 0.08, 0.36, 0.03)} position-y={0.43} color="#b8351f" />
    </group>
  )
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[0, YARD_Y, YARD_END + depth / 2]}>
        <planeGeometry args={[YARD_HALF * 2, depth]} />
        <meshStandardMaterial map={paving} roughness={0.95} />
      </mesh>
      {wall(-YARD_HALF, GATE_X - GATE_HALF - 0.4)}
      {wall(GATE_X + GATE_HALF + 0.4, YARD_HALF)}
      <Gate />
      <Car at={[1.6, YARD_Y, -8.6]} yaw={0.12} color="#d8432f" />
      <Car at={[3.85, YARD_Y, -9]} yaw={-0.1} color="#2f86a8" tall />
    </>
  )
}

export function Hillside() {
  const slope = Math.atan(0.13)
  const run = YARD_END - BEACH_Z
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[0, YARD_Y - 0.1, YARD_END + 10]}>
        <planeGeometry args={[320, 20]} />
        <meshStandardMaterial color="#7da650" roughness={1} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2 - slope} position={[0, groundY(YARD_END - run / 2), YARD_END - run / 2]}>
        <planeGeometry args={[320, run / Math.cos(slope)]} />
        <meshStandardMaterial color="#7da650" roughness={1} />
      </mesh>
      <Street />
      <Yard />
      <Bush at={[-9.2, YARD_Y, -10.6]} size={1.3} seed={31} flower="#ff4f8b" />
      <Bush at={[8.2, YARD_Y, -11]} size={1.3} seed={32} flower="#ff6f91" />
      <Palm at={[-7.3, YARD_Y, -11.2]} height={4.4} lean={-0.8} seed={1} />
      <Palm at={[7, YARD_Y, -11.2]} height={4.6} lean={0.9} seed={3} />
      {([[-17, -26, 6], [11, -34, 6.5], [-33, -62, 7.5], [2, -66, 7], [26, -52, 7]] as const).map(([x, z, height], i) => (
        <Palm key={x} at={[x, groundY(z), z]} height={height} lean={i % 2 ? 1.2 : -1.1} seed={i + 4} />
      ))}
      {([[-44, 7], [-19, 8], [-8, 7], [14, 8], [31, 7]] as const).map(([x, height], i) => (
        <Palm key={x} at={[x, groundY(BEACH_Z), BEACH_Z - 1]} height={height} lean={i % 2 ? -1.3 : 1.3} seed={i + 12} />
      ))}
    </>
  )
}
