import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apply, type Game, join, keepFor, newGame, viewFor } from '../server/engine.js'
import { memoryStore } from '../server/store.js'
import { cleanLook } from '../shared/look.js'
import { arrange, findWin, isMeld, RANKS } from '../shared/cards.js'

const c = (s: string, copy = 0) => {
  const suit = 'HDCS'.indexOf(s.at(-1)!)
  return copy * 52 + suit * 13 + RANKS.indexOf(s.slice(0, -1))
}
const cs = (s: string) => s.split(' ').map((x) => c(x))
const T = ['a', 'b', 'c', 'd']

function table(n: number): Game {
  const g = newGame('ABCDE')
  for (let i = 0; i < n; i++) join(g, T[i], `J${i}`)
  // Um pife de mão no sorteio (raro) pularia o leilão: sorteia de novo.
  do {
    Object.assign(g, { status: 'LOBBY', round: 0, pot: 0 })
    for (const p of g.players) Object.assign(p, { matches: 30, status: 'ACTIVE' })
    apply(g, 'a', { type: 'START' }, 0)
  } while (g.phase !== 'AUCTION')
  return g
}
const turnToken = (g: Game) => g.players[g.turn!].token
const total = (g: Game) => g.pot + g.players.reduce((s, p) => s + p.matches, 0)
const cards = (g: Game) => [...g.drawPile, ...g.discardPile, ...g.players.flatMap((p) => p.hand)]
function toPlay(n: number) {
  const g = table(n)
  while (g.phase === 'AUCTION') apply(g, turnToken(g), { type: 'CHECK' }, 0)
  return g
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

test('distribuição, ante e visão sem vazamento', () => {
  const g = table(4)
  assert.equal(g.drawPile.length, 68)
  assert.equal(g.pot, 8)
  const view = JSON.stringify(viewFor(g, 'a', 0))
  assert.ok(!view.includes('token') && !view.includes('drawPile'))
  assert.deepEqual(viewFor(g, 'a', 0).hand, g.players[0].hand)
  assert.deepEqual(viewFor(g, 'intruso', 0).hand, [])
})

test('leilão: aumento reabre, um por jogador, teto e W.O.', () => {
  const g = table(3)
  g.players[g.dealer].matches = 8 // teto = 8 + 2 de ante
  const first = turnToken(g)
  assert.throws(() => apply(g, first, { type: 'RAISE', to: 11 }, 0))
  assert.throws(() => apply(g, first, { type: 'RAISE', to: 3.5 }, 0))
  apply(g, first, { type: 'RAISE', to: 5 }, 0)
  assert.throws(() => apply(g, turnToken(g), { type: 'CHECK' }, 0))
  apply(g, turnToken(g), { type: 'RAISE', to: 10 }, 0)
  apply(g, turnToken(g), { type: 'CALL' }, 0)
  assert.equal(turnToken(g), first)
  assert.throws(() => apply(g, first, { type: 'RAISE', to: 10 }, 0))
  apply(g, first, { type: 'CALL' }, 0)
  assert.equal(g.phase, 'PLAYER_TURN')
  assert.equal(g.pot, 30)

  const w = table(2)
  const folder = turnToken(w)
  apply(w, folder, { type: 'FOLD' }, 0)
  assert.equal(w.result!.reason, 'WO')
  assert.equal(w.players.find((p) => p.token !== folder)!.matches, 32)
})

test('saldo de 1 palito entra all-in e ninguém aumenta', () => {
  const g = table(2)
  g.players[0].matches = 1
  g.players[1].matches = 59
  g.pot = 0
  g.phase = 'SETTLEMENT'
  g.deadline = 5
  apply(g, '', { type: 'TICK' }, 5)
  if (g.result) return // pife de mão
  assert.equal(g.pot, 3)
  assert.equal(viewFor(g, turnToken(g), 5).can.raise, false)
  assert.equal(viewFor(g, 'a', 5).can.toCall, 0)
})

test('lixo: só se fechar jogo, e a carta não volta', () => {
  const g = toPlay(2)
  const p = g.players[g.turn!]
  p.hand = cs(JUNK)
  g.discardPile = [c('10D')]
  assert.throws(() => apply(g, p.token, { type: 'DRAW', from: 'discard' }, 0))
  p.hand[0] = c('QD')
  apply(g, p.token, { type: 'DRAW', from: 'discard' }, 0)
  assert.throws(() => apply(g, p.token, { type: 'DISCARD', card: c('10D') }, 0))
  assert.throws(() => apply(g, p.token, { type: 'WIN' }, 0))
  apply(g, p.token, { type: 'DISCARD', card: c('QD') }, 0)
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
  assert.equal(third.matches, 34)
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
    const g = table(n)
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
        apply(g, token, can.raise && i % 3 === 0 ? { type: 'RAISE', to: can.maxBet } : { type: can.toCall ? (i % 4 ? 'CALL' : 'FOLD') : 'CHECK' }, now)
      else if (rebater) apply(g, rebater, { type: 'REBATE' }, now)
      else if (g.step === 'DRAW') apply(g, token, { type: 'DRAW', from: can.takeDiscard ? 'discard' : 'pile' }, now)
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
