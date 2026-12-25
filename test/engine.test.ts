import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apply, type Game, join, keepFor, newGame, viewFor } from '../server/engine.js'
import { progress } from '../server/bot.js'
import { memoryStore } from '../server/store.js'
import { cleanLook } from '../shared/look.js'
import type { BotLevel } from '../shared/protocol.js'
import { arrange, findWin, isMeld, RANKS } from '../shared/cards.js'

const c = (s: string, copy = 0) => {
  const suit = 'HDCS'.indexOf(s.at(-1)!)
  return copy * 52 + suit * 13 + RANKS.indexOf(s.slice(0, -1))
}
const cs = (s: string) => s.split(' ').map((x) => c(x))
const T = ['a', 'b', 'c', 'd']

function table(n: number, canSitOut = false): Game {
  const g = newGame('ABCDE')
  for (let i = 0; i < n; i++) join(g, T[i], `J${i}`)
  apply(g, 'a', { type: 'SIT_OUT', on: canSitOut }, 0)
  apply(g, 'a', { type: 'START' }, 0)
  return g
}
const turnToken = (g: Game) => g.players[g.turn!].token
const total = (g: Game) => g.pot + g.players.reduce((s, p) => s + p.matches, 0)
const cards = (g: Game) => [...g.drawPile, ...g.discardPile, ...g.players.flatMap((p) => p.hand)]
function toPlay(n: number): Game {
  const g = table(n)
  apply(g, turnToken(g), { type: 'BET', amount: 1 }, 0)
  return g.phase === 'PLAYER_TURN' ? g : toPlay(n) // pife de mão no sorteio (raro): sorteia de novo
}
const JUNK = 'AH 3D 5C 7S 9H JD KC 2S 6H'
const READY = '8H 8C 8S AS 2S 3S QD KD' // fecha com AD (ou JD)

test('jogos: trinca, sequência e ás', () => {
  assert.ok(isMeld(c('8H'), c('8C'), c('8S')))
  assert.ok(!isMeld(c('8H'), c('8H', 1), c('8S')))
  assert.ok(isMeld(c('3H'), c('AH'), c('2H', 1)))
  assert.ok(isMeld(c('AH'), c('QH'), c('KH')))
  assert.ok(!isMeld(c('KH'), c('AH'), c('2H')))
  assert.ok(!isMeld(c('4H'), c('5H'), c('6D')))
})

test('batida: 9 cartas, 10 com sobra e escolha que exige backtracking', () => {
  assert.ok(findWin(cs(`${READY} AD`)))
  assert.equal(findWin(cs(`${READY} AD 5H`))!.rest, c('5H'))
  assert.equal(findWin(cs(`${READY} AD 5H`), c('5H')), null)
  assert.equal(findWin(cs(JUNK)), null)
  assert.ok(findWin(cs('5H 5C 5S 5D 6D 7D 8D 9D 10D')))
  assert.deepEqual(arrange(cs(`5H ${READY} AD`)).at(-1), c('5H'))
})

test('distribuição e visão sem vazamento', () => {
  const g = table(4)
  assert.equal(g.drawPile.length, 68)
  assert.equal(g.pot, 0)
  const view = JSON.stringify(viewFor(g, 'a', 0))
  assert.ok(!view.includes('token') && !view.includes('drawPile'))
  assert.deepEqual(viewFor(g, 'a', 0).hand, g.players[0].hand)
  assert.deepEqual(viewFor(g, 'intruso', 0).hand, [])
})

test('aposta: o primeiro define, todos pagam igual e o teto é o mais pobre', () => {
  const g = table(3)
  g.players[g.dealer].matches = 8
  for (const p of g.players) p.hand = cs(JUNK)
  const first = turnToken(g)
  for (const amount of [0, -1, 9, 3.5]) assert.throws(() => apply(g, first, { type: 'BET', amount }, 0), /BET_LIMIT/)
  assert.throws(() => apply(g, first, { type: 'FOLD' }, 0), /AUCTION_OPEN/)
  apply(g, first, { type: 'BET', amount: 4 }, 0)
  assert.equal(g.phase, 'PLAYER_TURN')
  assert.equal(g.pot, 12)
  assert.ok(g.players.every((p) => p.bet === 4))
})

test('ficar de fora: só com a regra ligada e 3 ou mais; se todos ficam, o valor volta', () => {
  const g = table(3, true)
  const first = turnToken(g)
  apply(g, first, { type: 'BET', amount: 4 }, 0)
  assert.equal(g.phase, 'AUCTION')
  assert.throws(() => apply(g, turnToken(g), { type: 'BET', amount: 5 }, 0), /AUCTION_OPEN/)
  apply(g, turnToken(g), { type: 'FOLD' }, 0)
  apply(g, '', { type: 'TICK' }, g.deadline!) // tempo esgotado também fica de fora
  assert.equal(g.result!.reason, 'WO')
  assert.ok(g.players.every((p) => p.matches === 30))

  const two = table(2, true)
  for (const p of two.players) p.hand = cs(JUNK)
  apply(two, '', { type: 'TICK' }, two.deadline!) // tempo esgotado aposta 1
  assert.equal(two.phase, 'PLAYER_TURN')
  assert.equal(two.pot, 2)
})

test('regra de ficar de fora: só quem abriu a mesa, só no lobby', () => {
  const g = newGame('ABCDE')
  join(g, 'a', 'A')
  join(g, 'b', 'B')
  assert.throws(() => apply(g, 'b', { type: 'SIT_OUT', on: true }, 0), /OWNER_ONLY/)
  apply(g, 'a', { type: 'SIT_OUT', on: true }, 0)
  assert.ok(viewFor(g, 'b', 0).canSitOut)
  apply(g, 'a', { type: 'START' }, 0)
  assert.throws(() => apply(g, 'a', { type: 'SIT_OUT', on: false }, 0), /ALREADY_STARTED/)
  apply(g, 'a', { type: 'LEAVE' }, 0)
  apply(g, 'b', { type: 'START' }, 0)
  assert.ok(g.status === 'LOBBY' && g.canSitOut)
})

test('limite de rodadas: vence quem tem mais palitos, e empate pede rodada extra', () => {
  const g = newGame('ABCDE')
  for (const t of ['a', 'b', 'c']) join(g, t, t)
  assert.equal(viewFor(g, 'a', 0).maxRounds, 10)
  assert.throws(() => apply(g, 'b', { type: 'MAX_ROUNDS', rounds: 5 }, 0), /OWNER_ONLY/)
  assert.ok(!apply(g, 'a', { type: 'MAX_ROUNDS', rounds: 7 }, 0))
  apply(g, 'a', { type: 'MAX_ROUNDS', rounds: 5 }, 0)
  apply(g, 'a', { type: 'START' }, 0)

  /** O jogador do assento `seat` vence a rodada com pife de mão, valendo 4. */
  const win = (seat: number) => {
    g.players.forEach((p, i) => (p.hand = cs(i === seat ? `${READY} AD` : JUNK)))
    apply(g, turnToken(g), { type: 'BET', amount: 4 }, 0)
  }
  g.round = 4
  win(0)
  assert.equal(g.status, 'IN_PROGRESS')
  apply(g, '', { type: 'TICK' }, g.deadline!)
  win(1) // quinta rodada: 34, 34 e 22
  assert.deepEqual(g.players.map((p) => p.matches), [34, 34, 22])
  assert.equal(g.status, 'IN_PROGRESS')
  apply(g, '', { type: 'TICK' }, g.deadline!)
  win(1)
  assert.equal(g.status, 'GAME_OVER')
  assert.deepEqual(g.players.map((p) => p.matches), [30, 42, 18])
  apply(g, 'a', { type: 'START' }, 0)
  assert.equal(g.maxRounds, 5) // a escolha vale para a próxima partida
})

test('pife de mão: leva o pote depois das apostas', () => {
  const g = table(2)
  g.players[0].hand = cs(JUNK)
  g.players[1].hand = cs(`${READY} AD`)
  assert.equal(g.phase, 'AUCTION')
  apply(g, turnToken(g), { type: 'BET', amount: 4 }, 0)
  assert.equal(g.result!.reason, 'PIFE_DE_MAO')
  assert.equal(g.players[1].matches, 34)
})

test('lixo: qualquer carta serve, mas ela não volta na mesma vez', () => {
  const g = toPlay(2)
  const p = g.players[g.turn!]
  p.hand = cs(JUNK)
  g.discardPile = []
  assert.throws(() => apply(g, p.token, { type: 'DRAW', from: 'discard' }, 0), /INVALID_DRAW/)
  g.discardPile = [c('10D')] // não fecha jogo com nada da mão
  apply(g, p.token, { type: 'DRAW', from: 'discard' }, 0)
  assert.throws(() => apply(g, p.token, { type: 'DISCARD', card: c('10D') }, 0))
  assert.throws(() => apply(g, p.token, { type: 'WIN' }, 0))
  apply(g, p.token, { type: 'DISCARD', card: c('AH') }, 0)
  assert.equal(p.hand.length, 9)
})

test('rebate: trava a compra, bate fora da vez', () => {
  const g = toPlay(3)
  const seat = g.turn!
  const [p, next, third] = [0, 1, 2].map((i) => g.players[(seat + i) % 3])
  p.hand = [...cs(JUNK), c('AD')]
  next.hand = cs(JUNK)
  third.hand = [...cs(READY), c('5H')]
  Object.assign(g, { step: 'DISCARD', drawn: { card: c('AD'), from: 'pile' } })
  apply(g, p.token, { type: 'DISCARD', card: c('AD') }, 1000)
  assert.throws(() => apply(g, next.token, { type: 'DRAW', from: 'pile' }, 1500), /HOLD/)
  assert.throws(() => apply(g, next.token, { type: 'REBATE' }, 1500))
  assert.ok(viewFor(g, third.token, 1500).can.rebate)
  apply(g, third.token, { type: 'REBATE' }, 1500)
  assert.equal(g.result!.winnerId, third.id)
  assert.equal(third.matches, 32)
})

test('monte vazio recicla o lixo', () => {
  const g = toPlay(2)
  g.discardPile = g.drawPile.splice(0, g.drawPile.length - 1)
  const p = g.players[g.turn!]
  apply(g, p.token, { type: 'DRAW', from: 'pile' }, 0)
  assert.equal(g.drawPile.length, 0)
  apply(g, p.token, { type: 'DISCARD', card: p.hand[0] }, 0)
  assert.equal(g.discardPile.length, 1)
  assert.equal(new Set(cards(g)).size, 104)
})

test('sair e ausência: palitos vão para o pote e a partida termina', () => {
  const g = toPlay(3)
  apply(g, turnToken(g), { type: 'LEAVE' }, 0)
  assert.equal(total(g), 90)
  assert.equal(cards(g).length, 104)
  apply(g, turnToken(g), { type: 'LEAVE' }, 0)
  assert.equal(g.status, 'GAME_OVER')
  assert.equal(Math.max(...g.players.map((p) => p.matches)), 90)
})

test('simulação: partidas inteiras conservam cartas e palitos', () => {
  for (let game = 0; game < 40; game++) {
    const n = 2 + (game % 3)
    const g = table(n, game % 2 === 0)
    g.maxRounds = game % 4 < 2 ? 10 : 0
    let now = 0
    for (let i = 0; g.status !== 'GAME_OVER'; i++) {
      assert.ok(i < 100_000, 'partida travou')
      now += 6000
      if (g.phase === 'SETTLEMENT') now = g.deadline!
      const token = g.turn === null ? '' : turnToken(g)
      const { can } = viewFor(g, token, now)
      const rebater = T.slice(0, n).find((t) => viewFor(g, t, now).can.rebate)
      const hand = arrange(g.players.find((p) => p.token === token)?.hand ?? [])
      if (g.phase === 'SETTLEMENT' || i % 17 === 0) apply(g, '', { type: 'TICK' }, (now = g.deadline!))
      else if (g.phase === 'AUCTION')
        apply(g, token, can.openBet ? { type: 'BET', amount: i % 3 ? 1 : can.maxBet } : { type: i % 4 ? 'CALL' : 'FOLD' }, now)
      else if (rebater) apply(g, rebater, { type: 'REBATE' }, now)
      else if (g.step === 'DRAW') apply(g, token, { type: 'DRAW', from: can.takeDiscard && i % 3 === 0 ? 'discard' : 'pile' }, now)
      else if (can.win) apply(g, token, { type: 'WIN' }, now)
      else apply(g, token, { type: 'DISCARD', card: hand.findLast((x) => x !== g.drawn!.card)! }, now)
      assert.equal(total(g), n * 30)
      if (g.phase !== 'SETTLEMENT') assert.equal(new Set(cards(g)).size, 104)
    }
  }
})

test('visual: só índices válidos, e só muda antes de começar', () => {
  assert.deepEqual(cleanLook({ hair: 2, hat: 99, skin: -1, shirt: '1', face: 1.5, __proto__: { glasses: 9 } }), { ...cleanLook(null), hair: 2 })
  const g = newGame('ABCDE')
  join(g, 'a', 'A', { hair: 1 })
  join(g, 'b', 'B')
  assert.ok(join(g, 'a', 'A', { hair: 3 }))
  assert.ok(!join(g, 'a', 'A', { hair: 3 }))
  apply(g, 'a', { type: 'START' }, 0)
  assert.ok(!join(g, 'a', 'A', { hair: 4 }))
  assert.equal(viewFor(g, 'b', 0).players[0].look.hair, 3)
})

test('hora do dia: conta desde o início da partida e zera no lobby', () => {
  const g = newGame('ABCDE')
  join(g, 'a', 'A')
  join(g, 'b', 'B')
  assert.equal(viewFor(g, 'a', 5000).elapsedMs, null)
  apply(g, 'a', { type: 'START' }, 1000)
  assert.equal(viewFor(g, 'a', 61_000).elapsedMs, 60_000)
  apply(g, 'a', { type: 'LEAVE' }, 62_000)
  apply(g, 'b', { type: 'START' }, 63_000)
  assert.equal(viewFor(g, 'b', 64_000).elapsedMs, null)
})

test('mesa encerrada: some do banco quando todos saem, inclusive quem foi eliminado antes', async () => {
  const store = memoryStore()
  const g = newGame('ABCDE')
  const act = async (change: () => unknown) => {
    change()
    g.v++
    assert.ok(await store.save(g))
  }
  for (const t of ['a', 'b', 'c']) await act(() => join(g, t, t))
  assert.equal(keepFor(g), 3600)
  await act(() => apply(g, 'a', { type: 'START' }, 0))
  assert.equal(keepFor(g), 600)
  g.players[2].status = 'ELIMINATED'
  await act(() => apply(g, 'c', { type: 'LEAVE' }, 0))
  assert.ok(!apply(g, 'c', { type: 'LEAVE' }, 0))
  await act(() => apply(g, 'b', { type: 'LEAVE' }, 0))
  assert.equal(g.status, 'GAME_OVER')
  assert.equal(keepFor(g), 300)
  assert.ok(await store.get('ABCDE'))
  await act(() => apply(g, 'a', { type: 'LEAVE' }, 0))
  assert.equal(await store.get('ABCDE'), null)
})

/** Só bots jogando, movidos por TICK; o humano `a` abre a mesa e sai do sorteio como eliminado. */
function botMatch(levels: BotLevel[]) {
  const g = newGame('ABCDE')
  join(g, 'a', 'A')
  for (const level of levels) apply(g, 'a', { type: 'ADD_BOT', level }, 0)
  apply(g, 'a', { type: 'SIT_OUT', on: true }, 0)
  apply(g, 'a', { type: 'START' }, 0)
  let now = 0
  apply(g, 'a', { type: 'LEAVE' }, now)
  for (let i = 0; g.status === 'IN_PROGRESS'; i++) {
    assert.ok(i < 20_000, 'partida não termina')
    assert.ok(g.phase === 'SETTLEMENT' || g.botAt !== null, 'bot parado')
    now += viewFor(g, 'a', now).wakeMs!
    assert.ok(apply(g, '', { type: 'TICK' }, now))
    assert.equal(new Set(cards(g)).size, cards(g).length)
    assert.ok(g.players.every((p) => !p.bot || p.missed === 0))
  }
  assert.equal(total(g), 30 * (levels.length + 1))
  return g
}

test('bots: só quem abriu a mesa põe e tira, e a mesa some quando as pessoas saem', () => {
  const g = newGame('ABCDE')
  join(g, 'a', 'A')
  assert.equal(apply(g, 'a', { type: 'ADD_BOT', level: 'x' as BotLevel }, 0), false)
  apply(g, 'a', { type: 'ADD_BOT', level: 'hard' }, 0)
  join(g, 'b', 'B')
  assert.throws(() => apply(g, 'b', { type: 'ADD_BOT', level: 'easy' }, 0), /OWNER_ONLY/)
  assert.equal(apply(g, 'a', { type: 'REMOVE_BOT', id: g.players[2].id }, 0), false) // gente não se tira
  apply(g, 'a', { type: 'LEAVE' }, 0)
  apply(g, 'b', { type: 'ADD_BOT', level: 'easy' }, 0) // o bot na primeira cadeira não vira dono
  apply(g, 'b', { type: 'REMOVE_BOT', id: g.players[0].id }, 0)
  assert.deepEqual(g.players.map((p) => p.bot), [null, 'easy'])
  assert.ok(keepFor(g) > 0)
  apply(g, 'b', { type: 'LEAVE' }, 0)
  assert.equal(keepFor(g), 0)
})

test('bots: o personagem combina com o nome', () => {
  const g = newGame('ABCDE')
  join(g, 'a', 'A')
  for (let i = 0; i < 3; i++) apply(g, 'a', { type: 'ADD_BOT', level: 'easy' }, 0)
  assert.deepEqual(g.players.slice(1).map((p) => [p.name, p.look.body]), [['Tião', 0], ['Cida', 1], ['Zeca', 0]])
})

test('bots: rebate dá tempo para uma pessoa pedir antes', () => {
  const g = newGame('ABCDE')
  join(g, 'a', 'A')
  join(g, 'b', 'B')
  apply(g, 'a', { type: 'ADD_BOT', level: 'medium' }, 0)
  apply(g, 'a', { type: 'START' }, 0)
  Object.assign(g, { phase: 'PLAYER_TURN', step: 'DISCARD', turn: 0, stake: 1, pot: 3, drawn: { card: c('5H'), from: 'pile' } })
  g.players[0].hand = [...cs(JUNK).slice(0, 8), c('5H'), c('AD')]
  g.players[1].hand = cs(JUNK)
  g.players[2].hand = cs(`${READY} 4C`)
  apply(g, 'a', { type: 'DISCARD', card: c('AD') }, 1000)
  assert.equal(apply(g, '', { type: 'TICK' }, 3999), false)
  assert.ok(apply(g, '', { type: 'TICK' }, 4000))
  assert.equal(g.result!.reason, 'REBATE')
  assert.equal(g.result!.winnerId, g.players[2].id)
})

test('bots: partidas inteiras sem jogada ilegal, e a dificuldade maior ganha mais', () => {
  assert.equal(progress(cs(`${READY} AD`)), 6)
  assert.equal(progress(cs(`${READY} 5H`)), 5)
  botMatch(['easy', 'medium', 'hard'])
  const wins = (strong: BotLevel, weak: BotLevel) =>
    Array.from({ length: 20 }, () => botMatch([strong, weak])).filter((g) => g.players[1].matches > g.players[2].matches).length
  assert.ok(wins('medium', 'easy') > 10)
})

test('sem prazo: a pessoa joga quando quiser, mas bots e acerto seguem andando', () => {
  const g = newGame('ABCDE')
  join(g, 'a', 'A')
  join(g, 'b', 'B')
  assert.throws(() => apply(g, 'b', { type: 'UNTIMED', on: true }, 0), /OWNER_ONLY/)
  apply(g, 'b', { type: 'LEAVE' }, 0)
  apply(g, 'a', { type: 'ADD_BOT', level: 'medium' }, 0)
  apply(g, 'a', { type: 'UNTIMED', on: true }, 0)
  apply(g, 'a', { type: 'START' }, 0)
  assert.equal(keepFor(g), 3600)
  let now = 0
  if (g.players[g.turn!].bot) apply(g, '', { type: 'TICK' }, (now = g.botAt!))
  else {
    assert.equal(viewFor(g, 'a', 0).remainingMs, null)
    assert.equal(apply(g, '', { type: 'TICK' }, 1e9), false)
    apply(g, 'a', { type: 'BET', amount: 1 }, 0)
  }
  // o bot descarta e a vez passa para a pessoa
  const bot = g.players.findIndex((p) => p.bot)
  Object.assign(g, { phase: 'PLAYER_TURN', step: 'DISCARD', turn: bot, stake: 1, pot: 2, result: null, holdUntil: 0, discardPile: [], drawn: { card: c('5H'), from: 'pile' } })
  g.players[1 - bot].hand = cs(JUNK)
  g.players[bot].hand = [...cs(JUNK).slice(0, 9), c('5H')]
  g.botAt = now
  assert.ok(apply(g, '', { type: 'TICK' }, now))
  assert.equal(viewFor(g, 'a', now).wakeMs, null)
  assert.equal(apply(g, '', { type: 'TICK' }, now + 1e9), false)
  assert.equal(g.players[1 - bot].missed, 0)
  // a pessoa joga e o bot continua sozinho
  apply(g, 'a', { type: 'DRAW', from: 'pile' }, now)
  assert.equal(g.deadline, null)
  g.players[1 - bot].hand = [...cs(`${READY} AD`), c('5H', 1)]
  apply(g, 'a', { type: 'WIN' }, now)
  assert.equal(g.phase, 'SETTLEMENT')
  assert.ok(apply(g, '', { type: 'TICK' }, g.deadline!))
  assert.equal(g.round, 2)
})

test('cenário: só quem abriu a mesa escolhe, no lobby, e a escolha vale na revanche', () => {
  const g = newGame('ABCDE')
  join(g, 'a', 'A')
  join(g, 'b', 'B')
  assert.equal(viewFor(g, 'b', 0).place, 'hillside')
  assert.throws(() => apply(g, 'b', { type: 'PLACE', place: 'beachfront' }, 0), /OWNER_ONLY/)
  assert.equal(apply(g, 'a', { type: 'PLACE', place: 'lua' as never }, 0), false)
  apply(g, 'a', { type: 'PLACE', place: 'beachfront' }, 0)
  assert.equal(viewFor(g, 'b', 0).place, 'beachfront')
  apply(g, 'a', { type: 'START' }, 0)
  assert.throws(() => apply(g, 'a', { type: 'PLACE', place: 'hillside' }, 0), /ALREADY_STARTED/)
  g.status = 'GAME_OVER'
  apply(g, 'a', { type: 'START' }, 0)
  assert.equal(viewFor(g, 'b', 0).place, 'beachfront')
})
