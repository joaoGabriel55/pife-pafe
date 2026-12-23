import { randomInt } from 'node:crypto'
import http from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'
import { apply, type Game, GameError, join, newGame, viewFor } from '../server/engine.js'
import { getStore } from '../server/store.js'
import type { ClientMsg, ServerMsg } from '../shared/protocol.js'

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ' // sem I e O, que confundem ao ditar o código
const newCode = () => Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')

const send = (ws: WebSocket, msg: ServerMsg) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(msg))

/** Lê, aplica e grava; repete se outra instância gravou antes. */
async function mutate(code: string, change: (g: Game) => boolean, create = false): Promise<Game> {
  const store = await getStore()
  for (let i = 0; i < 8; i++) {
    const g = (await store.get(code)) ?? (create ? newGame(code) : null)
    if (!g) throw new GameError('Mesa não encontrada.')
    if (!change(g)) return g
    g.v++
    if (await store.save(g)) return g
  }
  throw new GameError('A mesa está ocupada. Tente de novo.')
}

async function joinRoom(ws: WebSocket, msg: Extract<ClientMsg, { t: 'join' }>) {
  const name = String(msg.name ?? '').trim().slice(0, 16)
  const token = String(msg.token ?? '')
  const code = msg.code ? String(msg.code).toUpperCase() : newCode()
  if (!name) throw new GameError('Escolha um nome.')
  if (!/^[0-9a-f]{32}$/.test(token) || !/^[A-Z]{5}$/.test(code)) throw new GameError('Mesa não encontrada.')

  const store = await getStore()
  await mutate(code, (g) => join(g, token, name, msg.look), !msg.code)
  let seen = 0
  const push = (g: Game) => {
    if (g.v < seen) return
    seen = g.v
    send(ws, { t: 'state', view: viewFor(g, token, Date.now()) })
  }
  const unsubscribe = await store.subscribe(code, push)
  // Lê depois de assinar, para não perder uma jogada feita nesse intervalo.
  const current = await store.get(code)
  if (current) push(current)
  return { code, token, name, unsubscribe }
}

const server = http.createServer((_req, res) => res.writeHead(426).end('WebSocket only'))
const wss = new WebSocketServer({ server, maxPayload: 1024 })

wss.on('connection', (ws) => {
  let room: Awaited<ReturnType<typeof joinRoom>> | null = null
  let queue = Promise.resolve()

  const handle = async (raw: string) => {
    try {
      const msg = JSON.parse(raw) as ClientMsg
      if (msg?.t === 'join') {
        await room?.unsubscribe()
        room = null
        room = await joinRoom(ws, msg)
      } else if (msg?.t === 'act' && room && msg.action) {
        const { code, token } = room
        await mutate(code, (g) => apply(g, token, msg.action, Date.now()))
      }
    } catch (e) {
      const known = e instanceof GameError
      if (!known) console.error(e)
      send(ws, { t: 'error', msg: known ? e.message : 'Erro no servidor. Tente de novo.', fatal: known && !room })
    }
  }
  // Uma mensagem por vez: a ordem das jogadas de um jogador importa.
  ws.on('message', (data) => (queue = queue.then(() => handle(String(data)))))
  ws.on('close', () => (queue = queue.then(async () => void (await room?.unsubscribe()?.catch(console.error)))))
  ws.on('error', console.error)
})

export default server
