import { useSyncExternalStore } from 'react'
import type { View } from '../shared/protocol'

/** Posição à mesa vista por mim: 0 = eu, 1 = direita, 2 = frente, 3 = esquerda. */
export type Slot = 0 | 1 | 2 | 3
const SLOTS: Record<number, Slot[]> = { 0: [], 1: [0], 2: [0, 2], 3: [0, 1, 3], 4: [0, 1, 2, 3] }

export function seating(view: View) {
  const n = view.players.length
  const me = Math.max(0, view.players.findIndex((p) => p.id === view.you))
  return view.players.map((player, i) => ({ player, slot: SLOTS[n][(i - me + n) % n] }))
}

const upright = matchMedia('(max-aspect-ratio: 4/5)')
export const usePortrait = () =>
  useSyncExternalStore(
    (cb) => (upright.addEventListener('change', cb), () => upright.removeEventListener('change', cb)),
    () => upright.matches,
  )

/** Com a tela em pé, os vizinhos sentam mais para o fundo, senão ficariam cortados nas laterais. */
export const seatAngle = (slot: Slot) => [0, 1, Math.PI, -1][slot] * (slot % 2 ? (upright.matches ? 2.34 : 1.9) : 1)
/** Ponto no chão a `r` metros do centro, na direção do assento. */
export const seatPoint = (slot: Slot, r: number): [number, number] => [Math.sin(seatAngle(slot)) * r, Math.cos(seatAngle(slot)) * r]
