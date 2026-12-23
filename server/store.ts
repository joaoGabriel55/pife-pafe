import { EventEmitter } from 'node:events'
import { createClient } from 'redis'
import { type Game, keepFor } from './engine.js'

export interface Store {
  get(code: string): Promise<Game | null>
  /** Grava e publica só se a versão no banco ainda for `g.v - 1`. Mesa encerrada é apagada em vez de gravada. */
  save(g: Game): Promise<boolean>
  subscribe(code: string, cb: (g: Game) => void): Promise<() => Promise<unknown>>
}

const key = (code: string) => `pife:${code}`

const SAVE = `
if tonumber(redis.call('HGET', KEYS[1], 'v') or '0') ~= tonumber(ARGV[1]) - 1 then return 0 end
if ARGV[3] == '0' then
  redis.call('DEL', KEYS[1])
else
  redis.call('HSET', KEYS[1], 'v', ARGV[1], 'g', ARGV[2])
  redis.call('EXPIRE', KEYS[1], ARGV[3])
end
redis.call('PUBLISH', KEYS[1], ARGV[2])
return 1`

async function redisStore(url: string): Promise<Store> {
  const db = createClient({ url })
  const sub = db.duplicate()
  // Sem listener de 'error' o processo cai a cada queda de rede; o cliente reconecta sozinho.
  for (const c of [db, sub]) c.on('error', (e) => console.error('redis', e))
  await Promise.all([db.connect(), sub.connect()])
  return {
    async get(code) {
      const raw = await db.hGet(key(code), 'g')
      return raw ? JSON.parse(raw) : null
    },
    async save(g) {
      const args = [String(g.v), JSON.stringify(g), String(keepFor(g))]
      return (await db.eval(SAVE, { keys: [key(g.code)], arguments: args })) === 1
    },
    async subscribe(code, cb) {
      const listener = (raw: string) => cb(JSON.parse(raw))
      await sub.subscribe(key(code), listener)
      return () => sub.unsubscribe(key(code), listener)
    },
  }
}

// shortcut: em memória só apaga quando todos saem, sem prazo; serve ao ambiente local, que reinicia sempre
export function memoryStore(): Store {
  const games = new Map<string, string>()
  const bus = new EventEmitter().setMaxListeners(0)
  return {
    async get(code) {
      const raw = games.get(code)
      return raw ? JSON.parse(raw) : null
    },
    async save(g) {
      const current = games.get(g.code)
      if ((current ? JSON.parse(current).v : 0) !== g.v - 1) return false
      const raw = JSON.stringify(g)
      if (keepFor(g)) games.set(g.code, raw)
      else games.delete(g.code)
      bus.emit(g.code, raw)
      return true
    },
    async subscribe(code, cb) {
      const listener = (raw: string) => cb(JSON.parse(raw))
      bus.on(code, listener)
      return async () => bus.off(code, listener)
    },
  }
}

let store: Promise<Store> | undefined

export function getStore(): Promise<Store> {
  if (store) return store
  const url = process.env.REDIS_URL ?? process.env.KV_URL
  if (!url && process.env.VERCEL)
    return Promise.reject(new Error('REDIS_URL ausente: instâncias da Vercel não compartilham memória.'))
  store = url ? redisStore(url) : Promise.resolve(memoryStore())
  store.catch(() => (store = undefined)) // tenta de novo na próxima conexão
  return store
}
