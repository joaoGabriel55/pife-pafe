import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { BufferGeometry, CatmullRomCurve3, DoubleSide, Float32BufferAttribute, type Group, Vector3 } from 'three'
import { Instances } from './Instances'
import { Clay } from './toon'
import { matrix, reducedMotion, seeded } from './util'

type V3 = [number, number, number]

/** Folha gorda dobrada em V, com a borda recortada em dentes. */
function frond() {
  const pos: number[] = []
  const N = 9
  const rib = (t: number) => new Vector3(0, 0.8 * t - 1.75 * t * t, 2.35 * t - 0.35 * t * t)
  const edge = (t: number, s: number) => {
    const w = 0.52 * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.13)) ** 0.8
    const p = rib(Math.min(1, t + 0.05))
    return new Vector3(s * w, p.y - w * 0.5, p.z)
  }
  for (let i = 0; i < N; i++) {
    const [t0, t1] = [i / N, (i + 1) / N]
    for (const s of [-1, 1]) {
      const [a, b, tip] = [rib(t0), rib(t1), edge(t1, s)]
      const notch = edge(t0, s).lerp(a, 0.5)
      for (const tri of s > 0 ? [[a, notch, b], [notch, tip, b]] : [[a, b, notch], [notch, b, tip]]) for (const p of tri) pos.push(p.x, p.y, p.z)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}
const FROND = frond()
const GREENS = ['#4f9a3a', '#6cb544', '#3c8440']

export function Palm({ at, height, lean, seed }: { at: V3; height: number; lean: number; seed: number }) {
  const crown = useRef<Group>(null!)
  const { rings, leaves } = useMemo(() => {
    const rnd = seeded(seed)
    const curve = new CatmullRomCurve3([new Vector3(), new Vector3(lean * 0.22, height * 0.45, 0), new Vector3(lean, height, 0)])
    const n = Math.round(height * 2.4)
    return {
      rings: Array.from({ length: n }, (_, i) => {
        const p = curve.getPoint(i / n)
        const d = curve.getTangent(i / n)
        const r = 0.2 - (i / n) * 0.07
        return matrix([p.x, p.y + 0.2, p.z], [0, 0, -Math.atan2(d.x, d.y)], [r, 0.5, r])
      }),
      leaves: Array.from({ length: 11 }, (_, i) => ({
        yaw: (i / 11) * Math.PI * 2 + rnd() * 0.35,
        pitch: i % 2 ? -0.5 + rnd() * 0.2 : 0.02 + rnd() * 0.3,
        size: 0.9 + rnd() * 0.3,
      })),
    }
  }, [height, lean, seed])
  useFrame(({ clock }) => {
    if (reducedMotion) return
    const t = clock.elapsedTime + seed
    crown.current.rotation.set(Math.sin(t * 0.7) * 0.04, 0, Math.sin(t * 0.9) * 0.055)
  })
  return (
    <group position={at}>
      <Instances at={rings}>
        <cylinderGeometry args={[1.18, 0.85, 1, 9]} />
        <meshStandardMaterial color="#b07a4c" roughness={0.9} flatShading />
      </Instances>
      <group ref={crown} position={[lean, height, 0]}>
        {leaves.map(({ yaw, pitch, size }, i) => (
          <mesh key={yaw} geometry={FROND} rotation={[pitch, yaw, 0, 'YXZ']} scale={size} castShadow>
            <meshStandardMaterial color={GREENS[i % 3]} side={DoubleSide} roughness={0.8} emissive={GREENS[i % 3]} emissiveIntensity={0.16} />
          </mesh>
        ))}
        {[0, 1.6, 3.1, 4.6].map((a) => (
          <Clay key={a} position={[Math.cos(a) * 0.2, -0.2, Math.sin(a) * 0.2]} color="#8a9a35">
            <icosahedronGeometry args={[0.17, 1]} />
          </Clay>
        ))}
      </group>
    </group>
  )
}

/** Moita de bolotas facetadas, com flores. */
export function Bush({ at, size, seed, flower }: { at: V3; size: number; seed: number; flower?: string }) {
  const { blobs, colors, flowers } = useMemo(() => {
    const rnd = seeded(seed)
    const spots = Array.from({ length: 9 }, (): V3 => [(rnd() - 0.5) * 1.5, rnd() * 0.55, (rnd() - 0.5) * 0.6])
    return {
      blobs: spots.map((p) => matrix(p, [rnd() * 3, rnd() * 3, 0], Array(3).fill(0.3 + rnd() * 0.18) as V3)),
      colors: spots.map((_, i) => GREENS[i % 3]),
      flowers: Array.from({ length: flower ? 26 : 0 }, (_, i) => {
        const [x, y, z] = spots[i % 9]
        const [a, h] = [rnd() * 6.28, rnd() * 0.9]
        return matrix([x + Math.cos(a) * 0.38, y + h * 0.4, z + Math.sin(a) * 0.38], [rnd() * 3, rnd() * 3, 0], Array(3).fill(0.05 + rnd() * 0.035) as V3)
      }),
    }
  }, [seed, flower])
  return (
    <group position={at} scale={size}>
      <Instances at={blobs} colors={colors} shadow>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial roughness={0.9} flatShading />
      </Instances>
      {flower && (
        <Instances at={flowers}>
          <icosahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color={flower} emissive={flower} emissiveIntensity={0.25} flatShading />
        </Instances>
      )}
    </group>
  )
}

/** Vaso de barro com folhas longas. */
export function Pot({ at, size = 1, seed }: { at: V3; size?: number; seed: number }) {
  const leaves = useMemo(() => {
    const rnd = seeded(seed)
    return Array.from({ length: 9 }, (_, i) => ({ yaw: (i / 9) * 6.28 + rnd() * 0.4, tilt: 0.25 + (i % 3) * 0.27, len: 0.26 + rnd() * 0.12 }))
  }, [seed])
  return (
    <group position={at} scale={size}>
      <Clay position-y={0.09} color="#d9683f">
        <cylinderGeometry args={[0.115, 0.08, 0.18, 18]} />
      </Clay>
      <Clay position-y={0.185} color="#e67c50">
        <cylinderGeometry args={[0.13, 0.125, 0.045, 18]} />
      </Clay>
      {leaves.map(({ yaw, tilt, len }, i) => (
        <group key={yaw} position-y={0.2} rotation={[0, yaw, 0]}>
          <group rotation-x={tilt}>
            <Clay position-y={len / 2} scale={[1, 1, 0.35]} color={GREENS[i % 3]}>
              <coneGeometry args={[0.045, len, 6]} />
            </Clay>
          </group>
        </group>
      ))}
    </group>
  )
}
