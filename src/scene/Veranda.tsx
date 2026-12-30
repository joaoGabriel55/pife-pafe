import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { BufferGeometry, DoubleSide, Float32BufferAttribute, type Group, type Matrix4, type Texture } from 'three'
import { bounce } from './day'
import { Instances } from './Instances'
import { Bush, Pot } from './Plants'
import { Clay, Ink, rbox, Toon } from './toon'
import { beam, matrix, paint, reducedMotion } from './util'

export const FRONT = -2.9
export const HALF = 4.4
const EAVE_Y = 2.72
const SLOPE = 0.3 // o telhado sobe do beiral (mar) para a casa
const TEAL = '#0b8f86'

/** Cal branca. A emissão imita a luz rebatida, que senão deixaria a face da contraluz cinza. */
function LimeWash({ map, args, position }: { map: Texture; args: [number, number, number, number]; position: [number, number, number] }) {
  return (
    <mesh geometry={rbox(...args)} position={position} castShadow receiveShadow>
      <meshStandardMaterial ref={bounce(0.3)} map={map} roughness={0.95} emissive="#ffe6cc" emissiveMap={map} />
      <Ink />
    </mesh>
  )
}

function Shutter({ x, open }: { x: number; open: number }) {
  return (
    <group position={[x, 0, 0.09]} rotation-y={open}>
      <mesh geometry={rbox(0.42, 1.12, 0.05, 0.02)} castShadow>
        <meshStandardMaterial color={TEAL} roughness={0.7} />
        <Ink />
      </mesh>
      {Array.from({ length: 9 }, (_, i) => (
        <Clay key={i} geometry={rbox(0.31, 0.065, 0.035, 0.012)} position={[0, -0.42 + i * 0.105, 0.035]} rotation-x={0.45} color="#12aaa0" />
      ))}
    </group>
  )
}

/** Parede da casa à direita, girada para a janela aparecer da mesa. */
function HouseWall({ plaster }: { plaster: Texture }) {
  return (
    <group position={[2.84, 0, FRONT]} rotation-y={-Math.PI / 2 - 0.3}>
      {/* eixo x local corre ao longo da parede, entrando na casa; +z local olha para a varanda */}
      <group position={[2.2, 0, 0]}>
        <mesh geometry={rbox(4.4, 3.3, 0.22, 0.04)} position-y={1.65} receiveShadow castShadow>
          <meshStandardMaterial ref={bounce(0.16)} map={plaster} roughness={0.95} emissive="#f4b860" />
        </mesh>
        <Clay geometry={rbox(4.42, 0.3, 0.27, 0.03)} position-y={0.15} color="#c4552f" />
      </group>
      <group position={[1.1, 1.38, 0.1]}>
        <mesh geometry={rbox(0.94, 1.26, 0.09, 0.03)}>
          <meshStandardMaterial color="#fff3dc" roughness={0.9} />
          <Ink />
        </mesh>
        <mesh position-z={0.05}>
          <planeGeometry args={[0.76, 1.08]} />
          <meshBasicMaterial color="#ffcf73" toneMapped={false} />
        </mesh>
        {[[0.035, 1.08], [0.76, 0.035]].map(([w, h]) => (
          <Clay key={w} geometry={rbox(w, h, 0.03, 0.01)} position-z={0.06} color="#fff3dc" />
        ))}
        <Shutter x={-0.66} open={0.22} />
        <Shutter x={0.66} open={-0.22} />
        <Clay geometry={rbox(1.05, 0.08, 0.28, 0.025)} position={[0, -0.67, 0.1]} color="#e67c50" />
        <Pot at={[-0.26, -0.63, 0.13]} size={0.75} seed={6} />
        <Pot at={[0.22, -0.63, 0.13]} size={0.62} seed={8} />
      </group>
    </group>
  )
}

type V3 = [number, number, number]
/** Pilastras [x, z]: duas na frente, uma na lateral. */
const PILLARS = [[-3.05, FRONT], [2.75, FRONT], [-4, -0.2]] as const
// ganchos nas faces das duas pilastras da esquerda, na mesma altura: a rede balança em torno da linha entre eles
const HOOK_A: V3 = [-3.12, 1.92, FRONT + 0.2]
const HOOK_B: V3 = [-3.93, 1.92, -0.4]

/** Rede listrada amarrada entre as duas pilastras da esquerda. */
export function Hammock() {
  const ref = useRef<Group>(null!)
  const { geometry, stripes, cords, span } = useMemo(() => {
    const span = Math.hypot(HOOK_B[0] - HOOK_A[0], HOOK_B[2] - HOOK_A[2])
    const [U, V] = [28, 12]
    const CORD = 0.17 // fração do vão ocupada pelos punhos em cada ponta
    /** Ponto do pano; u e v de 0 a 1. */
    const cloth = (u: number, v: number): V3 => {
      const t = CORD + u * (1 - 2 * CORD)
      const belly = Math.sin(Math.PI * u) ** 0.7
      const across = (v - 0.5) * 2
      return [(t - 0.5) * span, -0.78 * 4 * t * (1 - t) + across * across * (0.03 + 0.27 * belly), across * (0.15 + 0.3 * belly)]
    }
    const pos: number[] = []
    const uv: number[] = []
    const index: number[] = []
    for (let i = 0; i <= U; i++)
      for (let j = 0; j <= V; j++) {
        pos.push(...cloth(i / U, j / V))
        uv.push(i / U, j / V)
        if (i < U && j < V) {
          const a = i * (V + 1) + j
          index.push(a, a + 1, a + V + 1, a + 1, a + V + 2, a + V + 1)
        }
      }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(pos, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    geometry.setIndex(index)
    geometry.computeVertexNormals()
    const stripes = paint(8, 256, (g) => {
      const tones = ['#ff9e00', '#fff0d0', '#e76f51', '#fff0d0', '#00a896', '#fff0d0']
      for (let y = 0; y < 256; y += 16) {
        g.fillStyle = tones[(y / 16) % 6]
        g.fillRect(0, y, 8, 16)
      }
    })
    // punhos: cordões abrindo do gancho até a borda do pano
    const cords = [0, 1].flatMap((u) => Array.from({ length: 9 }, (_, i) => beam([(u - 0.5) * span, 0, 0], cloth(u, i / 8), 0.011)))
    return { geometry, stripes, cords, span }
  }, [])
  useFrame(({ clock }) => {
    if (!reducedMotion) ref.current.rotation.x = Math.sin(clock.elapsedTime * 0.8) * 0.07
  })
  return (
    <group
      position={[(HOOK_A[0] + HOOK_B[0]) / 2, HOOK_A[1], (HOOK_A[2] + HOOK_B[2]) / 2]}
      rotation-y={-Math.atan2(HOOK_B[2] - HOOK_A[2], HOOK_B[0] - HOOK_A[0])}
    >
      {[-1, 1].map((side) => (
        <Toon key={side} position-x={(side * span) / 2} color="#4a3a3a">
          <torusGeometry args={[0.045, 0.014, 8, 18]} />
        </Toon>
      ))}
      <group ref={ref}>
        <mesh geometry={geometry} castShadow receiveShadow>
          <meshStandardMaterial ref={bounce(0.12)} map={stripes} side={DoubleSide} roughness={1} emissive="#ffb27a" />
        </mesh>
        <Instances at={cords}>
          <boxGeometry />
          <meshStandardMaterial color="#fff0d0" roughness={1} />
        </Instances>
      </group>
    </group>
  )
}

/** Mureta caiada com tampo vermelho, de x0 a x1. */
function LowWall({ x0, x1, map }: { x0: number; x1: number; map: Texture }) {
  return (
    <group position={[(x0 + x1) / 2, 0, FRONT]}>
      <LimeWash map={map} args={[x1 - x0, 0.42, 0.22, 0.04]} position={[0, 0.2, 0]} />
      <Toon geometry={rbox(x1 - x0, 0.085, 0.4, 0.035)} position={[0, 0.44, 0]} color="#b8351f" />
    </group>
  )
}

/** Varal de luzes no beiral. */
export function StringLights() {
  const { bulbs, wire } = useMemo(() => {
    const at = (i: number): [number, number, number] => {
      const x = -3.05 + (i / 24) * 5.9
      return [x, 2.5 - Math.sin(((i % 8) / 8) * Math.PI) * 0.2, FRONT + 0.14]
    }
    return {
      bulbs: Array.from({ length: 25 }, (_, i) => matrix([at(i)[0], at(i)[1] - 0.05, at(i)[2]])),
      wire: Array.from({ length: 24 }, (_, i) => beam(at(i), at(i + 1), 0.012)),
    }
  }, [])
  const colors = useMemo(() => bulbs.map((_, i) => ['#ffdc7a', '#ff8f6b', '#7fe0d2'][i % 3]), [bulbs])
  return (
    <>
      <Instances at={wire}>
        <boxGeometry />
        <meshBasicMaterial color="#2b1720" />
      </Instances>
      <Instances at={bulbs} colors={colors}>
        <sphereGeometry args={[0.036, 12, 10]} />
        <meshBasicMaterial toneMapped={false} />
      </Instances>
    </>
  )
}

/** Telhado colonial sobre caibros, com a viga da frente. `eave`: pontas de telha à mostra no beiral. */
export function Roof({ wood, eave = false }: { wood: string; eave?: boolean }) {
  const roof = useMemo(() => {
    const tiles: Matrix4[] = []
    const colors: string[] = []
    const tones = ['#e07a4c', '#d2683d', '#ea8b5c', '#c65c35', '#dd7447']
    for (let i = 0; i <= 38; i++)
      for (let row = 0; row < 9; row++) {
        const x = -HALF - 0.6 + i * 0.26
        const d = row * 0.62
        // capa e bica alternadas, como na telha colonial
        const up = i % 2 === 0
        tiles.push(matrix([x, EAVE_Y + 0.14 + (up ? 0.07 : 0) + d * SLOPE + row * 0.004, FRONT - 0.55 + d], [Math.PI / 2 - Math.atan(SLOPE), up ? 0 : Math.PI, 0]))
        colors.push(tones[(i * 7 + row * 3) % 5])
      }
    // fileira de pontas de telha que aparece por baixo da viga
    if (eave)
      for (let i = 0; i <= 38; i++) {
        tiles.push(matrix([-HALF - 0.6 + i * 0.26, EAVE_Y - 0.13, FRONT - 0.42], [Math.PI / 2 - Math.atan(SLOPE), 0, 0]))
        colors.push(tones[(i * 3) % 5])
      }
    const rafters: Matrix4[] = []
    for (let x = -HALF; x <= HALF; x += 1.1) rafters.push(beam([x, EAVE_Y - 0.03, FRONT - 0.4], [x, EAVE_Y + 5 * SLOPE, FRONT + 4.6], 0.13))
    return { tiles, colors, rafters }
  }, [eave])
  return (
    <>
      <Instances at={roof.tiles} colors={roof.colors}>
        <cylinderGeometry args={[0.16, 0.185, 0.69, 12, 1, true, -Math.PI / 2, Math.PI]} />
        <meshStandardMaterial side={DoubleSide} roughness={0.85} />
      </Instances>
      <Instances at={roof.rafters}>
        <boxGeometry />
        <meshStandardMaterial color={wood} roughness={0.8} />
      </Instances>
      <mesh geometry={rbox(HALF * 2 + 0.9, 0.2, 0.2, 0.05)} position={[0, EAVE_Y - 0.13, FRONT]} castShadow>
        <meshStandardMaterial color={wood} roughness={0.8} />
        <Ink />
      </mesh>
    </>
  )
}

export function Veranda() {
  const { floor, lime, plaster } = useMemo(
    () => ({
      // lajotas vermelhas de canto arredondado
      floor: paint(512, 512, (g, rnd) => {
        g.fillStyle = '#64190f'
        g.fillRect(0, 0, 512, 512)
        for (let x = 0; x < 4; x++)
          for (let y = 0; y < 4; y++) {
            g.fillStyle = ['#a92f1e', '#9c291b', '#b33723', '#952618'][Math.floor(rnd() * 4)]
            g.beginPath()
            g.roundRect(x * 128 + 4, y * 128 + 4, 120, 120, 12)
            g.fill()
            g.fillStyle = 'rgba(255,170,130,.10)'
            g.beginPath()
            g.roundRect(x * 128 + 12, y * 128 + 12, 60 + rnd() * 40, 12, 6)
            g.fill()
          }
      }, 5),
      lime: paint(256, 256, (g, rnd) => {
        g.fillStyle = '#f7f2e8'
        g.fillRect(0, 0, 256, 256)
        for (let i = 0; i < 90; i++) {
          g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '205,190,165'},${rnd() * 0.16})`
          g.beginPath()
          g.roundRect(rnd() * 256, rnd() * 256, 20 + rnd() * 50, 5 + rnd() * 9, 5)
          g.fill()
        }
      }),
      plaster: paint(256, 256, (g, rnd) => {
        g.fillStyle = '#f5cf86'
        g.fillRect(0, 0, 256, 256)
        for (let i = 0; i < 60; i++) {
          g.fillStyle = `rgba(${rnd() > 0.5 ? '255,232,175' : '214,150,80'},${rnd() * 0.09})`
          g.beginPath()
          g.ellipse(rnd() * 256, rnd() * 256, 10 + rnd() * 34, 6 + rnd() * 14, rnd(), 0, 7)
          g.fill()
        }
      }),
    }),
    [],
  )

  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 1]} receiveShadow>
        <planeGeometry args={[9.4, 8.2]} />
        <meshStandardMaterial map={floor} roughness={0.6} />
      </mesh>
      <Clay position={[0, -1.9, FRONT]} map={lime}>
        <boxGeometry args={[9.4, 3.78, 0.3]} />
      </Clay>
      {PILLARS.map(([x, z]) => (
        <group key={x} position={[x, 0, z]}>
          <LimeWash map={lime} args={[0.36, 2.64, 0.36, 0.05]} position={[0, 1.32, 0]} />
          <LimeWash map={lime} args={[0.52, 0.16, 0.52, 0.045]} position={[0, 2.49, 0]} />
          <LimeWash map={lime} args={[0.5, 0.3, 0.5, 0.05]} position={[0, 0.15, 0]} />
        </group>
      ))}
      {/* um trecho por vão: termina na face das pilastras, sem atravessá-las */}
      <LowWall map={lime} x0={-HALF - 0.15} x1={-3.23} />
      <LowWall map={lime} x0={-2.87} x1={2.57} />
      <HouseWall plaster={plaster} />
      <Hammock />
      <StringLights />
      <Pot at={[-2.3, 0.48, FRONT]} seed={2} />
      <Pot at={[2.15, 0.48, FRONT]} size={1.15} seed={3} />
      <Bush at={[-3.9, -0.1, -3.7]} size={0.95} seed={21} flower="#ff4f8b" />
      <Bush at={[3.6, -0.15, -4]} size={0.9} seed={22} flower="#ffb52e" />
      <Roof wood="#8a5231" />
    </>
  )
}
