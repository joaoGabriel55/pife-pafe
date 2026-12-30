import { useFrame } from '@react-three/fiber'
import type { Rive } from '@rive-app/webgl2'
import wasm from '@rive-app/webgl2/rive.wasm?url'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AdditiveBlending, Color, type Group, type MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, VideoTexture } from 'three'
import { day } from './day'
import { Clay, rbox } from './toon'
import { coarse, paint, reducedMotion } from './util'

/** Folha desenhada pelo Rive (rive/beachhouse/scene.rml): três recortes, em pixels. */
const SHEET = { w: 2080, h: 1540 }
const VIEW = [0, 0, 2080, 400] as const
const VERANDA = [0, 400, 1920, 1040] as const
const LIGHTS = [0, 1440, 520, 100] as const

const FRONT = -2.9
/** Olhos de quem está à mesa, o ponto de vista em que o cenário foi desenhado. */
const EYE = { y: 1.66, z: 1.95 }
/** A vila fica logo antes do mar; cresce na mesma proporção da distância. */
const VIEW_Z = -14.9
const GROW = (EYE.z - VIEW_Z) / (EYE.z - FRONT)
/** Redesenhos do Rive por segundo: o balanço é lento, e a folha inteira custa caro a cada quadro. */
const RATE = 20
/** Segundos até o cenário aparecer: o plano gratuito do Rive abre com 2,3 s de tela preta com a marca. */
const SPLASH = 3
const LAMP = new Color('#d9a070')

function cut([x, y, w, h]: readonly [number, number, number, number], width: number, height: number) {
  const g = new PlaneGeometry(width, height)
  const uv = g.attributes.uv
  // um pixel de folga, para o recorte vizinho não vazar na borda
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + 1 + uv.getX(i) * (w - 2)) / SHEET.w, 1 - (y + 1 + (1 - uv.getY(i)) * (h - 2)) / SHEET.h)
  return g
}

/** Roda o Rive num canvas fora da página e o entrega como textura. */
function useSheet() {
  const [sheet, setSheet] = useState<VideoTexture | null>(null)
  useEffect(() => {
    const scale = coarse ? 0.5 : 1
    // um <canvas> fora da página mede zero, e aí o Rive não desenha
    const canvas = new OffscreenCanvas(SHEET.w * scale, SHEET.h * scale)
    // como vídeo, a cópia fica na GPU; CanvasTexture em sRGB passa pela CPU a cada quadro (8 fps)
    const texture = new VideoTexture(canvas as unknown as HTMLVideoElement)
    texture.colorSpace = SRGBColorSpace
    let rive: Rive | undefined
    let timer = 0
    let played = 0
    import('@rive-app/webgl2').then(({ Rive, RuntimeLoader }) => {
      if (timer < 0) return
      RuntimeLoader.setWasmUrl(wasm)
      rive = new Rive({
        canvas,
        src: '/beachhouse.riv',
        stateMachine: 'Scene',
        autoplay: true,
        shouldDisableRiveListeners: true,
        shouldDisableGamepad: true,
        onLoad: () => {
          setSheet(texture)
          timer = window.setInterval(() => rive!.startRendering(), 1000 / RATE)
        },
        onAdvance: ({ data }) => {
          if (!data) return
          texture.needsUpdate = true
          played += data as number
          // o Rive agenda o próximo quadro logo depois deste aviso; a pausa vem em seguida
          queueMicrotask(() => rive!.stopRendering())
          if (reducedMotion && played > SPLASH) clearInterval(timer)
        },
      })
    })
    return () => {
      clearInterval(timer)
      timer = -1
      rive?.cleanup()
      texture.dispose()
    }
  }, [])
  return sheet
}

/** Varanda de telha e tijolo diante da vila de praia, animada no Rive. O céu e o mar são os do jogo. */
export function BeachHouse() {
  const sheet = useSheet()
  const far = useRef<Group>(null)
  const village = useRef<MeshBasicMaterial>(null)
  const lights = useRef<MeshBasicMaterial>(null)
  const veranda = useRef<MeshBasicMaterial>(null)
  const parts = useMemo(() => ({ view: cut(VIEW, 10.4 * GROW, 2 * GROW), lights: cut(LIGHTS, 10.4 * GROW, 2 * GROW), veranda: cut(VERANDA, 9.6, 5.2) }), [])
  const floor = useMemo(
    () =>
      paint(512, 512, (g, rnd) => {
        g.fillStyle = '#a58c74'
        g.fillRect(0, 0, 512, 512)
        for (let x = 0; x < 4; x++)
          for (let y = 0; y < 4; y++) {
            g.fillStyle = ['#e3cfb6', '#dcc6ab', '#e8d6bf', '#d8c0a4'][Math.floor(rnd() * 4)]
            g.fillRect(x * 128 + 3, y * 128 + 3, 122, 122)
          }
      }, 4),
    [],
  )
  useFrame(({ camera }) => {
    if (!far.current) return
    // o horizonte acompanha a altura dos olhos, como o do mar
    far.current.position.y = camera.position.y
    village.current!.color.copy(day.above).lerp(day.tint, day.lamp)
    lights.current!.opacity = day.lamp
    veranda.current!.color.copy(day.above).lerp(LAMP, day.lamp)
  })
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 1.2]} receiveShadow>
        <planeGeometry args={[9.4, 8.2]} />
        <meshStandardMaterial map={floor} roughness={0.7} />
      </mesh>
      {/* paredes laterais: só aparecem em telas muito largas */}
      {[-1, 1].map((s) => (
        <Clay key={s} geometry={rbox(0.2, 5.2, 8.2, 0.03)} position={[s * 4.75, 2.55, 1.2]} color="#efe6d6" />
      ))}
      {sheet && (
        <>
          <group ref={far} position-z={VIEW_Z}>
            <mesh geometry={parts.view} position-y={(1.5 - EYE.y) * GROW}>
              <meshBasicMaterial ref={village} map={sheet} transparent depthWrite={false} toneMapped={false} />
            </mesh>
            <mesh geometry={parts.lights} position={[0, (1.5 - EYE.y) * GROW, 0.05]}>
              <meshBasicMaterial ref={lights} map={sheet} transparent depthWrite={false} toneMapped={false} blending={AdditiveBlending} />
            </mesh>
          </group>
          <mesh geometry={parts.veranda} position={[0, 2.55, FRONT]}>
            <meshBasicMaterial ref={veranda} map={sheet} transparent depthWrite={false} toneMapped={false} />
          </mesh>
        </>
      )}
    </>
  )
}
