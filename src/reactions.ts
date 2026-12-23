import { useEffect, useState } from 'react'
import type { View } from '../shared/protocol'

export type Mood = 'good' | 'bad' | 'hype'
export interface Reaction {
  playerId: string
  mood: Mood
  v: number
}

const BIG_BET = 5
const SHOWN_MS = 4000

/** Sorteio igual em todas as telas: só usa o que todos recebem. */
const draw = (seed: string) => [...seed].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261) >>> 8

/** Ao dar as cartas, alguém comenta a mão por pura bagunça: é sorteio e não diz nada sobre as cartas. */
export function reactionTo(view: View): Reaction | null {
  const { event, v } = view
  if (!event || view.status === 'LOBBY') return null
  if (event.kind === 'DEAL') {
    const pick = draw(`${view.code}${v}`)
    const talkers = view.players.filter((p) => p.status === 'ACTIVE')
    return { playerId: talkers[(pick >>> 1) % talkers.length].id, mood: pick % 2 ? 'good' : 'bad', v }
  }
  const hype =
    (event.kind === 'BET' && event.amount! >= BIG_BET) ||
    (event.kind === 'DRAW' && event.from === 'discard') ||
    (event.kind === 'WIN' && view.result?.reason !== 'WO')
  return hype ? { playerId: event.playerId, mood: 'hype', v } : null
}

/** A fala fica alguns segundos na tela, mesmo que o jogo já tenha andado. */
export function useReaction(view: View) {
  const [shown, setShown] = useState<Reaction | null>(null)
  useEffect(() => {
    const next = reactionTo(view)
    if (next) setShown(next)
  }, [view.v])
  useEffect(() => {
    if (!shown) return
    const id = setTimeout(() => setShown(null), SHOWN_MS)
    return () => clearTimeout(id)
  }, [shown])
  return shown
}
