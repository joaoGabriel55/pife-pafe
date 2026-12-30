/** Gera rive/table3d/{day.bin,table.mesh,hillside.mesh,atlas.webp,cards.webp} a partir da cena do jogo. Precisa do Google Chrome. */
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'
import WebSocket from 'ws'
import { KEYS, LOOP_MS } from '../../src/scene/day.ts'

const out = new URL('../../rive/table3d/', import.meta.url)
// A ordem é a que rive/table3d/daylight.as lê.
const colors = ['low', 'mid', 'top', 'halo', 'core', 'disc', 'cloud', 'cloudSun', 'rim', 'deep', 'shallow', 'spec', 'foam', 'haze', 'sun', 'above', 'below', 'fill', 'tint', 'hillA', 'hillB', 'hillC']
const numbers = ['stars', 'sunPower', 'abovePower', 'fillPower', 'env', 'lamp', 'bounce']
const day = KEYS.flatMap(({ at, state }) => [at, ...colors.flatMap((c) => state[c].toArray()), ...state.body.toArray(), ...numbers.map((n) => state[n])])
if (day.some((n) => !Number.isFinite(n))) throw new Error('day.ts tem um valor que não é número')
writeFileSync(new URL('day.bin', out), new Float32Array([KEYS.length, LOOP_MS / 1000, ...day]))

const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const profile = mkdtempSync(join(tmpdir(), 'rive-bake-'))
const chrome = spawn('google-chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=gl', '--force-prefers-reduced-motion', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
const gone = new Promise((ok) => chrome.on('exit', ok))
try {
  const endpoint = await new Promise((ok, no) => {
    let text = ''
    chrome.on('error', no)
    chrome.stderr.on('data', (d) => {
      text += d
      const found = text.match(/ws:\/\/\S+/)
      if (found) ok(new URL(found[0]))
    })
  })
  const page = (await (await fetch(`http://${endpoint.host}/json`)).json()).find((t) => t.type === 'page')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((ok) => ws.on('open', ok))
  let id = 0
  const send = (method, params) =>
    new Promise((ok) => {
      const mine = ++id
      const hear = (raw) => {
        const m = JSON.parse(raw)
        if (m.id === mine) ws.off('message', hear), ok(m.result)
      }
      ws.on('message', hear)
      ws.send(JSON.stringify({ id: mine, method, params }))
    })
  const read = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value
  await send('Page.navigate', { url: `http://localhost:${server.config.server.port}/tools/rive-3d/bake.html` })
  let error
  for (let i = 0; i < 60 && error === undefined; i++) {
    await new Promise((ok) => setTimeout(ok, 500))
    error = await read('window.baked && (window.baked.error ?? null)')
  }
  if (error !== null) throw new Error(error ?? 'a página não terminou em 30 s')
  writeFileSync(new URL('table.mesh', out), Buffer.from(await read('window.baked.mesh'), 'base64'))
  writeFileSync(new URL('hillside.mesh', out), Buffer.from(await read('window.baked.hillside'), 'base64'))
  writeFileSync(new URL('atlas.webp', out), Buffer.from(await read('window.baked.atlas'), 'base64'))
  writeFileSync(new URL('cards.webp', out), Buffer.from(await read('window.baked.cards'), 'base64'))
  console.log(await read('JSON.stringify(window.baked.report)'))
} finally {
  chrome.kill()
  await gone
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
  await server.close()
}
