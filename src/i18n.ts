import { useSyncExternalStore } from 'react'
import { type Card, RANKS, rankOf, suitOf } from '../shared/cards'
import type { LookKey } from '../shared/look'
import type { ErrorCode, WinReason } from '../shared/protocol'

const some = (one: string, many: string) => (n: number) => `${n} ${n === 1 ? one : many}`
const card = (of: string, suits: string[]) => (c: Card) => `${RANKS[rankOf(c)]} ${of} ${suits[suitOf(c)]}` // copas, ouros, paus, espadas

const pt = {
  tag: 'pt-BR',
  language: 'Idioma',
  description: 'Pife-Pafe de 2 a 4 jogadores numa varanda de frente para o mar.',
  sticks: some('palito', 'palitos'),
  card: card('de', ['copas', 'ouros', 'paus', 'espadas']),
  reconnecting: 'Reconectando…',

  yourName: 'Seu nome',
  tableCode: 'Código da mesa',
  codeHint: 'deixe vazio para abrir uma nova',
  joining: 'Entrando…',
  joinTable: 'Entrar na mesa',
  openTable: 'Abrir mesa',
  character: 'Personagem',

  linkCopied: 'Link copiado',
  table: 'Mesa',
  round: (n: number) => `Rodada ${n}`,
  dayCycle: 'Passagem do dia',
  dayOn: 'Passagem do dia ligada',
  dayOff: 'Sempre pôr do sol',
  dayOption: 'Passagem do dia, do meio-dia à madrugada',
  leave: 'Sair',
  leaveConfirm: 'Sair e perder os palitos?',

  freeSeat: 'Cadeira livre',
  you: 'você',
  waiting: 'Esperando mais alguém',
  start: (n: number) => `Começar com ${n}`,
  tableFull: 'Mesa cheia',
  sit: 'Sentar',
  changeCharacter: 'Mudar personagem',
  shareHint: (code: string) => `Passe o código, ou toque em “Mesa ${code}” no topo para copiar o link.`,

  dealer: 'Carteador',
  folded: 'Correu',
  out: 'Fora',
  event: {
    CHECK: () => 'Mantém', CALL: (n) => `Cobre ${n}`, RAISE: (n) => `Sobe para ${n}`, FOLD: () => 'Corre',
    DRAW: () => 'Comprou', DISCARD: () => 'Descartou', LEAVE: () => 'Saiu',
  } as Record<string, (n?: number) => string>,
  pot: 'Pote',
  pile: 'Monte',
  discardPile: 'Lixo',

  rebateReady: 'O descarte fecha a sua mão.',
  rebate: 'Rebate!',
  youFolded: 'Você correu desta mão.',
  watching: 'Você está assistindo.',
  deciding: (name: string) => `${name} decide a aposta.`,
  turnOf: (name: string) => `Vez de ${name}.`,
  hold: 'Aguarde: alguém pode pedir rebate.',
  yourTurn: 'Sua vez. Compre uma carta.',
  fromPile: 'Do monte',
  fromDiscard: 'Do lixo',
  discardRule: 'Só pode comprar do lixo se a carta fechar um jogo',
  win: 'Bater!',
  chooseDiscard: 'Escolha uma carta para descartar.',
  discard: 'Descartar',

  bet: (n: number) => `Aposta em ${n}`,
  missing: (n: number) => `, faltam ${n}`,
  fold: 'Correr',
  call: (n: number) => `Cobrir ${n}`,
  check: 'Manter',
  raise: (n: number) => `Subir para ${n}`,
  less: 'Menos um palito',
  more: 'Mais um palito',

  champion: (name: string) => `${name} é campeão da mesa`,
  won: {
    BATIDA: (n) => `${n} bateu`, PIFE_DE_MAO: (n) => `${n} saiu com pife de mão`, REBATE: (n) => `${n} bateu no rebate`, WO: (n) => `${n} levou sem disputa`,
  } as Record<WinReason, (name: string) => string>,
  finishedWith: (sticks: string) => `Terminou com ${sticks}.`,
  collected: (sticks: string) => `Recolheu ${sticks}.`,
  newGame: 'Nova partida',
  nextRound: 'Próxima rodada',

  yourHand: 'Sua mão',
  inMeld: 'em jogo',
  justDrawn: 'recém-comprada',
  sort: 'Organizar',

  yourCharacter: 'Seu personagem',
  done: 'Pronto',
  shuffle: 'Sortear',
  cancel: 'Cancelar',
  /** Cada item: [título, ...opções na ordem de `LOOKS`]. */
  look: {
    skin: ['Pele', 'Bronzeada', 'Clara', 'Morena', 'Parda', 'Negra', 'Retinta'],
    hair: ['Cabelo', 'Penteado', 'Só dos lados', 'Crespo', 'Coque', 'Chanel', 'Careca'],
    hairColor: ['Cor do cabelo', 'Branco', 'Grisalho', 'Preto', 'Castanho', 'Ruivo'],
    face: ['Rosto', 'Liso', 'Bigode', 'Barba'],
    shirt: ['Camisa', 'Creme', 'Turquesa', 'Coral', 'Marinho', 'Mata', 'Amarela'],
    glasses: ['Óculos', 'Nenhum', 'De grau', 'Escuros'],
    hat: ['Chapéu', 'Nenhum', 'De palha', 'Boné'],
    jewel: ['Joias', 'Nenhuma', 'Colar e brincos'],
  } as Record<LookKey, string[]>,

  error: {
    TABLE_NOT_FOUND: 'Mesa não encontrada.',
    TABLE_BUSY: 'A mesa está ocupada. Tente de novo.',
    NAME_REQUIRED: 'Escolha um nome.',
    SERVER: 'Erro no servidor. Tente de novo.',
    BET_RAISED: 'A aposta subiu: cubra ou corra.',
    NOTHING_TO_CALL: 'Não há nada para cobrir.',
    ONE_RAISE: 'Só pode aumentar uma vez por leilão.',
    BET_LIMIT: 'Valor de aposta fora do limite da mesa.',
    AUCTION_OPEN: 'O leilão ainda está aberto.',
    AUCTION_OVER: 'O leilão já terminou.',
    WATCHING: 'Você está assistindo a esta mesa.',
    ALREADY_STARTED: 'A partida já começou.',
    NEED_PLAYERS: 'Precisa de pelo menos 2 jogadores.',
    WAIT_ROUND: 'Espere a próxima rodada.',
    NO_REBATE: 'Esse descarte não fecha a sua mão.',
    NOT_YOUR_TURN: 'Ainda não é a sua vez.',
    ALREADY_DREW: 'Você já comprou nesta vez.',
    HOLD: 'Aguarde: alguém pode pedir rebate.',
    INVALID_DRAW: 'Compra inválida.',
    DISCARD_RULE: 'Só pode comprar do lixo se a carta fechar um jogo.',
    DRAW_FIRST: 'Compre uma carta antes de descartar.',
    NOT_IN_HAND: 'Essa carta não está na sua mão.',
    KEEP_DRAWN: 'A carta comprada do lixo precisa ficar no jogo.',
    NOT_WINNING: 'Sua mão ainda não fecha três jogos.',
  } as Record<ErrorCode, string>,
}

const en: typeof pt = {
  tag: 'en-US',
  language: 'Language',
  description: 'Pife-Pafe, a Brazilian card game for 2 to 4 players on a seaside veranda.',
  sticks: some('matchstick', 'matchsticks'),
  card: card('of', ['hearts', 'diamonds', 'clubs', 'spades']),
  reconnecting: 'Reconnecting…',

  yourName: 'Your name',
  tableCode: 'Table code',
  codeHint: 'leave empty to open a new one',
  joining: 'Joining…',
  joinTable: 'Join table',
  openTable: 'Open table',
  character: 'Character',

  linkCopied: 'Link copied',
  table: 'Table',
  round: (n) => `Round ${n}`,
  dayCycle: 'Time of day',
  dayOn: 'Time of day is moving',
  dayOff: 'Always sunset',
  dayOption: 'Time passes, from noon to the small hours',
  leave: 'Leave',
  leaveConfirm: 'Leave and lose your sticks?',

  freeSeat: 'Free seat',
  you: 'you',
  waiting: 'Waiting for someone else',
  start: (n) => `Start with ${n}`,
  tableFull: 'Table is full',
  sit: 'Sit down',
  changeCharacter: 'Change character',
  shareHint: (code) => `Share the code, or tap “Table ${code}” at the top to copy the link.`,

  dealer: 'Dealer',
  folded: 'Folded',
  out: 'Out',
  event: {
    CHECK: () => 'Checks', CALL: (n) => `Calls ${n}`, RAISE: (n) => `Raises to ${n}`, FOLD: () => 'Folds',
    DRAW: () => 'Drew', DISCARD: () => 'Discarded', LEAVE: () => 'Left',
  },
  pot: 'Pot',
  pile: 'Deck',
  discardPile: 'Discards',

  rebateReady: 'That discard completes your hand.',
  rebate: 'Snatch it!',
  youFolded: 'You folded this hand.',
  watching: 'You are watching.',
  deciding: (name) => `${name} is deciding the bet.`,
  turnOf: (name) => `${name}’s turn.`,
  hold: 'Hold on: someone may snatch the discard.',
  yourTurn: 'Your turn. Draw a card.',
  fromPile: 'From deck',
  fromDiscard: 'From discards',
  discardRule: 'You can only take a discard that completes a meld',
  win: 'Go out!',
  chooseDiscard: 'Choose a card to discard.',
  discard: 'Discard',

  bet: (n) => `Bet is ${n}`,
  missing: (n) => `, ${n} to call`,
  fold: 'Fold',
  call: (n) => `Call ${n}`,
  check: 'Check',
  raise: (n) => `Raise to ${n}`,
  less: 'One matchstick less',
  more: 'One matchstick more',

  champion: (name) => `${name} wins the table`,
  won: { BATIDA: (n) => `${n} went out`, PIFE_DE_MAO: (n) => `${n} was dealt a winning hand`, REBATE: (n) => `${n} snatched the win`, WO: (n) => `${n} won uncontested` },
  finishedWith: (sticks) => `Finished with ${sticks}.`,
  collected: (sticks) => `Collected ${sticks}.`,
  newGame: 'New game',
  nextRound: 'Next round',

  yourHand: 'Your hand',
  inMeld: 'in a meld',
  justDrawn: 'just drawn',
  sort: 'Sort',

  yourCharacter: 'Your character',
  done: 'Done',
  shuffle: 'Random',
  cancel: 'Cancel',
  look: {
    skin: ['Skin', 'Tanned', 'Light', 'Olive', 'Brown', 'Dark', 'Deep'],
    hair: ['Hair', 'Combed', 'Sides only', 'Curly', 'Bun', 'Bob', 'Bald'],
    hairColor: ['Hair color', 'White', 'Gray', 'Black', 'Brown', 'Red'],
    face: ['Face', 'Clean', 'Mustache', 'Beard'],
    shirt: ['Shirt', 'Cream', 'Turquoise', 'Coral', 'Navy', 'Forest', 'Yellow'],
    glasses: ['Glasses', 'None', 'Reading', 'Dark'],
    hat: ['Hat', 'None', 'Straw', 'Cap'],
    jewel: ['Jewelry', 'None', 'Necklace and earrings'],
  },

  error: {
    TABLE_NOT_FOUND: 'Table not found.',
    TABLE_BUSY: 'The table is busy. Try again.',
    NAME_REQUIRED: 'Choose a name.',
    SERVER: 'Server error. Try again.',
    BET_RAISED: 'The bet went up: call or fold.',
    NOTHING_TO_CALL: 'There is nothing to call.',
    ONE_RAISE: 'You can only raise once per auction.',
    BET_LIMIT: 'That bet is outside the table limit.',
    AUCTION_OPEN: 'The auction is still open.',
    AUCTION_OVER: 'The auction is over.',
    WATCHING: 'You are watching this table.',
    ALREADY_STARTED: 'The game has already started.',
    NEED_PLAYERS: 'You need at least 2 players.',
    WAIT_ROUND: 'Wait for the next round.',
    NO_REBATE: 'That discard does not complete your hand.',
    NOT_YOUR_TURN: 'It is not your turn yet.',
    ALREADY_DREW: 'You already drew this turn.',
    HOLD: 'Hold on: someone may snatch the discard.',
    INVALID_DRAW: 'Invalid draw.',
    DISCARD_RULE: 'You can only take a discard that completes a meld.',
    DRAW_FIRST: 'Draw a card before discarding.',
    NOT_IN_HAND: 'That card is not in your hand.',
    KEEP_DRAWN: 'A card taken from the discards must stay in your hand.',
    NOT_WINNING: 'Your hand does not make three melds yet.',
  },
}

const es: typeof pt = {
  tag: 'es',
  language: 'Idioma',
  description: 'Pife-Pafe, un juego de cartas brasileño para 2 a 4 jugadores en una terraza frente al mar.',
  sticks: some('fósforo', 'fósforos'),
  card: card('de', ['corazones', 'diamantes', 'tréboles', 'picas']),
  reconnecting: 'Reconectando…',

  yourName: 'Tu nombre',
  tableCode: 'Código de la mesa',
  codeHint: 'déjalo vacío para abrir una nueva',
  joining: 'Entrando…',
  joinTable: 'Entrar a la mesa',
  openTable: 'Abrir mesa',
  character: 'Personaje',

  linkCopied: 'Enlace copiado',
  table: 'Mesa',
  round: (n) => `Ronda ${n}`,
  dayCycle: 'Paso del día',
  dayOn: 'Paso del día activado',
  dayOff: 'Siempre atardecer',
  dayOption: 'Paso del día, del mediodía a la madrugada',
  leave: 'Salir',
  leaveConfirm: '¿Salir y perder tus fósforos?',

  freeSeat: 'Silla libre',
  you: 'tú',
  waiting: 'Esperando a alguien más',
  start: (n) => `Empezar con ${n}`,
  tableFull: 'Mesa llena',
  sit: 'Sentarse',
  changeCharacter: 'Cambiar personaje',
  shareHint: (code) => `Comparte el código, o toca “Mesa ${code}” arriba para copiar el enlace.`,

  dealer: 'Repartidor',
  folded: 'Se retiró',
  out: 'Fuera',
  event: {
    CHECK: () => 'Pasa', CALL: (n) => `Iguala ${n}`, RAISE: (n) => `Sube a ${n}`, FOLD: () => 'Se retira',
    DRAW: () => 'Robó', DISCARD: () => 'Descartó', LEAVE: () => 'Salió',
  },
  pot: 'Pozo',
  pile: 'Mazo',
  discardPile: 'Descarte',

  rebateReady: 'Ese descarte completa tu mano.',
  rebate: '¡Me la llevo!',
  youFolded: 'Te retiraste de esta mano.',
  watching: 'Estás mirando.',
  deciding: (name) => `${name} decide la apuesta.`,
  turnOf: (name) => `Turno de ${name}.`,
  hold: 'Espera: alguien puede llevarse el descarte.',
  yourTurn: 'Tu turno. Roba una carta.',
  fromPile: 'Del mazo',
  fromDiscard: 'Del descarte',
  discardRule: 'Solo puedes tomar un descarte que complete un juego',
  win: '¡Cerrar!',
  chooseDiscard: 'Elige una carta para descartar.',
  discard: 'Descartar',

  bet: (n) => `Apuesta en ${n}`,
  missing: (n) => `, faltan ${n}`,
  fold: 'Retirarse',
  call: (n) => `Igualar ${n}`,
  check: 'Pasar',
  raise: (n) => `Subir a ${n}`,
  less: 'Un fósforo menos',
  more: 'Un fósforo más',

  champion: (name) => `${name} gana la mesa`,
  won: { BATIDA: (n) => `${n} cerró`, PIFE_DE_MAO: (n) => `${n} recibió una mano ganadora`, REBATE: (n) => `${n} cerró con el descarte`, WO: (n) => `${n} ganó sin disputa` },
  finishedWith: (sticks) => `Terminó con ${sticks}.`,
  collected: (sticks) => `Recogió ${sticks}.`,
  newGame: 'Nueva partida',
  nextRound: 'Próxima ronda',

  yourHand: 'Tu mano',
  inMeld: 'en juego',
  justDrawn: 'recién robada',
  sort: 'Ordenar',

  yourCharacter: 'Tu personaje',
  done: 'Listo',
  shuffle: 'Al azar',
  cancel: 'Cancelar',
  look: {
    skin: ['Piel', 'Bronceada', 'Clara', 'Trigueña', 'Morena', 'Oscura', 'Muy oscura'],
    hair: ['Pelo', 'Peinado', 'Solo a los lados', 'Rizado', 'Moño', 'Melena corta', 'Calvo'],
    hairColor: ['Color del pelo', 'Blanco', 'Canoso', 'Negro', 'Castaño', 'Pelirrojo'],
    face: ['Cara', 'Afeitada', 'Bigote', 'Barba'],
    shirt: ['Camisa', 'Crema', 'Turquesa', 'Coral', 'Marino', 'Selva', 'Amarilla'],
    glasses: ['Gafas', 'Ninguna', 'De ver', 'De sol'],
    hat: ['Sombrero', 'Ninguno', 'De paja', 'Gorra'],
    jewel: ['Joyas', 'Ninguna', 'Collar y aretes'],
  },

  error: {
    TABLE_NOT_FOUND: 'Mesa no encontrada.',
    TABLE_BUSY: 'La mesa está ocupada. Inténtalo de nuevo.',
    NAME_REQUIRED: 'Elige un nombre.',
    SERVER: 'Error del servidor. Inténtalo de nuevo.',
    BET_RAISED: 'La apuesta subió: iguala o retírate.',
    NOTHING_TO_CALL: 'No hay nada que igualar.',
    ONE_RAISE: 'Solo puedes subir una vez por subasta.',
    BET_LIMIT: 'Esa apuesta está fuera del límite de la mesa.',
    AUCTION_OPEN: 'La subasta sigue abierta.',
    AUCTION_OVER: 'La subasta ya terminó.',
    WATCHING: 'Estás mirando esta mesa.',
    ALREADY_STARTED: 'La partida ya empezó.',
    NEED_PLAYERS: 'Se necesitan al menos 2 jugadores.',
    WAIT_ROUND: 'Espera la próxima ronda.',
    NO_REBATE: 'Ese descarte no completa tu mano.',
    NOT_YOUR_TURN: 'Todavía no es tu turno.',
    ALREADY_DREW: 'Ya robaste en este turno.',
    HOLD: 'Espera: alguien puede llevarse el descarte.',
    INVALID_DRAW: 'Robo inválido.',
    DISCARD_RULE: 'Solo puedes tomar un descarte que complete un juego.',
    DRAW_FIRST: 'Roba una carta antes de descartar.',
    NOT_IN_HAND: 'Esa carta no está en tu mano.',
    KEEP_DRAWN: 'La carta tomada del descarte debe quedarse en tu mano.',
    NOT_WINNING: 'Tu mano todavía no forma tres juegos.',
  },
}

export const LOCALES = { en, es, pt }
export type Locale = keyof typeof LOCALES
export const LOCALE_NAMES: Record<Locale, string> = { en: 'English', es: 'Español', pt: 'Português' }

/** Primeiro idioma aceito que o jogo tem; inglês se nenhum servir. */
export const pickLocale = (wanted: readonly (string | null)[]): Locale =>
  (wanted.map((tag) => tag?.slice(0, 2).toLowerCase()).find((tag) => tag && Object.hasOwn(LOCALES, tag)) as Locale) ?? 'en'

const KEY = 'pife-idioma'
let locale: Locale = 'en'
/** Textos do idioma atual. Quem troca é o `App`, que redesenha tudo abaixo dele. */
export let t = en
const watchers = new Set<() => void>()

function use(next: Locale) {
  locale = next
  t = LOCALES[next]
  document.documentElement.lang = t.tag
  document.querySelector('meta[name=description]')?.setAttribute('content', t.description)
}
export const detectLocale = () => use(pickLocale([localStorage.getItem(KEY), ...navigator.languages]))

export function setLocale(next: Locale) {
  localStorage.setItem(KEY, next)
  use(next)
  for (const notify of watchers) notify()
}
export const useLocale = () => useSyncExternalStore((cb) => (watchers.add(cb), () => watchers.delete(cb)), () => locale)
