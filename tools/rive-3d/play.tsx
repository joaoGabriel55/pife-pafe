/** Protótipo: uma partida de verdade, com bots, na mesa feita no Rive. Rode `npm run dev` e abra /tools/rive-3d/. */
import { Fit, Layout, Rive, RuntimeLoader, SemanticMode } from '@rive-app/webgl2'
import wasm from '@rive-app/webgl2/rive.wasm?url'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { type Action, PLACES } from '../../shared/protocol'
import { pickLocale } from '../../src/i18n'
import { useGame } from '../../src/useGame'
import src from './table3d.riv?url'

RuntimeLoader.setWasmUrl(wasm)
const params = new URLSearchParams(location.search)

function Play() {
  const { view, act, enter, error } = useGame()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [rive, setRive] = useState<Rive | null>(null)
  const [fps, setFps] = useState('carregando…')
  // segundos de partida: 0 é meio-dia e a volta leva 600; ?t=400 abre à noite
  const [hour, setHour] = useState(params.has('t') ? Number(params.get('t')) : null)

  useEffect(() => {
    // tela de celular tem 3 pixels por ponto; acima de 1,5 só custa caro
    const fit = () => r.resizeDrawingSurfaceToCanvas(Math.min(devicePixelRatio, 1.5))
    const r = new Rive({
      canvas: canvas.current!,
      src,
      autoplay: true,
      enableGPUCanvas: true,
      autoBind: true,
      // botões do Rive viram botões de verdade para teclado e leitor de tela
      semanticsMode: SemanticMode.Enabled,
      semanticsOptions: { riveCanvasLabel: 'Mesa de Pife-Pafe' },
      layout: new Layout({ fit: Fit.Layout }),
      onLoad: () => {
        fit()
        const table = r.viewModelInstance!
        table.boolean('calm')!.value = params.has('calm') || matchMedia('(prefers-reduced-motion: reduce)').matches
        table.string('locale')!.value = pickLocale([params.get('lang'), ...navigator.languages])
        table.trigger('send')!.on(() => act(JSON.parse(table.string('action')!.value) as Action))
        setRive(r)
      },
      onLoadError: () => setFps('o arquivo não carregou'),
    })
    addEventListener('resize', fit)
    let frames = 0
    let since = performance.now()
    let id = requestAnimationFrame(function count(now) {
      frames++
      if (now - since > 1000) {
        setFps(`${Math.round((frames * 1000) / (now - since))} fps · ${innerWidth}×${innerHeight} · ${devicePixelRatio}x`)
        frames = 0
        since = now
      }
      id = requestAnimationFrame(count)
    })
    return () => {
      removeEventListener('resize', fit)
      cancelAnimationFrame(id)
      r.cleanup()
    }
  }, [act])

  useEffect(() => enter('Você', null), [enter])
  // o app é só um cano: o que o servidor manda vai inteiro para a cena
  useEffect(() => {
    if (rive && view) rive.viewModelInstance!.string('view')!.value = JSON.stringify(view)
  }, [rive, view])
  useEffect(() => {
    const elapsed = hour ?? (view?.elapsedMs == null ? null : view.elapsedMs / 1000)
    if (rive && elapsed !== null) rive.viewModelInstance!.number('elapsed')!.value = elapsed
  }, [rive, view, hour])
  // ?place=beachhouse troca o cenário; sem isso, vale o do servidor
  const place = PLACES.find((p) => p === params.get('place'))
  // enche a mesa de bots e começa, um passo por resposta do servidor
  useEffect(() => {
    if (view?.status !== 'LOBBY') return
    if (place && view.place !== place) act({ type: 'PLACE', place })
    else if (view.players.length < 4) act({ type: 'ADD_BOT', level: 'easy' })
    else act({ type: 'START' })
  }, [view, act, place])

  return (
    <>
      <canvas ref={canvas} aria-label="Mesa de Pife-Pafe em 3D" />
      <output>{error ? error.code : fps}</output>
      <nav>
        <label>Hora <input type="range" min="0" max="599" value={hour ?? 0} onChange={(e) => setHour(e.target.valueAsNumber)} /></label>
      </nav>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<Play />)
