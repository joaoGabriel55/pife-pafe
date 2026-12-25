import { randomBytes, randomInt } from 'node:crypto'
import { type Card, findWin } from '../shared/cards.js'
import { cleanLook, LOOK_KEYS, type Look, randomLook } from '../shared/look.js'
import { type Action, BOT_LEVELS, type BotLevel, type ErrorCode, type GameEvent, type Place, PLACES, type PlayerStatus, type Result, ROUND_LIMITS, type View, type WinReason } from '../shared/protocol.js'
import { botAction } from './bot.js'

export const MAX_PLAYERS = 4
const INITIAL_MATCHES = 30
const MIN_BET = 1
const SIT_OUT_MIN_PLAYERS = 3
const AUCTION_MS = 15_000
const TURN_MS = 20_000
const REBATE_MS = 5_000
const SETTLEMENT_MS = 10_000
const DEAL_MS = 2_000
const MAX_MISSED = 3
const BOT_MS = 1_500
const BOT_REBATE_MS = 3_000 // dentro do REBATE_MS, com folga para uma pessoa pedir antes
const BOT_NAMES = ['Tião', 'Cida', 'Zeca']

/** A mensagem é um código; quem traduz é o cliente. */
export class GameError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code)
  }
}

export interface Player {
  id: string
  token: string // segredo do cliente: nunca sai do servidor
  name: string
  look: Look
  bot: BotLevel | null
  matches: number
  bet: number
  status: PlayerStatus
  hand: Card[]
  acted: boolean
  missed: number
  gone: boolean
}

export interface Game {
  v: number
  code: string
  status: View['status']
  phase: View['phase']
  round: number
  /** Início da partida: marca a hora do dia na cena. */
  startedAt: number | null
  pot: number
  stake: number
  canSitOut: boolean
  untimed: boolean
  place: Place
  maxRounds: number
  dealer: number
  turn: number | null
  step: View['step']
  deadline: number | null
  /** Quando o próximo bot joga; null se não há bot para jogar. */
  botAt: number | null
  holdUntil: number
  drawPile: Card[]
  discardPile: Card[]
  discarder: number | null
  drawn: { card: Card; from: 'pile' | 'discard' } | null
  players: Player[] // a ordem é a dos assentos; +1 = jogador à direita (anti-horário)
  result: Result | null
  event: GameEvent | null
}

export const newGame = (code: string): Game => ({
  v: 0, code, status: 'LOBBY', phase: 'AUCTION', round: 0, startedAt: null, pot: 0, stake: 0, canSitOut: false, untimed: false, place: PLACES[0], maxRounds: 10, dealer: 0, turn: null,
  step: 'DRAW', deadline: null, botAt: null, holdUntil: 0, drawPile: [], discardPile: [], discarder: null, drawn: null,
  players: [], result: null, event: null,
})

function shuffle(cards: Card[]) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[cards[i], cards[j]] = [cards[j], cards[i]]
  }
  return cards
}

const active = (g: Game) => g.players.filter((p) => p.status === 'ACTIVE')
/** Quem manda na mesa: a primeira pessoa sentada. */
const owner = (g: Game) => g.players.find((p) => !p.bot)
const alive = (g: Game) => g.players.filter((p) => p.status !== 'ELIMINATED')
const toCall = (g: Game, p: Player) => Math.min(g.stake - p.bet, p.matches)
/** Teto: o que o jogador ativo mais pobre consegue pagar. */
const maxBet = (g: Game) => Math.min(...active(g).map((p) => p.matches))

function nextSeat(g: Game, from: number, ok: (p: Player) => boolean): number | null {
  for (let i = 1; i <= g.players.length; i++) {
    const seat = (from + i) % g.players.length
    if (ok(g.players[seat])) return seat
  }
  return null
}

function pay(g: Game, p: Player, amount: number) {
  const n = Math.min(amount, p.matches)
  p.matches -= n
  p.bet += n
  g.pot += n
}

function seat(g: Game, token: string, name: string, look: Look, bot: BotLevel | null) {
  g.players.push({
    id: randomBytes(4).toString('hex'), token, name, look, bot, matches: INITIAL_MATCHES, bet: 0, status: 'ACTIVE',
    hand: [], acted: false, missed: 0, gone: false,
  })
}

/** Senta o jogador; quem não couber (ou chegar no meio) assiste. Devolve true se mudou algo. */
export function join(g: Game, token: string, name: string, rawLook?: unknown): boolean {
  const look = cleanLook(rawLook)
  const known = g.players.find((p) => p.token === token)
  if (known) {
    if (g.status === 'IN_PROGRESS') {
      const back = known.gone
      known.gone = false // voltou para assistir: continua na mesa na próxima partida
      return back
    }
    // o visual só muda no lobby; depois disso, entrar de novo é só reconexão
    const restyled = g.status === 'LOBBY' && LOOK_KEYS.some((k) => known.look[k] !== look[k])
    if (!known.gone && !restyled) return false
    known.gone = false
    if (restyled) known.look = look
    return true
  }
  if (g.status !== 'LOBBY' || g.players.length >= MAX_PLAYERS) return false
  seat(g, token, name, look, null)
  return true
}

function startRound(g: Game, now: number) {
  g.round++
  g.phase = 'AUCTION'
  g.stake = 0
  g.result = null
  g.drawn = null
  g.discardPile = []
  g.discarder = null
  g.holdUntil = 0
  g.drawPile = shuffle(Array.from({ length: 104 }, (_, i) => i))
  for (const p of alive(g)) Object.assign(p, { status: 'ACTIVE', bet: 0, acted: false, hand: g.drawPile.splice(-9) })
  g.event = { kind: 'DEAL', playerId: g.players[g.dealer].id }
  g.turn = nextSeat(g, g.dealer, (p) => p.status === 'ACTIVE')
  g.deadline = now + AUCTION_MS + DEAL_MS
}

function settle(g: Game, winner: Player, reason: WinReason, melds: Card[][], now: number) {
  g.result = { winnerId: winner.id, reason, amount: g.pot, melds }
  winner.matches += g.pot
  g.pot = 0
  g.turn = null
  g.drawn = null
  g.holdUntil = 0
  g.phase = 'SETTLEMENT'
  for (const p of g.players) if (p.matches === 0) p.status = 'ELIMINATED'
  g.event = { kind: 'WIN', playerId: winner.id }
  finishOrWait(g, now)
}

function finishOrWait(g: Game, now: number) {
  const left = alive(g)
  const most = Math.max(...left.map((p) => p.matches))
  const tied = left.filter((p) => p.matches === most).length > 1
  const lastRound = g.maxRounds > 0 && g.round >= g.maxRounds
  if (left.length > 1 && (!lastRound || tied)) {
    g.deadline = now + SETTLEMENT_MS
    return
  }
  if (left.length === 1) left[0].matches += g.pot // palitos de quem saiu durante o acerto
  g.pot = 0
  g.status = 'GAME_OVER'
  g.deadline = null
}

function beginTurn(g: Game, seat: number, now: number) {
  g.turn = seat
  g.step = 'DRAW'
  g.drawn = null
  g.deadline = Math.max(now, g.holdUntil) + TURN_MS
}

/** Passa a vez no leilão, ou encerra o leilão. */
function advanceAuction(g: Game, now: number) {
  const next = nextSeat(g, g.turn!, (p) => p.status === 'ACTIVE' && !p.acted)
  if (next === null) {
    // Pife de mão só conta depois das apostas, para haver pote.
    const lucky = nextSeat(g, g.dealer, (p) => p.status === 'ACTIVE' && !!findWin(p.hand))
    if (lucky !== null) return settle(g, g.players[lucky], 'PIFE_DE_MAO', findWin(g.players[lucky].hand)!.melds, now)
    g.phase = 'PLAYER_TURN'
    return beginTurn(g, nextSeat(g, g.dealer, (p) => p.status === 'ACTIVE')!, now)
  }
  g.turn = next
  g.deadline = now + AUCTION_MS
}

/** Tira o jogador da mão. Devolve true se isso encerrou a rodada. */
function dropHand(g: Game, p: Player, now: number): boolean {
  g.drawPile = shuffle([...g.drawPile, ...p.hand])
  p.hand = []
  const left = active(g)
  if (left.length > 1) return false
  settle(g, left[0], 'WO', [], now)
  return true
}

function draw(g: Game, p: Player, from: 'pile' | 'discard', now: number) {
  const card = (from === 'pile' ? g.drawPile : g.discardPile).pop()!
  p.hand.push(card)
  g.drawn = { card, from }
  g.step = 'DISCARD'
  g.deadline = now + TURN_MS
  g.event = { kind: 'DRAW', playerId: p.id, from }
}

function discard(g: Game, p: Player, card: Card, now: number) {
  p.hand = p.hand.filter((c) => c !== card)
  g.discardPile.push(card)
  g.discarder = g.turn
  g.event = { kind: 'DISCARD', playerId: p.id }
  if (g.drawPile.length === 0) g.drawPile = shuffle(g.discardPile.splice(0, g.discardPile.length - 1))
  const next = nextSeat(g, g.turn!, (q) => q.status === 'ACTIVE')!
  // Só trava a compra se alguém fora da vez puder mesmo bater com esta carta.
  const contested = g.players.some((q, seat) => seat !== next && canRebate(g, q))
  g.holdUntil = contested ? now + REBATE_MS : 0
  beginTurn(g, next, now)
}

function canRebate(g: Game, p: Player) {
  const card = g.discardPile.at(-1)
  const seat = g.players.indexOf(p)
  return card !== undefined && p.status === 'ACTIVE' && seat !== g.discarder && !!findWin([...p.hand, card], card)
}

function forfeit(g: Game, p: Player, now: number) {
  const wasActive = p.status === 'ACTIVE'
  const wasTurn = g.turn !== null && g.players[g.turn] === p
  g.pot += p.matches
  Object.assign(p, { matches: 0, status: 'ELIMINATED', gone: true })
  g.event = { kind: 'LEAVE', playerId: p.id }
  if (g.phase === 'SETTLEMENT') {
    if (alive(g).length === 1) finishOrWait(g, now)
    return
  }
  if (!wasActive || dropHand(g, p, now) || !wasTurn) return
  if (g.phase === 'AUCTION') advanceAuction(g, now)
  else beginTurn(g, nextSeat(g, g.turn!, (q) => q.status === 'ACTIVE')!, now)
}

/** O bot que joga agora, se houver: quem pode pedir rebate passa na frente. */
function nextBot(g: Game): Player | undefined {
  if (g.status !== 'IN_PROGRESS' || g.turn === null) return
  const snatcher = g.phase === 'PLAYER_TURN' && g.step === 'DRAW' && g.players.find((p) => p.bot && canRebate(g, p))
  return snatcher || (g.players[g.turn].bot ? g.players[g.turn] : undefined)
}

function botTime(g: Game, now: number): number | null {
  const bot = nextBot(g)
  if (!bot) return null
  if (g.phase === 'PLAYER_TURN' && g.step === 'DRAW' && canRebate(g, bot)) return now + BOT_REBATE_MS
  return Math.max(now, g.holdUntil) + BOT_MS + (g.event?.kind === 'DEAL' ? DEAL_MS : 0)
}

function tick(g: Game, now: number): boolean {
  const bot = nextBot(g)
  if (bot && now >= (g.botAt ?? 0)) return perform(g, bot.token, botAction(bot.bot!, viewFor(g, bot.token, now), g.discardPile), now)
  if (g.status !== 'IN_PROGRESS' || g.deadline === null || now < g.deadline) return false
  if (g.phase === 'SETTLEMENT') {
    g.dealer = nextSeat(g, g.dealer, (p) => p.status !== 'ELIMINATED')!
    startRound(g, now)
    return true
  }
  const p = g.players[g.turn!]
  if (++p.missed >= MAX_MISSED) forfeit(g, p, now)
  else if (g.phase === 'AUCTION') bet(g, p, g.stake ? { type: 'FOLD' } : { type: 'BET', amount: MIN_BET }, now)
  else {
    if (g.step === 'DRAW') draw(g, p, 'pile', now)
    const { card, from } = g.drawn!
    discard(g, p, from === 'pile' ? card : p.hand.find((c) => c !== card)!, now)
  }
  return true
}

/** O primeiro define o valor da rodada; os outros pagam o mesmo ou, se a mesa permitir, ficam de fora. */
function bet(g: Game, p: Player, action: Action, now: number) {
  if (g.stake === 0) {
    if (action.type !== 'BET') throw new GameError('AUCTION_OPEN')
    if (!Number.isInteger(action.amount) || action.amount < MIN_BET || action.amount > maxBet(g)) throw new GameError('BET_LIMIT')
    g.stake = action.amount
    pay(g, p, g.stake)
    if (!g.canSitOut || active(g).length < SIT_OUT_MIN_PLAYERS)
      for (const q of active(g)) {
        pay(g, q, toCall(g, q))
        q.acted = true
      }
  } else if (action.type === 'CALL') pay(g, p, toCall(g, p))
  else if (action.type === 'FOLD') p.status = 'FOLDED'
  else throw new GameError('AUCTION_OPEN')
  p.acted = true
  g.event = { kind: action.type, playerId: p.id, amount: g.stake }
  if (action.type === 'FOLD' && dropHand(g, p, now)) return
  advanceAuction(g, now)
}

/** Aplica uma ação. Muta `g`; devolve false se nada mudou; lança GameError se for ilegal. */
export function apply(g: Game, token: string, action: Action, now: number): boolean {
  const changed = perform(g, token, action, now)
  if (changed) {
    g.botAt = botTime(g, now)
    if (g.untimed && g.turn !== null && !g.players[g.turn].bot) g.deadline = null
  }
  return changed
}

function perform(g: Game, token: string, action: Action, now: number): boolean {
  if (action.type === 'TICK') return tick(g, now)
  const p = g.players.find((q) => q.token === token)
  if (!p) throw new GameError('WATCHING')

  if (action.type === 'LEAVE') {
    if (g.status === 'LOBBY') g.players = g.players.filter((q) => q !== p)
    else if (g.status === 'GAME_OVER') p.gone = true
    else if (p.status === 'ELIMINATED') {
      if (p.gone) return false
      p.gone = true
    }
    else forfeit(g, p, now)
    return true
  }

  if (action.type === 'SIT_OUT' || action.type === 'UNTIMED' || action.type === 'MAX_ROUNDS' || action.type === 'PLACE' || action.type === 'ADD_BOT' || action.type === 'REMOVE_BOT') {
    if (g.status !== 'LOBBY') throw new GameError('ALREADY_STARTED')
    if (owner(g) !== p) throw new GameError('OWNER_ONLY') // quem abriu a mesa; se sair, o seguinte
    if (action.type === 'SIT_OUT') g.canSitOut = action.on === true
    else if (action.type === 'UNTIMED') g.untimed = action.on === true
    else if (action.type === 'PLACE') {
      if (!PLACES.includes(action.place)) return false
      g.place = action.place
    } else if (action.type === 'ADD_BOT') {
      if (!BOT_LEVELS.includes(action.level) || g.players.length >= MAX_PLAYERS) return false
      const name = BOT_NAMES.find((n) => g.players.every((q) => q.name !== n)) ?? 'Bot'
      seat(g, randomBytes(16).toString('hex'), name, { ...randomLook(), body: name === 'Cida' ? 1 : 0 }, action.level)
    } else if (action.type === 'REMOVE_BOT') {
      const kept = g.players.filter((q) => !q.bot || q.id !== action.id)
      if (kept.length === g.players.length) return false
      g.players = kept
    } else if (ROUND_LIMITS.includes(action.rounds)) g.maxRounds = action.rounds
    else return false
    return true
  }

  if (action.type === 'START') {
    if (g.status === 'IN_PROGRESS') throw new GameError('ALREADY_STARTED')
    if (g.status === 'GAME_OVER') {
      const seated = g.players
        .filter((q) => !q.gone)
        .map((q) => ({ ...q, matches: INITIAL_MATCHES, bet: 0, status: 'ACTIVE' as const, hand: [], missed: 0 }))
      Object.assign(g, newGame(g.code), { v: g.v, players: seated, canSitOut: g.canSitOut, untimed: g.untimed, place: g.place, maxRounds: g.maxRounds })
      return true
    }
    if (g.players.length < 2) throw new GameError('NEED_PLAYERS')
    g.status = 'IN_PROGRESS'
    g.startedAt = now
    g.dealer = randomInt(g.players.length)
    startRound(g, now)
    return true
  }

  if (g.status !== 'IN_PROGRESS' || g.phase === 'SETTLEMENT') throw new GameError('WAIT_ROUND')

  if (action.type === 'REBATE') {
    if (g.phase !== 'PLAYER_TURN' || g.step !== 'DRAW' || !canRebate(g, p)) throw new GameError('NO_REBATE')
    p.missed = 0
    p.hand.push(g.discardPile.pop()!)
    const win = findWin(p.hand, p.hand.at(-1))!
    settle(g, p, 'REBATE', win.melds, now)
    return true
  }

  if (g.turn === null || g.players[g.turn] !== p) throw new GameError('NOT_YOUR_TURN')

  if (g.phase === 'AUCTION') {
    bet(g, p, action, now)
    p.missed = 0
    return true
  }

  switch (action.type) {
    case 'DRAW': {
      if (g.step !== 'DRAW') throw new GameError('ALREADY_DREW')
      if (now < g.holdUntil) throw new GameError('HOLD')
      if (action.from !== 'pile' && action.from !== 'discard') throw new GameError('INVALID_DRAW')
      if (action.from === 'discard' && g.discardPile.length === 0) throw new GameError('INVALID_DRAW')
      draw(g, p, action.from, now)
      break
    }
    case 'DISCARD':
      if (g.step !== 'DISCARD') throw new GameError('DRAW_FIRST')
      if (!p.hand.includes(action.card)) throw new GameError('NOT_IN_HAND')
      if (g.drawn!.from === 'discard' && g.drawn!.card === action.card)
        throw new GameError('KEEP_DRAWN')
      discard(g, p, action.card, now)
      break
    case 'WIN': {
      const win = g.step === 'DISCARD' && findWin(p.hand)
      if (!win) throw new GameError('NOT_WINNING')
      if (win.rest !== null) {
        p.hand = p.hand.filter((c) => c !== win.rest)
        g.discardPile.push(win.rest)
      }
      settle(g, p, 'BATIDA', win.melds, now)
      break
    }
    default:
      throw new GameError('AUCTION_OVER')
  }
  p.missed = 0
  return true
}

const MINUTE = 60
/** Segundos que a mesa ainda fica guardada sem nenhuma jogada; 0 = todas as pessoas saíram, apagar já. */
export function keepFor(g: Game): number {
  if (g.players.every((p) => p.gone || p.bot)) return 0
  if (g.status === 'GAME_OVER') return 5 * MINUTE // tempo de ver o placar e pedir nova partida
  // Com alguém conectado, os prazos geram gravação a cada poucos segundos: 10 min parada é mesa abandonada.
  // Sem prazo não há essas gravações: a pessoa pode só estar pensando.
  if (g.status === 'IN_PROGRESS') return (g.untimed ? 60 : 10) * MINUTE
  return 60 * MINUTE // lobby esperando amigos
}

export function viewFor(g: Game, token: string, now: number): View {
  const me = g.players.find((p) => p.token === token)
  const myTurn = !!me && g.turn !== null && g.players[g.turn] === me
  const playing = g.status === 'IN_PROGRESS'
  const drawing = playing && g.phase === 'PLAYER_TURN' && g.step === 'DRAW'
  const top = g.discardPile.at(-1) ?? null
  const wake = Math.min(g.deadline ?? Infinity, g.botAt ?? Infinity)
  const cap = active(g).length ? maxBet(g) : 0
  return {
    v: g.v, code: g.code, you: me?.id ?? null, status: g.status, phase: g.phase, round: g.round, pot: g.pot,
    elapsedMs: g.startedAt ? now - g.startedAt : null,
    stake: g.stake, canSitOut: g.canSitOut, untimed: !!g.untimed, place: g.place ?? PLACES[0], maxRounds: g.maxRounds, step: g.step,
    dealerId: g.status === 'LOBBY' ? null : (g.players[g.dealer]?.id ?? null),
    turnId: g.turn === null ? null : g.players[g.turn].id,
    remainingMs: g.deadline === null ? null : Math.max(0, g.deadline - now),
    wakeMs: wake === Infinity ? null : Math.max(0, wake - now),
    holdMs: Math.max(0, g.holdUntil - now),
    drawCount: g.drawPile.length, discardTop: top, discardCount: g.discardPile.length,
    players: g.players.map(({ id, name, look, bot, matches, bet, status, hand }) => ({
      id, name, look, bot, matches, bet, status, handCount: hand.length,
    })),
    hand: me?.hand ?? [],
    drawn: myTurn && g.drawn ? g.drawn.card : null,
    can: {
      toCall: me ? Math.max(0, toCall(g, me)) : 0,
      maxBet: cap,
      openBet: playing && g.phase === 'AUCTION' && myTurn && g.stake === 0,
      takeDiscard: drawing && myTurn && top !== null,
      win: playing && g.phase === 'PLAYER_TURN' && g.step === 'DISCARD' && myTurn && !!findWin(me!.hand),
      rebate: drawing && !!me && canRebate(g, me),
    },
    result: g.result, event: g.event,
  }
}
