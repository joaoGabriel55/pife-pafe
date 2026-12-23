import type { Card } from './cards.js'
import type { Look } from './look.js'

export type Action =
  | { type: 'START' | 'CHECK' | 'CALL' | 'FOLD' | 'WIN' | 'REBATE' | 'LEAVE' | 'TICK' }
  | { type: 'RAISE'; to: number }
  | { type: 'DRAW'; from: 'pile' | 'discard' }
  | { type: 'DISCARD'; card: Card }

export type ClientMsg =
  | { t: 'join'; code: string | null; name: string; look: Look; token: string }
  | { t: 'act'; action: Action }
  | { t: 'ping' }

export type ServerMsg = { t: 'state'; view: View } | { t: 'error'; msg: string; fatal?: boolean }

export type PlayerStatus = 'ACTIVE' | 'FOLDED' | 'ELIMINATED'
export type WinReason = 'BATIDA' | 'PIFE_DE_MAO' | 'REBATE' | 'WO'

export interface Result {
  winnerId: string
  reason: WinReason
  amount: number
  melds: Card[][]
}

/** Último acontecimento da mesa: alimenta animações e avisos. */
export interface GameEvent {
  kind: 'DEAL' | 'CHECK' | 'CALL' | 'RAISE' | 'FOLD' | 'DRAW' | 'DISCARD' | 'WIN' | 'LEAVE'
  playerId: string
  from?: 'pile' | 'discard'
  amount?: number
}

export interface PublicPlayer {
  id: string
  name: string
  look: Look
  matches: number
  bet: number
  status: PlayerStatus
  handCount: number
}

/** O que UM jogador pode ver. Nunca contém a mão dos outros. */
export interface View {
  v: number
  code: string
  you: string | null
  status: 'LOBBY' | 'IN_PROGRESS' | 'GAME_OVER'
  phase: 'AUCTION' | 'PLAYER_TURN' | 'SETTLEMENT'
  round: number
  /** Tempo desde o início da partida; null no lobby. */
  elapsedMs: number | null
  pot: number
  highestBet: number
  dealerId: string | null
  turnId: string | null
  step: 'DRAW' | 'DISCARD'
  remainingMs: number | null
  /** Tempo em que a compra fica travada porque alguém pode pedir rebate. */
  holdMs: number
  drawCount: number
  discardTop: Card | null
  discardCount: number
  players: PublicPlayer[]
  hand: Card[]
  drawn: Card | null
  can: { toCall: number; maxBet: number; raise: boolean; takeDiscard: boolean; win: boolean; rebate: boolean }
  result: Result | null
  event: GameEvent | null
}
