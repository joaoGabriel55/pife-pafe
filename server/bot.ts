import { type Card, arrange, isMeld } from '../shared/cards.js'
import type { Action, BotLevel, View } from '../shared/protocol.js'

const KINDS = Array.from({ length: 52 }, (_, i) => i)
// Tabelas prontas: a avaliação da mão testa milhares de combinações por jogada.
const MELD = KINDS.map((a) => KINDS.map((b) => KINDS.map((c) => isMeld(a, b, c))))
const PAIR = MELD.map((row) => row.map((third) => third.includes(true)))

/** Quanto a mão andou, de 0 a 6: cada jogo pronto vale 2, cada par que falta uma carta vale 1. 5 = pifado, 6 = batida. */
export function progress(cards: Card[], groups = 3): number {
  if (groups === 0 || cards.length < 2) return 0
  const [first, ...rest] = cards
  let best = progress(rest, groups)
  for (let i = 0; i < rest.length && best < groups * 2; i++) {
    if (!PAIR[first % 52][rest[i] % 52]) continue
    const others = rest.filter((_, k) => k !== i)
    best = Math.max(best, 1 + progress(others, groups - 1))
    for (let j = i; j < others.length; j++)
      if (MELD[first % 52][rest[i] % 52][others[j] % 52])
        best = Math.max(best, 2 + progress(others.filter((_, k) => k !== j), groups - 1))
  }
  return best
}

const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)]

/** Os itens com a maior nota. */
function top<T>(list: T[], score: (x: T) => number): T[] {
  const scores = list.map(score)
  const best = Math.max(...scores)
  return list.filter((_, i) => scores[i] === best)
}

const without = (hand: Card[], card: Card) => hand.filter((c) => c !== card)

/** Quantas cartas ainda não vistas melhoram a mão. */
function outs(hand: Card[], seen: Card[]) {
  const now = progress(hand)
  return KINDS.reduce((n, kind) => {
    const left = 2 - seen.filter((c) => c % 52 === kind).length
    return left > 0 && progress([...hand, kind]) > now ? n + left : n
  }, 0)
}

function chooseDiscard(level: BotLevel, hand: Card[], discards: Card[]): Card {
  if (level === 'easy') {
    // só enxerga jogos prontos, que `arrange` põe na frente: do resto, larga qualquer uma
    const sorted = arrange(hand)
    let ready = 0
    while (ready + 3 < sorted.length && isMeld(sorted[ready], sorted[ready + 1], sorted[ready + 2])) ready += 3
    return pick(sorted.slice(ready))
  }
  const good = top(hand, (c) => progress(without(hand, c)))
  return pick(level === 'medium' ? good : top(good, (c) => outs(without(hand, c), [...hand, ...discards])))
}

/** Decide só com a visão do próprio jogador e os descartes, que todos viram passar: o bot não espia. */
export function botAction(level: BotLevel, view: View, discards: Card[]): Action {
  const { can, hand } = view
  if (can.rebate) return { type: 'REBATE' }
  if (view.phase === 'AUCTION') {
    const strong = progress(hand) >= 4
    if (!can.openBet) return { type: level === 'hard' && progress(hand) < 3 ? 'FOLD' : 'CALL' }
    const wanted = level === 'easy' ? 1 : level === 'medium' ? pick([1, 2, 3]) : strong ? 5 : 1
    return { type: 'BET', amount: Math.min(wanted, can.maxBet) }
  }
  if (view.step === 'DISCARD') return can.win ? { type: 'WIN' } : { type: 'DISCARD', card: chooseDiscard(level, hand, discards) }
  // Do lixo só se a mão melhorar: assim a carta comprada nunca é a melhor para descartar, o que a regra proíbe.
  const useful = level !== 'easy' && can.takeDiscard && progress([...hand, view.discardTop!]) > progress(hand)
  return { type: 'DRAW', from: useful ? 'discard' : 'pile' }
}
