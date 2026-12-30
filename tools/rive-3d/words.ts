/** Leva para a mesa do Rive os textos de src/i18n.ts, com % no lugar do que muda. Rode quando eles mudarem: npx tsx tools/rive-3d/words.ts */
import { writeFileSync } from 'node:fs'
import type { WinReason } from '../../shared/protocol'
import { LOCALES } from '../../src/i18n'

const hole = '%' as unknown as number
const EVENTS = ['BET', 'CALL', 'FOLD', 'DRAW', 'DISCARD', 'LEAVE']
const REASONS: WinReason[] = ['BATIDA', 'PIFE_DE_MAO', 'REBATE', 'WO']
const words = Object.fromEntries(
  Object.entries(LOCALES).map(([locale, t]) => [
    locale,
    {
      rebateReady: t.rebateReady, rebate: t.rebate, youFolded: t.youFolded, watching: t.watching, deciding: t.deciding('%'), turnOf: t.turnOf('%'),
      hold: t.hold, yourTurn: t.yourTurn, fromPile: t.fromPile, fromDiscard: t.fromDiscard, win: t.win, chooseDiscard: t.chooseDiscard, discard: t.discard,
      bet: t.bet(hole), setBet: t.setBet, place: t.place(hole), fold: t.fold, call: t.call(hole), less: t.less, more: t.more,
      champion: t.champion('%'), finishedWith: t.finishedWith('%'), collected: t.collected('%'), newGame: t.newGame, nextRound: t.nextRound, sort: t.sort,
      stick: t.sticks(1).replace('1', '%'), sticks: t.sticks(2).replace('2', '%'),
      pot: t.pot, pile: t.pile, discardPile: t.discardPile, yourHand: t.yourHand, inMeld: t.inMeld, justDrawn: t.justDrawn, ...t.reactions,
      dealer: t.dealer, FOLDED: t.folded, ELIMINATED: t.out,
      ...Object.fromEntries(EVENTS.map((kind) => [`did ${kind}`, t.event[kind](hole)])),
      ...Object.fromEntries(REASONS.map((reason) => [reason, t.won[reason]('%')])),
      cards: Array.from({ length: 52 }, (_, card) => t.card(card)),
    },
  ]),
)
writeFileSync(new URL('../../rive/table3d/words.json', import.meta.url), JSON.stringify(words, null, 1) + '\n')
