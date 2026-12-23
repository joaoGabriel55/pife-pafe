import { Euler, Matrix4, Vector3 } from 'three'
import type { Card } from '../../shared/cards'
import { cardTexture } from '../cardArt'

export const CW = 0.2
export const CH = 0.28
type V3 = [number, number, number]

export function CardMesh({ card, scale = 1 }: { card: Card | null; scale?: number }) {
  return (
    <mesh castShadow scale={scale}>
      <planeGeometry args={[CW, CH]} />
      {/* o canto da textura é transparente: alphaTest recorta a carta arredondada */}
      <meshStandardMaterial map={cardTexture(card)} alphaTest={0.5} roughness={1} color="#d6d0c6" />
    </mesh>
  )
}

const SCALE = 0.55
const PIVOT = 0.12
const LIFT = 0.1 // do pivô ao centro da carta
const AT: V3 = [0, 0.3, 0.42]
const TILT = -0.25
const angle = (i: number, n: number) => (i - (n - 1) / 2) * 0.13

/** Leque nas mãos do personagem; o verso fica virado para o centro da mesa. */
export function Fan({ n }: { n: number }) {
  return (
    <group position={AT} rotation-x={TILT}>
      {Array.from({ length: n }, (_, i) => {
        const a = angle(i, n)
        return (
          <group key={i} rotation-z={-a} position={[Math.sin(a) * PIVOT, 0, i * 0.0015]}>
            <group position-y={LIFT}>
              <CardMesh card={null} scale={SCALE} />
            </group>
          </group>
        )
      })}
    </group>
  )
}

/** Onde a mão `s` (-1 ou 1) segura: canto de baixo da carta da ponta. z = 0 é a frente do leque. */
export function gripOf(s: number, n: number) {
  const a = angle(s < 0 ? 0 : n - 1, n)
  return new Matrix4()
    .makeRotationFromEuler(new Euler(TILT, 0, 0))
    .setPosition(...AT)
    .multiply(new Matrix4().makeRotationZ(-a).setPosition(Math.sin(a) * PIVOT, 0, n * 0.0015))
    .multiply(new Matrix4().makeTranslation((s * CW * SCALE) / 2, LIFT - (CH * SCALE) / 2 + 0.034, 0))
}
export const REST = (s: number) => new Matrix4().makeRotationY(s * -0.5).setPosition(s * 0.15, 0.335, 0.4)
export const toBody = (m: Matrix4, x: number, y: number, z: number): V3 => new Vector3(x, y, z).applyMatrix4(m).toArray()
