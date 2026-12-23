// Carta = inteiro 0..103 (dois baralhos). Naipe e valor saem por aritmética.
export type Card = number

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
export const SUITS = ['♥', '♦', '♣', '♠']
const SUIT_NAMES = ['copas', 'ouros', 'paus', 'espadas']

export const rankOf = (c: Card) => c % 13
export const suitOf = (c: Card) => Math.floor((c % 52) / 13)
export const isRed = (c: Card) => suitOf(c) < 2
export const cardLabel = (c: Card) => `${RANKS[rankOf(c)]}${SUITS[suitOf(c)]}\uFE0E`
export const cardName = (c: Card) => `${RANKS[rankOf(c)]} de ${SUIT_NAMES[suitOf(c)]}`

export function isMeld(a: Card, b: Card, c: Card) {
  const ranks = [rankOf(a), rankOf(b), rankOf(c)].sort((x, y) => x - y)
  const suits = new Set([suitOf(a), suitOf(b), suitOf(c)])
  if (ranks[0] === ranks[2]) return suits.size === 3
  if (suits.size !== 1) return false
  if (ranks[1] === ranks[0] + 1 && ranks[2] === ranks[1] + 1) return true
  return ranks[0] === 0 && ranks[1] === 11 && ranks[2] === 12 // Q-K-A
}

/** Divide todas as cartas em jogos de 3, ou null. */
export function splitMelds(cards: Card[]): Card[][] | null {
  if (cards.length === 0) return []
  const [first, ...rest] = cards
  for (let i = 0; i < rest.length; i++)
    for (let j = i + 1; j < rest.length; j++)
      if (isMeld(first, rest[i], rest[j])) {
        const tail = splitMelds(rest.filter((_, k) => k !== i && k !== j))
        if (tail) return [[first, rest[i], rest[j]], ...tail]
      }
  return null
}

/** Batida com 9 cartas, ou com 10 descartando a sobra. `mustUse` não pode ser a sobra. */
export function findWin(hand: Card[], mustUse?: Card): { melds: Card[][]; rest: Card | null } | null {
  if (hand.length === 9) {
    const melds = splitMelds(hand)
    return melds && { melds, rest: null }
  }
  if (hand.length !== 10) return null
  for (const rest of hand) {
    if (rest === mustUse) continue
    const melds = splitMelds(hand.filter((c) => c !== rest))
    if (melds) return { melds, rest }
  }
  return null
}

/** A carta fecha algum jogo com duas cartas da mão? (condição para comprar do lixo) */
export const fitsHand = (card: Card, hand: Card[]) =>
  hand.some((a, i) => hand.some((b, j) => j > i && isMeld(card, a, b)))

/** Ordena a mão: jogos prontos primeiro, o resto por naipe e valor. */
export function arrange(hand: Card[]): Card[] {
  const sorted = [...hand].sort((a, b) => suitOf(a) - suitOf(b) || rankOf(a) - rankOf(b))
  const best = (cards: Card[]): Card[][] => {
    let top: Card[][] = []
    for (let i = 0; i < cards.length; i++)
      for (let j = i + 1; j < cards.length; j++)
        for (let k = j + 1; k < cards.length; k++)
          if (isMeld(cards[i], cards[j], cards[k])) {
            // só cartas depois de i: cada conjunto de jogos é visitado uma vez
            const tail = best(cards.filter((_, n) => n > i && n !== j && n !== k))
            if (tail.length + 1 > top.length) top = [[cards[i], cards[j], cards[k]], ...tail]
          }
    return top
  }
  const melded = best(sorted).flat()
  return [...melded, ...sorted.filter((c) => !melded.includes(c))]
}
