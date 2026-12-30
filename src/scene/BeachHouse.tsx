import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import { BufferGeometry, Float32BufferAttribute, type Matrix4 } from 'three'
import { bounce, day } from './day'
import { Car, glass } from './Hillside'
import { Instances } from './Instances'
import { Bush, Palm, Pot } from './Plants'
import { Clay, rbox, Toon } from './toon'
import { beam, matrix, seeded } from './util'
import { FRONT, HALF, Hammock, Roof, StringLights } from './Veranda'

type V3 = [number, number, number]
const WOOD = '#5e3423'
const BRICKS = ['#b4553a', '#a34830', '#c0644a', '#96412c']

/** Pilastras de tijolo [x, z]; as da esquerda seguram a rede. */
const PILLARS = [[-3.05, FRONT], [2.95, FRONT], [-4, -0.2], [4, -0.2]] as const

/** Tijolos de verdade em volta de um miolo de argamassa: fiadas de dois, ora lado a lado, ora de comprido. */
function Pillars() {
  const { bricks, tones } = useMemo(() => {
    const rnd = seeded(41)
    const bricks: Matrix4[] = []
    const tones: string[] = []
    for (const [x, z] of PILLARS)
      for (let row = 0; row < 17; row++)
        for (const s of [-1, 1]) {
          const y = 0.075 + row * 0.15
          bricks.push(row % 2 ? matrix([x + s * 0.104, y, z], [0, 0, 0], [0.192, 0.132, 0.4]) : matrix([x, y, z + s * 0.104], [0, 0, 0], [0.4, 0.132, 0.192]))
          tones.push(BRICKS[Math.floor(rnd() * 4)])
        }
    return { bricks, tones }
  }, [])
  return (
    <>
      {PILLARS.map(([x, z]) => (
        <Clay key={x} position={[x, 1.29, z]} color="#d8bd9c">
          <boxGeometry args={[0.37, 2.58, 0.37]} />
        </Clay>
      ))}
      <Instances at={bricks} colors={tones} shadow>
        <boxGeometry />
        <meshStandardMaterial ref={bounce(0.06)} roughness={0.9} emissive="#f4b860" />
      </Instances>
    </>
  )
}

/** Mureta creme com friso verde-água e tampo de madeira, de x0 a x1. */
function Rail({ x0, x1 }: { x0: number; x1: number }) {
  const w = x1 - x0
  return (
    <group position={[(x0 + x1) / 2, 0, FRONT]}>
      <mesh geometry={rbox(w, 0.36, 0.22, 0.03)} position-y={0.17} castShadow receiveShadow>
        <meshStandardMaterial ref={bounce(0.22)} color="#f3dcbc" roughness={0.95} emissive="#ffe6cc" />
      </mesh>
      <Toon geometry={rbox(w, 0.08, 0.28, 0.025)} position-y={0.37} color="#3fa79c" />
      <Toon geometry={rbox(w, 0.08, 0.4, 0.03)} position-y={0.45} color={WOOD} />
    </group>
  )
}

/** Canga listrada pendurada na mureta. */
function Cloth() {
  const { strips, tones } = useMemo(() => {
    const strips: Matrix4[] = []
    const tones: string[] = []
    for (let i = 0; i < 11; i++) {
      const x = 1.15 + i * 0.075
      const drop = 0.34 + (i % 2) * 0.012
      strips.push(matrix([x, 0.5, FRONT], [0, 0, 0], [0.076, 0.016, 0.44]), matrix([x, 0.5 - drop / 2, FRONT + 0.215], [0, 0, 0], [0.076, drop, 0.016]))
      const tone = ['#d8405f', '#ffb052', '#8f2f56', '#f3dcbc'][i % 4]
      tones.push(tone, tone)
    }
    return { strips, tones }
  }, [])
  return (
    <Instances at={strips} colors={tones} shadow>
      <boxGeometry />
      <meshStandardMaterial roughness={1} />
    </Instances>
  )
}

/** Varanda de telha e tijolo, de piso claro. */
export function Porch() {
  const { tiles, tones } = useMemo(() => {
    const rnd = seeded(9)
    const tiles: Matrix4[] = []
    const tones: string[] = []
    const size = 0.59
    for (let x = 0; x < 16; x++)
      for (let z = 0; z < 14; z++) {
        tiles.push(matrix([-4.43 + x * size, 0.004, -2.8 + z * size], [-Math.PI / 2, 0, 0], [size - 0.028, size - 0.028, 1]))
        tones.push(['#e3cfb6', '#dcc6ab', '#e8d6bf', '#d8c0a4'][Math.floor(rnd() * 4)])
      }
    return { tiles, tones }
  }, [])
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 1]} receiveShadow>
        <planeGeometry args={[9.4, 8.2]} />
        <meshStandardMaterial color="#a58c74" roughness={0.9} />
      </mesh>
      <Instances at={tiles} colors={tones} shadow>
        <planeGeometry />
        <meshStandardMaterial roughness={0.7} />
      </Instances>
      <Clay position={[0, -1.9, FRONT]} color="#8d7a68">
        <boxGeometry args={[9.4, 3.78, 0.3]} />
      </Clay>
      <Pillars />
      <Rail x0={-HALF - 0.15} x1={-3.25} />
      <Rail x0={-2.85} x1={2.75} />
      <Rail x0={3.15} x1={HALF + 0.15} />
      <Cloth />
      <Hammock />
      <StringLights />
      <Pot at={[-2.35, 0.49, FRONT]} seed={2} />
      <Pot at={[2.45, 0.49, FRONT]} size={1.1} seed={3} />
      <Roof wood={WOOD} eave />
    </>
  )
}

/** Começo da rua e fim da terra, no eixo z. */
const NEAR = -4
const END = -112
const landY = (z: number) => -1.3 + Math.min(0, z + 14) * 0.018
const streetX = (z: number) => -2.5 + (z + 12) * 0.12
const coastX = (z: number) => -13.5 + (z + 12) * 0.14 + Math.sin(z * 0.11) * 1.2

/** Faixa que corre da varanda para o fundo, entre as linhas `a` (esquerda) e `b` (direita). */
function ribbon(a: (z: number) => [number, number], b: (z: number) => [number, number]) {
  const pos: number[] = []
  const N = 36
  const p = (line: typeof a, z: number): V3 => [...line(z), z]
  for (let i = 0; i < N; i++) {
    const [z0, z1] = [i, i + 1].map((k) => NEAR + ((END - NEAR) * k) / N)
    pos.push(...p(a, z0), ...p(b, z0), ...p(b, z1), ...p(a, z0), ...p(b, z1), ...p(a, z1))
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

function Land() {
  const parts = useMemo(
    () => [
      { color: '#e6c28c', g: ribbon((z) => [coastX(z), landY(z)], (z) => [streetX(z) + 5, landY(z)]) },
      { color: '#93a855', g: ribbon((z) => [streetX(z) + 5, landY(z)], () => [230, -1.3]) },
      // a areia molhada desce até sumir na água, com um fio de espuma na beira
      { color: '#c99d68', g: ribbon((z) => [coastX(z) - 7, -4.1], (z) => [coastX(z), landY(z)]) },
      { color: '#fbf4e4', g: ribbon((z) => [coastX(z) - 7.4 + Math.sin(z * 0.9) * 0.5, -3.54], (z) => [coastX(z) - 5.4 + Math.sin(z * 0.6) * 0.5, -3.5]) },
      { color: '#c59c6c', g: ribbon((z) => [streetX(z) - 2.4, landY(z) + 0.05], (z) => [streetX(z) + 2.4, landY(z) + 0.05]) },
    ],
    [],
  )
  return parts.map(({ color, g }) => (
    <mesh key={color} geometry={g}>
      <meshStandardMaterial color={color} roughness={1} />
    </mesh>
  ))
}

type House = { x: number; z: number; w: number; h: number; d: number; rise: number; wall: string; roof: string; /** Empena de frente para a varanda. */ gable?: boolean }
const NEARBY: House[] = [
  { x: -8, z: -17, w: 3.8, h: 1.7, d: 3.4, rise: 0.55, wall: '#2f8f9c', roof: '#c9482f' },
  { x: 3.6, z: -20.5, w: 5.4, h: 2, d: 4, rise: 0.8, wall: '#d9694a', roof: '#a8432b' },
  { x: 10, z: -26, w: 7, h: 3, d: 6, rise: 1.4, wall: '#5fb3a6', roof: '#d9e2d3', gable: true },
  { x: 14.6, z: -18.5, w: 5, h: 2.7, d: 5, rise: 1.1, wall: '#f3b98a', roof: '#d2683d' },
  { x: -11, z: -47, w: 5, h: 2.6, d: 5, rise: 1.1, wall: '#f6e3bd', roof: '#c65c35', gable: true },
]

function Houses() {
  useFrame(() => void (glass.emissiveIntensity = day.lamp * 1.3))
  const { walls, tones, slabs, tiles, ends, endTones, windows, doors } = useMemo(() => {
    const rnd = seeded(58)
    const pick = (list: string[]) => list[Math.floor(rnd() * list.length)]
    const all = [...NEARBY]
    for (let z = -37; z > END + 6; z -= 10)
      for (let col = 0; col < 6; col++)
        all.push({
          x: streetX(z) + 7 + col * 9.5 + rnd() * 2, z: z + rnd() * 3, w: 4.8 + rnd() * 1.8, h: 2.5 + rnd() * 1.1, d: 5, rise: 1 + rnd() * 0.4,
          wall: pick(['#f3b35c', '#ea7f5a', '#f6e3bd', '#5fb3a6', '#e8a0a0', '#7fb2d6', '#f7f2e8']), roof: pick(['#c65c35', '#d2683d', '#b9502c']), gable: rnd() > 0.6,
        })
    const [walls, slabs, ends, windows, doors]: Matrix4[][] = [[], [], [], [], []]
    const [tones, tiles, endTones]: string[][] = [[], [], []]
    for (const { x, z, w, h, d, rise, wall, roof, gable } of all) {
      const ground = landY(z)
      walls.push(matrix([x, ground + h / 2 - 0.3, z], [0, 0, 0], [w, h + 0.6, d]))
      tones.push(wall)
      // o telhado é montado com a cumeeira no eixo z e girado quando ela corre de lado
      const [span, run] = gable ? [w, d] : [d, w]
      const base = matrix([x, ground + h, z], [0, gable ? 0 : Math.PI / 2, 0])
      const tilt = Math.atan(rise / (span / 2))
      const len = span / 2 / Math.cos(tilt) + 0.45
      for (const s of [-1, 1]) {
        slabs.push(matrix([(s * Math.cos(tilt) * len) / 2, rise + 0.06 - (Math.sin(tilt) * len) / 2, 0], [0, 0, -s * tilt], [len, 0.14, run + 0.7]).premultiply(base))
        tiles.push(roof)
      }
      ends.push(matrix([0, rise / 2, 0], [0, 0, 0], [span, rise, run]).premultiply(base))
      endTones.push(wall)
      for (const dx of [-w * 0.3, w * 0.3]) windows.push(matrix([x + dx, ground + h * 0.58, z + d / 2 + 0.02], [0, 0, 0], [0.9, 0.85, 0.08]))
      // da varanda também se vê o lado virado para a rua
      windows.push(matrix([x - (Math.sign(x) * w) / 2, ground + h * 0.58, z], [0, 0, 0], [0.08, 0.85, 0.9]))
      doors.push(matrix([x, ground + 0.95, z + d / 2 + 0.02], [0, 0, 0], [0.9, 1.9, 0.08]))
    }
    return { walls, tones, slabs, tiles, ends, endTones, windows, doors }
  }, [])
  /** Prisma de base 1x1 com a cumeeira no eixo z: o triângulo de parede sob o telhado. */
  const prism = useMemo(() => {
    const g = new BufferGeometry()
    const [a, b, t, c, d, u] = [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0, 0.5, 0.5], [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0, 0.5, -0.5]]
    g.setAttribute('position', new Float32BufferAttribute([a, b, t, d, c, u].flat(), 3))
    g.computeVertexNormals()
    return g
  }, [])
  return (
    <>
      <Instances at={walls} colors={tones}>
        <boxGeometry />
        <meshStandardMaterial roughness={0.9} />
      </Instances>
      <Instances at={ends} colors={endTones}>
        <primitive object={prism} attach="geometry" />
        <meshStandardMaterial roughness={0.9} />
      </Instances>
      <Instances at={slabs} colors={tiles}>
        <boxGeometry />
        <meshStandardMaterial roughness={0.9} />
      </Instances>
      <Instances at={windows}>
        <boxGeometry />
        <primitive object={glass} attach="material" />
      </Instances>
      <Instances at={doors}>
        <boxGeometry />
        <meshStandardMaterial color="#7a4526" roughness={0.9} />
      </Instances>
    </>
  )
}

/** Postes de madeira ao longo da rua, com os fios frouxos e uma luz em cada um. */
function Poles() {
  const { wood, wires, lights } = useMemo(() => {
    const posts = [-21, -31, -43, -57, -74, -95].map((z): V3 => [streetX(z) + 3.1, landY(z), z])
    const [wood, wires, lights]: Matrix4[][] = [[], [], []]
    const HEIGHT = 5.4
    posts.forEach(([x, y, z], i) => {
      wood.push(beam([x, y - 0.3, z], [x, y + HEIGHT, z], 0.24), beam([x - 0.9, y + HEIGHT - 0.4, z], [x + 0.9, y + HEIGHT - 0.4, z], 0.14))
      wood.push(beam([x, y + HEIGHT - 1.3, z], [x - 0.9, y + HEIGHT - 1, z], 0.07))
      lights.push(matrix([x - 0.95, y + HEIGHT - 1.06, z], [0, 0, 0], [0.34, 0.14, 0.24]))
      const next = posts[i + 1]
      if (!next) return
      for (const dx of [-0.8, 0, 0.8]) {
        const at = (t: number): V3 => [x + dx + (next[0] - x) * t, y + HEIGHT - 0.3 + (next[1] - y) * t - Math.sin(Math.PI * t) * 0.55, z + (next[2] - z) * t]
        for (let k = 0; k < 8; k++) wires.push(beam(at(k / 8), at((k + 1) / 8), 0.035))
      }
    })
    return { wood, wires, lights }
  }, [])
  return (
    <>
      <Instances at={wood}>
        <cylinderGeometry args={[0.42, 0.5, 1, 8]} />
        <meshStandardMaterial color="#8a6a50" roughness={0.9} />
      </Instances>
      <Instances at={wires}>
        <boxGeometry />
        <meshStandardMaterial color="#3a2a2c" roughness={1} />
      </Instances>
      <Instances at={lights}>
        <boxGeometry />
        <primitive object={glass} attach="material" />
      </Instances>
    </>
  )
}

/** Vila de praia vista da varanda: rua de areia, casas, postes e o mar à esquerda. Céu, mar e a outra margem vêm de Seascape. */
export function Village() {
  return (
    <>
      <Land />
      {/* morro atrás das casas */}
      <mesh position={[62, -4, -104]} scale={[62, 14, 16]}>
        <sphereGeometry args={[1, 32, 16]} />
        <meshStandardMaterial color="#7a9c49" roughness={1} />
      </mesh>
      <Houses />
      <Poles />
      {/* caixa d'água na laje do vizinho */}
      <Toon position={[-8.7, 1.4, -17]} color="#a9b6ba">
        <cylinderGeometry args={[0.62, 0.55, 0.8, 20]} />
      </Toon>
      <Toon position={[-8.7, 1.85, -17]} color="#8b999e">
        <cylinderGeometry args={[0.3, 0.68, 0.14, 20]} />
      </Toon>
      <Car at={[streetX(-23) + 0.5, landY(-23) + 0.06, -23]} yaw={0.1} color="#fbf3e2" shade="#a07c52" />
      {/* mangueira carregada, na esquina */}
      <Clay position={[-0.1, -0.3, -17]} color="#6d4630">
        <cylinderGeometry args={[0.16, 0.26, 2.2, 10]} />
      </Clay>
      <Bush at={[-0.1, 0.75, -17]} size={1.7} seed={23} flower="#e2452f" />
      <Bush at={[6.8, -1.4, -15.5]} size={1.5} seed={24} flower="#ff6f91" />
      <Bush at={[-5.6, -1.5, -13]} size={1.4} seed={25} flower="#ffb52e" />
      <Bush at={[17.5, -1.4, -15]} size={1.6} seed={26} />
      {([[-10.6, -13.5, 5], [-12.4, -24, 6.4], [7.2, -22, 5.6], [18.5, -21, 6], [-14, -36, 6.8], [2.6, -31, 6.2], [15.5, -33, 7], [-17.5, -62, 7], [24, -30, 6.6]] as const).map(([x, z, height], i) => (
        <Palm key={x} at={[x, landY(z) - 0.1, z]} height={height} lean={i % 2 ? 1.2 : -1.1} seed={i + 3} />
      ))}
      {([[24, 6], [38, 7], [51, 8], [68, 8.5], [86, 7]] as const).map(([x, height], i) => (
        <Palm key={x} at={[x, 4 + (i % 3) * 1.8, -100]} height={height} lean={i % 2 ? -1.3 : 1.3} seed={i + 14} />
      ))}
    </>
  )
}
