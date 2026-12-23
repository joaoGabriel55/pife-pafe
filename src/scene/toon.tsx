import type { ThreeElements } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { BackSide, type BufferGeometry, Color, DataTexture, type Mesh, NearestFilter, Quaternion, RedFormat, ShaderMaterial, type Texture, Vector3 } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

/** Três degraus de luz: sombra, meio-tom e luz. */
const ramp = new DataTexture(new Uint8Array([105, 185, 255]), 3, 1, RedFormat)
ramp.minFilter = ramp.magFilter = NearestFilter
ramp.needsUpdate = true

const inkMaterial = new ShaderMaterial({
  side: BackSide,
  uniforms: { uColor: { value: new Color('#2b1720') } },
  // Casco invertido: afasta a superfície na direção da normal, com espessura quase constante na tela.
  vertexShader: `void main(){
    vec4 p = modelViewMatrix * vec4(position, 1.);
    p.xyz += normalize(normalMatrix * normal) * min(-p.z, 9.) * .0019;
    gl_Position = projectionMatrix * p;
  }`,
  fragmentShader: `uniform vec3 uColor; void main(){ gl_FragColor = vec4(uColor, 1.);
    #include <colorspace_fragment>
  }`,
})

/** Contorno da malha em que for colocado. Precisa de normais suaves (cantos arredondados). */
export function Ink() {
  const ref = useRef<Mesh>(null!)
  useLayoutEffect(() => {
    ref.current.geometry = (ref.current.parent as Mesh).geometry
  })
  return <mesh ref={ref} material={inkMaterial} raycast={() => null} />
}

type ToonProps = ThreeElements['mesh'] & { color?: string; map?: Texture; ink?: boolean }

/** Malha cartoon: sombra em degraus e contorno. */
export function Toon({ color = '#fff', map, ink = true, children, ...mesh }: ToonProps) {
  return (
    <mesh castShadow receiveShadow {...mesh}>
      {children}
      <meshToonMaterial color={color} map={map ?? null} gradientMap={ramp} />
      {ink && <Ink />}
    </mesh>
  )
}

/** Malha fosca de luz macia, como peça de maquete. */
export function Clay({ color = '#fff', map, children, ...mesh }: Omit<ToonProps, 'ink'>) {
  return (
    <mesh castShadow receiveShadow {...mesh}>
      {children}
      <meshStandardMaterial color={color} map={map ?? null} roughness={0.85} />
    </mesh>
  )
}

const boxes = new Map<string, BufferGeometry>()
export function rbox(w: number, h: number, d: number, r = 0.03) {
  const key = `${w},${h},${d},${r}`
  if (!boxes.has(key)) boxes.set(key, new RoundedBoxGeometry(w, h, d, 3, r))
  return boxes.get(key)!
}

type V3 = [number, number, number]
/** Cápsula de `a` até `b`: braços, pernas, dedos. Com `r2` vira um cilindro que abre de `r` para `r2`: mangas. */
export function Limb({ a, b, r, r2, ...rest }: { a: V3; b: V3; r: number; r2?: number } & Omit<ToonProps, 'children'>) {
  const [ax, ay, az, bx, by, bz] = [...a, ...b]
  const { mid, quat, len } = useMemo(() => {
    const from = new Vector3(ax, ay, az)
    const dir = new Vector3(bx, by, bz).sub(from)
    return { len: dir.length(), mid: from.addScaledVector(dir, 0.5), quat: new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.clone().normalize()) }
  }, [ax, ay, az, bx, by, bz])
  return (
    <Toon position={mid} quaternion={quat} {...rest}>
      {r2 === undefined ? <capsuleGeometry args={[r, len, 5, 12]} /> : <cylinderGeometry args={[r2, r, len, 20]} />}
    </Toon>
  )
}
