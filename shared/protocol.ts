import type { Card } from './cards.js'
import type { Look } from './look.js'

/** Opções de rodadas por partida; 0 = sem limite. */
export const ROUND_LIMITS = [5, 10, 20, 0]

export const BOT_LEVELS = ['easy', 'medium', 'hard'] as const
export type BotLevel = (typeof BOT_LEVELS)[number]

/** Cenários da mesa; o primeiro é o padrão. */
export const PLACES = ['hillside', 'beachfront', 'beachhouse'] as const
export type Place = (typeof PLACES)[number]

export type Action =
  | { type: 'START' | 'CALL' | 'FOLD' | 'WIN' | 'REBATE' | 'LEAVE' | 'TICK' }
  | { type: 'BET'; amount: number }
  | { type: 'SIT_OUT'; on: boolean }
  | { type: 'UNTIMED'; on: boolean }
  | { type: 'MAX_ROUNDS'; rounds: number }
  | { type: 'PLACE'; place: Place }
  | { type: 'ADD_BOT'; level: BotLevel }
  | { type: 'REMOVE_BOT'; id: string }
  | { type: 'DRAW'; from: 'pile' | 'discard' }
  | { type: 'DISCARD'; card: Card }

export type ClientMsg =
  | { t: 'join'; code: string | null; name: string; look: Look; token: string }
  | { t: 'act'; action: Action }
  | { t: 'ping' }

export type ServerMsg = { t: 'state'; view: View } | { t: 'error'; code: ErrorCode; fatal?: boolean }

export type ErrorCode =
  | 'TABLE_NOT_FOUND'
  | 'TABLE_BUSY'
  | 'NAME_REQUIRED'
  | 'SERVER'
  | 'OWNER_ONLY'
  | 'BET_LIMIT'
  | 'AUCTION_OPEN'
  | 'AUCTION_OVER'
  | 'WATCHING'
  | 'ALREADY_STARTED'
  | 'NEED_PLAYERS'
  | 'WAIT_ROUND'
  | 'NO_REBATE'
  | 'NOT_YOUR_TURN'
  | 'ALREADY_DREW'
  | 'HOLD'
  | 'INVALID_DRAW'
  | 'DRAW_FIRST'
  | 'NOT_IN_HAND'
  | 'KEEP_DRAWN'
  | 'NOT_WINNING'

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
  kind: 'DEAL' | 'BET' | 'CALL' | 'FOLD' | 'DRAW' | 'DISCARD' | 'WIN' | 'LEAVE'
  playerId: string
  from?: 'pile' | 'discard'
  amount?: number
}

export interface PublicPlayer {
  id: string
  name: string
  look: Look
  /** Dificuldade, se for bot; null se for gente. */
  bot: BotLevel | null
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
  /** Rodadas da partida; 0 = sem limite. Empate na última pede rodada extra. */
  maxRounds: number
  /** Tempo desde o início da partida; null no lobby. */
  elapsedMs: number | null
  pot: number
  /** Valor da rodada; 0 enquanto ninguém definiu. */
  stake: number
  /** Regra da mesa: com 3 ou mais na rodada, dá para ficar de fora. */
  canSitOut: boolean
  /** Regra da mesa: as pessoas jogam sem prazo. */
  untimed: boolean
  /** Cenário escolhido por quem abriu a mesa. */
  place: Place
  dealerId: string | null
  turnId: string | null
  step: 'DRAW' | 'DISCARD'
  remainingMs: number | null
  /** Quando avisar o servidor (TICK): fim do prazo ou jogada de um bot. */
  wakeMs: number | null
  /** Tempo em que a compra fica travada porque alguém pode pedir rebate. */
  holdMs: number
  drawCount: number
  discardTop: Card | null
  discardCount: number
  players: PublicPlayer[]
  hand: Card[]
  drawn: Card | null
  can: { toCall: number; maxBet: number; openBet: boolean; takeDiscard: boolean; win: boolean; rebate: boolean }
  result: Result | null
  event: GameEvent | null
}
