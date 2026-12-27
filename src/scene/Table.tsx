import { useFrame } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { DoubleSide, type Group, type InstancedMesh, type Mesh, Object3D, Quaternion, Vector3 } from 'three'
import type { Card } from '../../shared/cards'
import type { Action, PublicPlayer, View } from '../../shared/protocol'
import type { Look } from '../../shared/look'
import { seatAngle, seating, seatPoint, type Slot, usePortrait } from '../seats'
import { CardMesh, CH, CW } from './Fan'
import type { Mood } from './face'
import { Person } from './People'
import { Ink, Limb, rbox, Toon } from './toon'
import { paint, reducedMotion, seeded } from './util'

export const FELT_Y = 0.79
export const PILE: [number, number] = [-0.14, -0.02]
export const DISCARD: [number, number] = [0.14, -0.02]
export const POT: [number, number] = [0, -0.4]

function Furniture() {
  const wood = useMemo(
    () =>
      paint(512, 512, (g, rnd) => {
        g.fillStyle = '#8a4a24'
        g.fillRect(0, 0, 512, 512)
        for (let i = 0; i < 46; i++) {
          g.strokeStyle = rnd() > 0.45 ? 'rgba(98,48,22,.55)' : 'rgba(200,128,70,.5)'
          g.lineWidth = 2 + rnd() * 4
          const y = rnd() * 512
          g.beginPath()
          g.moveTo(0, y)
          g.bezierCurveTo(170, y + rnd() * 26 - 13, 340, y + rnd() * 26 - 13, 512, y)
          g.stroke()
        }
      }),
    [],
  )
  const felt = useMemo(
    () =>
      paint(512, 512, (g, rnd) => {
        g.fillStyle = '#0f6b41'
        g.fillRect(0, 0, 512, 512)
        for (let i = 0; i < 9000; i++) {
          g.fillStyle = `rgba(${rnd() > 0.5 ? '120,220,150' : '0,25,12'},${rnd() * 0.16})`
          g.fillRect(rnd() * 512, rnd() * 512, 1.5, 1.5)
        }
      }),
    [],
  )
  return (
    <>
      <Toon position-y={0.725} map={wood}>
        <cylinderGeometry args={[1.0, 0.95, 0.07, 72]} />
      </Toon>
      <Toon position-y={0.765} rotation-x={Math.PI / 2} map={wood}>
        <torusGeometry args={[0.965, 0.06, 14, 72]} />
      </Toon>
      <mesh position-y={FELT_Y - 0.006} receiveShadow>
        <cylinderGeometry args={[0.935, 0.935, 0.01, 72]} />
        <meshStandardMaterial map={felt} roughness={1} />
      </mesh>
      <Toon position-y={0.36} map={wood}>
        <cylinderGeometry args={[0.12, 0.2, 0.7, 20]} />
      </Toon>
      <Toon position-y={0.05} map={wood}>
        <cylinderGeometry args={[0.42, 0.52, 0.1, 28]} />
      </Toon>
    </>
  )
}

/** Desliza de um ponto a outro num arco baixo; some no fim se `vanish`. */
function Flight({ from, to, spin, vanish, children }: { from: Vector3; to: Vector3; spin: number; vanish?: boolean; children: React.ReactNode }) {
  const ref = useRef<Group>(null!)
  const t = useRef(reducedMotion ? 1 : 0)
  useFrame((_, dt) => {
    t.current = Math.min(1, t.current + dt / 0.5)
    const k = 1 - (1 - t.current) ** 3
    ref.current.position.lerpVectors(from, to, k)
    ref.current.position.y += Math.sin(k * Math.PI) * 0.16
    ref.current.rotation.z = spin + (1 - k) * 2.4
    if (vanish) ref.current.visible = t.current < 1
  })
  return (
    <group ref={ref} rotation-x={-Math.PI / 2} position={from}>
      {children}
    </group>
  )
}

const above = (slot: Slot) => {
  const [x, z] = seatPoint(slot, 0.95)
  return new Vector3(x, 1, z)
}
const cardTilt = (card: Card) => (seeded(card * 97)() - 0.5) * 0.5

function Glow({ at }: { at: [number, number] }) {
  const ref = useRef<Mesh>(null!)
  useFrame(({ clock }) => {
    if (!reducedMotion) ref.current.scale.setScalar(1 + Math.sin(clock.elapsedTime * 4) * 0.04)
  })
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2} position={[at[0], FELT_Y + 0.002, at[1]]}>
      <planeGeometry args={[CW + 0.045, CH + 0.045]} />
      <meshBasicMaterial color="#ffb734" toneMapped={false} />
    </mesh>
  )
}

function Piles({ view, act, canDraw }: { view: View; act: (a: Action) => void; canDraw: boolean }) {
  const slotOf = (id?: string) => seating(view).find((s) => s.player.id === id)?.slot ?? 0
  // O servidor só mostra o topo do lixo; as cartas de baixo são as que este cliente viu passar.
  const [seen, setSeen] = useState<{ v: number; cards: Card[] }>({ v: -1, cards: [] })
  if (seen.v !== view.v) {
    const top = view.discardTop
    const at = top === null ? -1 : seen.cards.indexOf(top)
    const cards = top === null ? [] : at >= 0 ? seen.cards.slice(0, at + 1) : [...seen.cards, top]
    setSeen({ v: view.v, cards: cards.slice(-Math.min(6, view.discardCount || 1)) })
  }
  const height = Math.max(0.002, view.drawCount * 0.0011)
  const hover = (on: boolean) => () => void (document.body.style.cursor = on ? 'pointer' : '')
  useEffect(() => () => void (document.body.style.cursor = ''), [canDraw])

  return (
    <>
      {canDraw && <Glow at={PILE} />}
      {canDraw && view.can.takeDiscard && <Glow at={DISCARD} />}
      {view.drawCount > 0 && (
        <group
          position={[PILE[0], FELT_Y, PILE[1]]}
          onClick={() => canDraw && act({ type: 'DRAW', from: 'pile' })}
          onPointerOver={hover(canDraw)}
          onPointerOut={hover(false)}
        >
          <mesh position-y={height / 2} castShadow>
            <boxGeometry args={[CW * 0.97, height, CH * 0.97]} />
            <meshStandardMaterial color="#e9e0cf" />
          </mesh>
          <group position-y={height + 0.002} rotation-x={-Math.PI / 2}>
            <CardMesh card={null} />
          </group>
        </group>
      )}
      <group
        onClick={() => canDraw && view.can.takeDiscard && act({ type: 'DRAW', from: 'discard' })}
        onPointerOver={hover(canDraw && view.can.takeDiscard)}
        onPointerOut={hover(false)}
      >
        {seen.cards.map((card, i) => (
          <DiscardedCard key={card} card={card} level={i} from={above(slotOf(view.event?.playerId))} />
        ))}
      </group>
      {view.event?.kind === 'DRAW' && (
        <Flight
          key={view.v}
          vanish
          spin={0}
          from={new Vector3(...(view.event.from === 'pile' ? [PILE[0], 0.88, PILE[1]] : [DISCARD[0], 0.82, DISCARD[1]]))}
          to={above(slotOf(view.event.playerId))}
        >
          <CardMesh card={null} />
        </Flight>
      )}
    </>
  )
}

function DiscardedCard({ card, level, from }: { card: Card; level: number; from: Vector3 }) {
  const [start] = useState(from) // a origem é a do momento do descarte
  const tilt = cardTilt(card)
  const to = useMemo(() => new Vector3(DISCARD[0] + tilt * 0.05, FELT_Y + 0.004 + level * 0.0015, DISCARD[1] + tilt * 0.04), [tilt, level])
  return (
    <Flight from={start} to={to} spin={tilt}>
      <CardMesh card={card} />
    </Flight>
  )
}

/** Cada palito é um objeto só: quando a conta muda, ele viaja de um monte para o outro. */
function Matches({ view }: { view: View }) {
  const MAX = 120
  const portrait = usePortrait()
  const sticks = useRef<InstancedMesh>(null!)
  const heads = useRef<InstancedMesh>(null!)
  const state = useRef<{ owner: string; pos: Vector3; rot: Quaternion; to: Vector3; toRot: Quaternion }[]>([])

  useEffect(() => {
    const spots = new Map<string, { n: number; x: number; z: number; pot: boolean }>()
    spots.set('pot', { n: view.pot, x: POT[0], z: POT[1], pot: true })
    for (const { player, slot } of seating(view)) {
      const [x, z] = seatPoint(slot, slot === 0 ? 0.52 : 0.68)
      const side = slot === 0 ? 0.42 : slot === 2 && !portrait ? 0.3 : 0
      spots.set(player.id, { n: player.matches, x: x + side, z, pot: false })
    }
    const count = new Map([...spots].map(([k]) => [k, 0]))
    const loose: number[] = []
    state.current.forEach((s, i) => {
      const spot = spots.get(s.owner)
      if (spot && count.get(s.owner)! < spot.n) count.set(s.owner, count.get(s.owner)! + 1)
      else loose.push(i)
    })
    const assign = (i: number, owner: string, spot: { x: number; z: number; pot: boolean }) => {
      const rnd = seeded(i * 31 + (spot.pot ? 7 : 1))
      const spread = spot.pot ? 0.15 : 0.075
      const a = rnd() * 6.28
      const r = Math.sqrt(rnd()) * spread
      const to = new Vector3(spot.x + Math.cos(a) * r, FELT_Y + 0.005 + rnd() * (spot.pot ? 0.012 : 0.03), spot.z + Math.sin(a) * r * 0.8)
      const o = new Object3D()
      o.rotation.set(0, rnd() * 6.28, (rnd() - 0.5) * 0.15)
      const s = state.current[i]
      if (s) Object.assign(s, { owner, to, toRot: o.quaternion.clone() })
      else state.current[i] = { owner, to, toRot: o.quaternion.clone(), pos: to.clone(), rot: o.quaternion.clone() }
    }
    for (const [owner, spot] of spots)
      for (let k = count.get(owner)!; k < spot.n; k++) {
        const i = loose.pop() ?? state.current.length
        if (i < MAX) assign(i, owner, spot)
      }
    // Sobrou palito: alguém saiu do lobby ou a mesa recomeçou.
    if (loose.length) state.current = state.current.filter((_, i) => !loose.includes(i))
    // Mudança de assento reposiciona também quem não trocou de dono.
    state.current.forEach((s, i) => assign(i, s.owner, spots.get(s.owner)!))
  }, [view, portrait])

  const o = useMemo(() => new Object3D(), [])
  useFrame((_, dt) => {
    const k = reducedMotion ? 1 : 1 - Math.exp(-dt * 6)
    state.current.forEach((s, i) => {
      s.pos.lerp(s.to, k)
      s.rot.slerp(s.toRot, k)
      o.position.copy(s.pos)
      o.quaternion.copy(s.rot)
      o.updateMatrix()
      sticks.current.setMatrixAt(i, o.matrix)
      o.translateX(0.055)
      o.updateMatrix()
      heads.current.setMatrixAt(i, o.matrix)
    })
    for (const m of [sticks.current, heads.current]) {
      m.count = state.current.length
      m.instanceMatrix.needsUpdate = true
    }
  })
  return (
    <>
      <instancedMesh ref={sticks} args={[undefined, undefined, MAX]} frustumCulled={false} castShadow>
        <boxGeometry args={[0.11, 0.007, 0.007]} />
        <meshStandardMaterial color="#e8bd78" roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={heads} args={[undefined, undefined, MAX]} frustumCulled={false}>
        <sphereGeometry args={[0.0085, 8, 6]} />
        <meshStandardMaterial color="#c8201c" roughness={0.5} />
      </instancedMesh>
    </>
  )
}

const CHAIR = '#9a5429'

function Seat({ slot, look, cards, mood, active, out }: { slot: Slot; look: Look; cards: number; mood: Mood; active: boolean; out?: boolean }) {
  const [x, z] = seatPoint(slot, 1.38)
  return (
    // olhando para o centro da mesa: +z local aponta para dentro
    <group position={[x, 0, z]} rotation-y={seatAngle(slot) + Math.PI}>
      <Toon geometry={rbox(0.52, 0.07, 0.5, 0.03)} position={[0, 0.45, 0]} color={CHAIR} />
      {[0.66, 0.84, 1.02].map((y) => (
        <Toon key={y} geometry={rbox(0.5, 0.1, 0.05, 0.022)} position={[0, y, -0.27]} color={CHAIR} />
      ))}
      {[-0.23, 0.23].map((lx) => (
        <group key={lx}>
          <Toon geometry={rbox(0.065, 1.12, 0.065, 0.025)} position={[lx, 0.56, -0.25]} color={CHAIR} />
          <Toon geometry={rbox(0.065, 0.45, 0.065, 0.025)} position={[lx, 0.225, 0.2]} color={CHAIR} />
        </group>
      ))}
      {!out && (
        <Suspense fallback={null}>
          <Person look={look} mood={mood} active={active} seed={slot} cards={cards} />
        </Suspense>
      )}
    </group>
  )
}

/** Guaraná gelado e um copo com gelo. */
function Drinks() {
  const label = useMemo(
    () =>
      paint(512, 256, (g) => {
        g.fillStyle = '#138a4a'
        g.fillRect(0, 0, 512, 256)
        for (const x of [128, 384]) {
          g.fillStyle = '#e63b3b'
          g.beginPath()
          g.arc(x, 88, 46, 0, 7)
          g.fill()
          g.fillStyle = '#fff'
          g.beginPath()
          g.arc(x, 88, 17, 0, 7)
          g.fill()
          g.font = '44px Shrikhand'
          g.textAlign = 'center'
          g.fillText('guaraná', x, 186)
        }
      }),
    [],
  )
  return (
    <>
      <group position={[-0.74, FELT_Y, 0.2]}>
        <Toon position-y={0.075} rotation-y={0.4} map={label}>
          <cylinderGeometry args={[0.042, 0.042, 0.13, 24, 1, true]} />
        </Toon>
        <Toon position-y={0.146} color="#d9dee0">
          <cylinderGeometry args={[0.034, 0.042, 0.014, 24]} />
        </Toon>
        <Toon position-y={0.006} color="#d9dee0">
          <cylinderGeometry args={[0.042, 0.036, 0.012, 24]} />
        </Toon>
      </group>
      <group position={[0.76, FELT_Y, 0.12]}>
        {[[0, 0.035, 0.008], [0.012, 0.075, -0.01], [-0.012, 0.1, 0.006]].map((p, i) => (
          <Toon key={i} geometry={rbox(0.036, 0.036, 0.036, 0.008)} position={p as [number, number, number]} rotation={[i, i * 2, 0]} color="#e2f6fb" ink={false} />
        ))}
        <mesh position-y={0.08}>
          <cylinderGeometry args={[0.05, 0.04, 0.16, 20, 1, true]} />
          <meshStandardMaterial color="#c9f1f5" transparent opacity={0.38} side={DoubleSide} roughness={0.1} depthWrite={false} />
          <Ink />
        </mesh>
        <Limb a={[0.01, 0.03, 0]} b={[-0.035, 0.21, 0.02]} r={0.006} color="#ff5d73" ink={false} />
      </group>
    </>
  )
}

/** Expressão a partir do que todos na mesa já sabem: não entrega a mão de ninguém. */
function moodOf(view: View, { id, status }: PublicPlayer): Mood {
  if (view.result) return view.result.winnerId === id ? 'laugh' : 'puzzled'
  if (status === 'FOLDED') return 'puzzled'
  if (view.event?.kind === 'BET' && view.event.playerId === id) return 'bluff'
  return view.turnId === id ? 'think' : 'smile'
}

const MOODS: Mood[] = ['smile', 'laugh', 'think', 'puzzled', 'bluff']
/** O personagem sendo montado, sozinho na varanda, passando pelas expressões. */
export function Model({ look }: { look: Look }) {
  const [step, setStep] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setStep((n) => n + 1), 2600)
    return () => clearInterval(id)
  }, [])
  return <Seat slot={2} look={look} cards={5} mood={MOODS[step % MOODS.length]} active={false} />
}

export function Table({ view, act, canDraw }: { view: View | null; act: (a: Action) => void; canDraw: boolean }) {
  usePortrait() // girar o aparelho muda os assentos de lugar
  return (
    <>
      <Furniture />
      <Drinks />
      {view && (
        <>
          <Piles view={view} act={act} canDraw={canDraw} />
          <Matches view={view} />
          {seating(view).map(
            ({ player, slot }) =>
              slot !== 0 && (
                <Seat key={player.id} slot={slot} look={player.look} cards={player.handCount} mood={moodOf(view, player)} active={view.turnId === player.id} out={player.status === 'ELIMINATED'} />
              ),
          )}
        </>
      )}
    </>
  )
}
