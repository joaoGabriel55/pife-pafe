import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { type DirectionalLight, type HemisphereLight, MathUtils, type PerspectiveCamera, PMREMGenerator, type PointLight, Vector3 } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Look } from '../../shared/look'
import type { Action, Place, View } from '../../shared/protocol'
import { seatPoint, type Slot } from '../seats'
import { Porch, Village } from './BeachHouse'
import { advance, day } from './day'
import { Hillside } from './Hillside'
import { Seascape } from './Seascape'
import { DISCARD, FELT_Y, Model, PILE, POT, Table } from './Table'
import { coarse, reducedMotion } from './util'
import { Veranda } from './Veranda'

/** Pontos 3D que têm rótulo em HTML por cima (elementos `#at-<nome>`). */
const ANCHORS: Record<string, Vector3> = {
  pot: new Vector3(POT[0] - 0.33, FELT_Y, POT[1] - 0.06),
  pile: new Vector3(PILE[0] - 0.27, FELT_Y, PILE[1]),
  discard: new Vector3(DISCARD[0] + 0.27, FELT_Y, DISCARD[1]),
}
for (const slot of [1, 2, 3]) ANCHORS[`seat-${slot}`] = new Vector3()

function Rig({ seated, dressing }: { seated: boolean; dressing: boolean }) {
  const size = useThree((s) => s.size)
  const tmp = useMemo(() => ({ eye: new Vector3(), look: new Vector3(), at: new Vector3(0, 1.5, -4), p: new Vector3() }), [])
  useFrame(({ camera, pointer }, dt) => {
    const cam = camera as PerspectiveCamera
    const aspect = size.width / size.height
    const tall = MathUtils.clamp((1.25 - aspect) / 0.75, 0, 1) // 0 = paisagem, 1 = celular em pé
    const k = reducedMotion ? 1 : 1 - Math.exp(-dt * 2.2)
    if (dressing) {
      // o personagem fica no espaço que o painel deixa livre: à esquerda, ou em cima no celular
      tmp.eye.set(0, 1.28, 0.2 + tall * 0.85)
      tmp.look.set(0.4 * (1 - tall), 0.92 - tall * 0.5, -1.3)
    } else if (seated) {
      tmp.eye.set(0, 1.66 + tall * 0.24, 1.95 + tall * 1.6)
      tmp.look.set(0, 0.88 - tall * 0.5, -1)
    } else {
      tmp.eye.set(0, 1.75, 1.7)
      tmp.look.set(0.3, 1.62, -4)
    }
    if (!reducedMotion) {
      tmp.eye.x += pointer.x * 0.1
      tmp.eye.y += pointer.y * 0.04
    }
    cam.position.lerp(tmp.eye, k)
    tmp.at.lerp(tmp.look, k)
    cam.lookAt(tmp.at)
    const fov = MathUtils.lerp(55, 66, tall)
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov
      cam.updateProjectionMatrix()
    }
    cam.updateMatrixWorld()
    for (const slot of [1, 2, 3] as Slot[]) {
      const [x, z] = seatPoint(slot, 1.38)
      // em pé as três placas dividem a largura: a do fundo sobe para não encostar nas outras
      ANCHORS[`seat-${slot}`].set(x, 1.66 + tall * (slot === 2 ? 0.26 : -0.1), z)
    }
    for (const [name, point] of Object.entries(ANCHORS)) {
      const el = document.getElementById(`at-${name}`)
      if (!el) continue
      tmp.p.copy(point)
      if (!name.startsWith('seat')) {
        // em pé o rótulo ocupa mais mesa
        tmp.p.x *= 1 + tall * 0.45
        tmp.p.z += tall * (name === 'pot' ? -0.06 : 0.2)
      }
      tmp.p.project(cam)
      const half = el.offsetWidth / 2 + 6
      const x = MathUtils.clamp(((tmp.p.x + 1) / 2) * size.width, half, size.width - half)
      el.style.transform = `translate(-50%, -50%) translate(${x}px, ${((1 - tmp.p.y) / 2) * size.height}px)`
    }
  })
  return null
}

/** Luzes da varanda, que seguem a hora da partida. */
function DayLight({ view, on }: { view: View | null; on: boolean }) {
  const sun = useRef<DirectionalLight>(null!)
  const above = useRef<HemisphereLight>(null!)
  const fill = useRef<DirectionalLight>(null!)
  const lamp = useRef<PointLight>(null!)
  const start = useRef<number | null>(null)
  useEffect(() => {
    start.current = view?.elapsedMs == null ? null : performance.now() - view.elapsedMs
  }, [view])
  // prioridade -1: atualiza `day` antes de quem o lê no mesmo quadro
  useFrame(({ scene }, dt) => {
    advance(on && start.current !== null ? performance.now() - start.current : null, 1 - Math.exp(-dt * 1.6))
    sun.current.color.copy(day.sun)
    sun.current.intensity = day.sunPower
    above.current.color.copy(day.above)
    above.current.groundColor.copy(day.below)
    above.current.intensity = day.abovePower
    fill.current.color.copy(day.fill)
    fill.current.intensity = day.fillPower
    lamp.current.intensity = day.lamp * 5
    scene.environmentIntensity = day.env
  }, -1)
  return (
    <>
      {/* luz mais alta que o sol visível: a 5° ela não alcançaria o tampo da mesa */}
      <directionalLight
        ref={sun}
        position={[1.6, 5.2, -11]}
        castShadow
        shadow-mapSize={coarse ? [1024, 1024] : [2048, 2048]}
        shadow-camera-left={-5}
        shadow-camera-right={5}
        shadow-camera-top={5}
        shadow-camera-bottom={-5}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
      <hemisphereLight ref={above} />
      {/* do lado da câmera: ilumina os rostos, que estão contra o sol */}
      <directionalLight ref={fill} position={[-2.5, 3, 5]} />
      {/* lâmpada da varanda, acesa à noite */}
      <pointLight ref={lamp} position={[0, 2.25, -0.1]} color="#ffb765" intensity={0} distance={9} />
    </>
  )
}

/** Luz ambiente macia de estúdio, a mesma técnica do exemplo webgl_animation_keyframes. */
function SoftLight() {
  const { gl, scene } = useThree()
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04)
    scene.environment = env.texture
    return () => {
      scene.environment = null
      env.dispose()
      pmrem.dispose()
    }
  }, [gl, scene])
  return null
}

export default function Scene(props: { view: View | null; act: (a: Action) => void; canDraw: boolean; dressing: Look | null; dayCycle: boolean; place: Place }) {
  return (
    <Canvas shadows dpr={[1, coarse ? 1.5 : 1.75]} camera={{ position: [0, 1.75, 1.7], fov: 52, near: 0.1, far: 1000 }} aria-hidden>
      <Rig seated={!!props.view} dressing={!!props.dressing} />
      <DayLight view={props.view} on={props.dayCycle && !props.dressing} />
      <SoftLight />
      <Seascape place={props.place} />
      {props.place === 'hillside' && <Hillside />}
      {props.place === 'beachhouse' && <Village />}
      {props.place === 'beachhouse' ? <Porch /> : <Veranda />}
      {props.dressing ? <Model look={props.dressing} /> : <Table {...props} />}
    </Canvas>
  )
}
