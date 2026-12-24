import { useCallback, useEffect, useRef, useState } from 'react'
import { cleanLook, type Look, LOOKS } from '../shared/look'
import type { Action, ClientMsg, ErrorCode, ServerMsg, View } from '../shared/protocol'

// ?p=2 dá outra identidade na mesma máquina, para testar com várias abas.
const params = new URLSearchParams(location.search)
const suffix = params.get('p') ?? ''
const KEY = { token: `pife-token${suffix}`, name: `pife-nome${suffix}`, look: `pife-visual${suffix}`, day: `pife-dia${suffix}`, music: `pife-musica${suffix}`, room: `pife-mesa${suffix}` }

function token() {
  let t = localStorage.getItem(KEY.token)
  if (!t) {
    t = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
    localStorage.setItem(KEY.token, t)
  }
  return t
}

function setUrl(code: string | null) {
  const url = new URL(location.href)
  if (code) url.searchParams.set('mesa', code)
  else url.searchParams.delete('mesa')
  history.replaceState(null, '', url)
}

function firstLook(): Look {
  try {
    const saved = localStorage.getItem(KEY.look)
    if (saved) return cleanLook(JSON.parse(saved))
  } catch {
    // visual salvo ilegível: começa do modelo base
  }
  // Camisa sorteada para quem não personalizar não ficar idêntico ao vizinho.
  return { ...cleanLook(null), shirt: Math.floor(Math.random() * LOOKS.shirt.length) }
}

/** Passagem do dia na cena: preferência de cada jogador, ligada por padrão. */
export function useDayCycle() {
  const [on, setOn] = useState(() => localStorage.getItem(KEY.day) !== 'nao')
  const toggle = () => {
    localStorage.setItem(KEY.day, on ? 'nao' : 'sim')
    setOn(!on)
  }
  return [on, toggle] as const
}

const music = new Audio()
music.preload = 'none' // só baixa quando for tocar
music.src = '/bossa-antigua.mp3'
music.loop = true // o arquivo já é baixinho: o iPhone ignora `volume`

/** Música de fundo enquanto `playing`: preferência de cada jogador, ligada por padrão. */
export function useMusic(playing: boolean) {
  const [on, setOn] = useState(() => localStorage.getItem(KEY.music) !== 'nao')
  useEffect(() => {
    if (!playing || !on) return
    // O navegador só libera som depois de um toque na página: se recusar, o próximo toque tenta de novo.
    const sync = () => (document.hidden ? music.pause() : void music.play().catch(() => {}))
    const events = ['visibilitychange', 'click', 'keydown']
    sync()
    for (const e of events) document.addEventListener(e, sync)
    return () => {
      for (const e of events) document.removeEventListener(e, sync)
      music.pause()
    }
  }, [playing, on])
  const toggle = () => {
    localStorage.setItem(KEY.music, on ? 'nao' : 'sim')
    setOn(!on)
  }
  return [on, toggle] as const
}

export const savedName = () => localStorage.getItem(KEY.name) ?? ''
export const invitedTo = params.get('mesa')?.toUpperCase() ?? ''

export function useGame() {
  const [view, setView] = useState<View | null>(null)
  const [error, setError] = useState<{ code: ErrorCode } | null>(null)
  const [online, setOnline] = useState(true)
  const [joining, setJoining] = useState(false)
  const [look, setLook] = useState(firstLook)
  const lookRef = useRef(look)
  const ws = useRef<WebSocket | null>(null)
  /** Mesa desejada; null = não reconectar. */
  const want = useRef<{ code: string | null; name: string } | null>(null)

  const send = useCallback((msg: ClientMsg) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(msg))
  }, [])

  const connect = useCallback(
    (delay = 500) => {
      const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/ws`)
      ws.current = socket
      socket.onopen = () => {
        delay = 500
        if (want.current) send({ t: 'join', ...want.current, look: lookRef.current, token: token() })
      }
      socket.onmessage = (e) => {
        if (ws.current !== socket || !want.current) return
        const msg = JSON.parse(e.data) as ServerMsg
        setJoining(false)
        if (msg.t === 'error') {
          setError({ code: msg.code })
          if (msg.fatal) {
            want.current = null
            localStorage.removeItem(KEY.room)
            setView(null)
            socket.close()
          }
          return
        }
        setOnline(true)
        want.current.code = msg.view.code
        localStorage.setItem(KEY.room, msg.view.code)
        setUrl(msg.view.code)
        setView(msg.view)
      }
      // A Vercel encerra a conexão no tempo máximo da função: reconectar é o caminho normal.
      socket.onclose = () => {
        if (ws.current !== socket || !want.current) return
        setOnline(false)
        setTimeout(() => want.current && ws.current === socket && connect(Math.min(delay * 2, 8000)), delay)
      }
    },
    [send],
  )

  const enter = useCallback(
    (name: string, code: string | null) => {
      localStorage.setItem(KEY.name, name)
      want.current = { name, code }
      setJoining(true)
      setError(null)
      connect()
    },
    [connect],
  )

  const act = useCallback((action: Action) => send({ t: 'act', action }), [send])

  const leave = useCallback(() => {
    act({ type: 'LEAVE' })
    want.current = null
    localStorage.removeItem(KEY.room)
    setUrl(null)
    setView(null)
    ws.current?.close()
  }, [act])

  const sit = useCallback(() => want.current && send({ t: 'join', ...want.current, look: lookRef.current, token: token() }), [send])

  /** No lobby, entrar de novo com outro visual atualiza o personagem para todos. */
  const dress = useCallback(
    (next: Look) => {
      localStorage.setItem(KEY.look, JSON.stringify(next))
      lookRef.current = next
      setLook(next)
      sit()
    },
    [sit],
  )

  useEffect(() => {
    if (invitedTo && savedName() && localStorage.getItem(KEY.room) === invitedTo) enter(savedName(), invitedTo)
    return () => {
      want.current = null
      ws.current?.close()
    }
  }, [enter])

  // O servidor não mantém relógio: qualquer cliente avisa que o prazo venceu ou que um bot deve jogar e ele confere.
  useEffect(() => {
    if (view?.wakeMs == null) return
    let id = setTimeout(function fire() {
      act({ type: 'TICK' })
      id = setTimeout(fire, 2000)
    }, view.wakeMs + 150)
    return () => clearTimeout(id)
  }, [view, act])

  useEffect(() => {
    const id = setInterval(() => send({ t: 'ping' }), 25_000)
    return () => clearInterval(id)
  }, [send])

  useEffect(() => {
    if (!error) return
    const id = setTimeout(() => setError(null), 4000)
    return () => clearTimeout(id)
  }, [error])

  return { view, error, online, joining, enter, act, leave, sit, look, dress }
}
