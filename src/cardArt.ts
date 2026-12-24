import { CanvasTexture, SRGBColorSpace } from 'three'
import { type Card, isRed, RANKS, rankOf, suitOf } from '../shared/cards'

// Medidas do desenho; o canvas tem mais pontos para os traços finos do verso.
const W = 240
const H = 336
const SCALE = 1.75
const L = 0.355
const R = 0.645
const PIPS: [number, number][][] = [
  [[0.5, 0.5]],
  [[0.5, 0.2], [0.5, 0.8]],
  [[0.5, 0.2], [0.5, 0.5], [0.5, 0.8]],
  [[L, 0.2], [R, 0.2], [L, 0.8], [R, 0.8]],
  [[L, 0.2], [R, 0.2], [0.5, 0.5], [L, 0.8], [R, 0.8]],
  [[L, 0.2], [R, 0.2], [L, 0.5], [R, 0.5], [L, 0.8], [R, 0.8]],
  [[L, 0.2], [R, 0.2], [0.5, 0.35], [L, 0.5], [R, 0.5], [L, 0.8], [R, 0.8]],
  [[L, 0.2], [R, 0.2], [0.5, 0.35], [L, 0.5], [R, 0.5], [0.5, 0.65], [L, 0.8], [R, 0.8]],
  [[L, 0.2], [R, 0.2], [L, 0.4], [R, 0.4], [0.5, 0.5], [L, 0.6], [R, 0.6], [L, 0.8], [R, 0.8]],
  [[L, 0.2], [R, 0.2], [0.5, 0.3], [L, 0.4], [R, 0.4], [L, 0.6], [R, 0.6], [0.5, 0.7], [L, 0.8], [R, 0.8]],
]

const WHITE = '#fffefa'
const CREAM = '#fdf5d8'
const RED = '#d3222a'
const YELLOW = '#f8d61c'
const BLUE = '#1c5da6'
const TEAL = '#22a3b9'
const INK = '#15263f'
const BACK_RED = '#cf3a34'

/** Naipes em volta do zero, com 80 de altura: copas, ouros, paus, espadas. */
const SUIT_PATHS = [
  'M0 40C-14 20-38 6-38-15C-38-31-28-40-18-40C-8-40-2-33 0-24C2-33 8-40 18-40C28-40 38-31 38-15C38 6 14 20 0 40Z',
  'M0-42C8-26 20-10 31 0C20 10 8 26 0 42C-8 26-20 10-31 0C-20-10-8-26 0-42Z',
  'M-4 6C-10 18-37 20-37-1C-37-16-23-21-14-16C-26-27-15-41 0-41C15-41 26-27 14-16C23-21 37-16 37-1C37 20 10 18 4 6C4 22 8 33 17 40L-17 40C-8 33-4 22-4 6Z',
  'M0-41C12-20 37-8 37 11C37 27 14 30 4 15C4 26 8 34 16 40L-16 40C-8 34-4 26-4 15C-14 30-37 27-37 11C-37-8-12-20 0-41Z',
]

type G = CanvasRenderingContext2D

function sheet() {
  const canvas = document.createElement('canvas')
  canvas.width = W * SCALE
  canvas.height = H * SCALE
  const g = canvas.getContext('2d')!
  g.scale(SCALE, SCALE)
  g.beginPath()
  g.roundRect(0, 0, W, H, 18)
  g.clip()
  g.fillStyle = WHITE
  g.fillRect(0, 0, W, H)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineJoin = g.lineCap = 'round'
  return { canvas, g }
}

/** Desenha em volta de (x, y), com escala e giro próprios. */
function at(g: G, x: number, y: number, draw: () => void, sx = 1, sy = sx, turn = 0) {
  g.save()
  g.translate(x, y)
  g.rotate(turn)
  g.scale(sx, sy)
  draw()
  g.restore()
}

function shape(g: G, d: string, fill: string | null, line: string | null = INK, width = 1.6) {
  const path = new Path2D(d)
  if (fill) {
    g.fillStyle = fill
    g.fill(path)
  }
  if (line) {
    g.strokeStyle = line
    g.lineWidth = width
    g.stroke(path)
  }
}

function drawFace(card: Card) {
  const { canvas, g } = sheet()
  const n = rankOf(card)
  const color = isRed(card) ? RED : '#17161a'
  const suit = (x: number, y: number, height: number, turn = 0) =>
    at(g, x, y, () => shape(g, SUIT_PATHS[suitOf(card)], color, null), height / 80, height / 80, turn)

  g.fillStyle = CREAM
  g.fillRect(54, 26, W - 108, H - 52)
  if (n >= 10) for (const turn of [0, Math.PI]) at(g, W / 2, H / 2, () => drawCourt(g, n, isRed(card)), 1, 1, turn)
  g.strokeStyle = YELLOW
  g.lineWidth = 5
  g.strokeRect(54, 26, W - 108, H - 52)
  g.strokeStyle = '#b99a12'
  g.lineWidth = 0.8
  for (const d of [-2.5, 2.5]) g.strokeRect(54 + d, 26 + d, W - 108 - 2 * d, H - 52 - 2 * d)

  for (const turn of [0, Math.PI])
    at(g, W / 2, H / 2, () => {
      g.fillStyle = color
      g.font = '700 54px "Barlow Semi Condensed"'
      g.fillText(RANKS[n], 27 - W / 2, 35 - H / 2, 42)
      suit(27 - W / 2, 80 - H / 2, 34)
      if (n >= 10) suit(75 - W / 2, 50 - H / 2, 30)
    }, 1, 1, turn)

  if (n < 10) for (const [x, y] of PIPS[n]) suit(x * W, y * H, n === 0 ? 112 : 42, y > 0.5 ? Math.PI : 0)
  return canvas
}

/** Metade de cima de uma figura, em volta do centro da carta; a outra metade é a mesma, girada. */
function drawCourt(g: G, n: number, red: boolean) {
  const [main, second] = red ? [TEAL, BLUE] : [BLUE, TEAL]
  const SKIN = '#fff0dc'
  g.save()
  g.beginPath() // as duas metades se encontram numa diagonal
  for (const [x, y] of [[-66, -142], [66, -142], [66, -20], [-66, 20]]) g.lineTo(x, y)
  g.clip()

  // manto, com mangas de escamas
  shape(g, 'M-66 30L-66-22C-52-40-32-48-16-50L16-50C32-48 52-40 66-22L66 30Z', main)
  g.save()
  g.clip(new Path2D('M-66 30L-66-22C-52-40-32-48-16-50L-30 30ZM66 30L66-22C52-40 32-48 16-50L30 30Z'))
  for (let y = -48; y < 30; y += 9)
    for (let x = -66; x <= 66; x += 11) {
      const cx = x + (Math.round(y / 9) % 2 ? 5.5 : 0)
      g.beginPath()
      g.arc(cx, y, 6, 0, Math.PI)
      g.strokeStyle = CREAM
      g.lineWidth = 1.3
      g.stroke()
      g.beginPath()
      g.arc(cx, y + 1.5, 1.4, 0, 7)
      g.fillStyle = YELLOW
      g.fill()
    }
  g.restore()
  // frente do manto: faixas vermelha e amarela com losangos
  shape(g, 'M-17-52L17-52L31 30L-31 30Z', second)
  shape(g, 'M-17-52L-9-52L-15 30L-31 30Z', RED)
  shape(g, 'M17-52L9-52L15 30L31 30Z', RED)
  for (let y = -36; y < 24; y += 13) {
    shape(g, `M0 ${y - 6}L6 ${y}L0 ${y + 6}L-6 ${y}Z`, YELLOW, INK, 1)
    for (const side of [-1, 1]) shape(g, `M${side * (17.5 + y / 9)} ${y - 2}l0 4`, null, YELLOW, 3)
  }

  // cabelo atrás do rosto
  const HAIR = n === 11 ? '#e9b52c' : YELLOW
  const long = n === 11 ? -44 : -58
  for (const side of [-1, 1])
    at(g, 0, 0, () => {
      shape(g, `M8-108C26-110 27-92 24-82C30-72 24-${-long - 6} 26${long}C20${long + 7} 12${long + 4} 11${long - 4}Z`, HAIR)
      shape(g, `M17-102C21-92 17-80 19${long - 2}M22-98C25-88 21-76 23${long - 4}`, null, INK, 0.9)
    }, side, 1)

  // rosto
  shape(g, 'M-15-104C-16-80-12-64 0-60C12-64 16-80 15-104Z', SKIN)
  for (const side of [-1, 1]) {
    shape(g, `M${side * 3.5}-91Q${side * 8}-95 ${side * 12}-91`, null, INK, 1.5)
    shape(g, `M${side * 4.5}-86Q${side * 8}-89 ${side * 11}-86Q${side * 8}-84 ${side * 4.5}-86Z`, WHITE, INK, 0.9)
    g.beginPath()
    g.arc(side * 7.8, -86.3, 1.5, 0, 7)
    g.fillStyle = INK
    g.fill()
  }
  shape(g, 'M1-88C1-82 4-78 3-76L-1-75.500', null, INK, 1.1)
  if (n === 12) {
    shape(g, 'M-15-84C-15-76-9-75 0-75C9-75 15-76 15-84C18-66 10-48 0-42C-10-48-18-66-15-84Z', HAIR, INK, 1.4)
    shape(g, 'M-9-68C-8-60-5-54-3-50M9-68C8-60 5-54 3-50M0-64L0-48', null, INK, 0.9)
  }
  shape(g, 'M-4.500-69.500Q0-72 4.500-69.500Q0-65.500-4.500-69.500Z', RED, INK, 0.7)

  // chapéu ou coroa
  if (n === 10) {
    shape(g, 'M-21-101C-25-119-9-126 4-123C20-122 27-113 22-101Q0-108-21-101Z', RED)
    shape(g, 'M-21-101Q0-109 22-101L21-96Q0-103-20-96Z', YELLOW, INK, 1.2)
    shape(g, 'M14-119C26-133 44-126 50-104C40-112 30-108 18-108Z', second)
    shape(g, 'M18-113C30-121 41-117 48-106', null, CREAM, 1.2)
  } else {
    const points = n === 12 ? 'M-20-101L-25-123L-12-113L0-131L12-113L25-123L20-101Q0-108-20-101Z' : 'M-19-101C-24-113-20-120-13-114C-11-126-4-126 0-117C4-126 11-126 13-114C20-120 24-113 19-101Q0-108-19-101Z'
    shape(g, points, YELLOW)
    shape(g, 'M-20-101Q0-108 20-101L19-96Q0-103-19-96Z', RED, INK, 1.2)
    for (const x of [-11, 0, 11]) {
      g.beginPath()
      g.arc(x, -109 - (x ? 0 : 3), 2.2, 0, 7)
      g.fillStyle = x ? main : RED
      g.fill()
    }
  }

  // gola
  shape(g, 'M-22-54Q0-40 22-54L19-45Q0-32-19-45Z', n === 12 ? CREAM : YELLOW, INK, 1.3)
  // o que cada um segura: alabarda, flor ou espada
  if (n === 10) {
    shape(g, 'M46 20L46-88', null, INK, 5.5)
    shape(g, 'M46 20L46-88', null, YELLOW, 3)
    shape(g, 'M46-100L51-86L46-80L41-86ZM43-80C32-84 29-72 31-62C35-68 39-68 43-67Z', TEAL, INK, 1.2)
  } else if (n === 11) {
    shape(g, 'M44-8C46-24 42-34 44-46', null, '#1d7a4b', 2.6)
    for (let a = 0; a < 6; a++) at(g, 44, -55, () => shape(g, 'M0-2C-6-6-5-13 0-14C5-13 6-6 0-2Z', RED, INK, 0.9), 1, 1, (a * Math.PI) / 3)
    g.beginPath()
    g.arc(44, -55, 3.4, 0, 7)
    g.fillStyle = YELLOW
    g.fill()
  } else {
    shape(g, 'M42-20L42-112L46-122L50-112L50-20Z', '#d9ecf2', INK, 1.3)
    shape(g, 'M46-114L46-24', null, INK, 0.8)
    shape(g, 'M34-24L58-24L58-18L34-18Z', YELLOW, INK, 1.2)
  }
  // mão
  shape(g, 'M36-14C35-20 41-22 47-21C54-20 57-15 55-9C52-2 40-2 36-14Z', SKIN, INK, 1.3)
  shape(g, 'M41-16L52-15M41-11L52-10', null, INK, 0.8)
  g.restore()
  // faixa sobre a emenda
  shape(g, 'M-63 19L63-19', null, INK, 7)
  shape(g, 'M-63 19L63-19', null, YELLOW, 4.6)
}

/** Verso rendado: um quarto desenhado e espelhado, então é igual de ponta-cabeça. */
function drawBack() {
  const { canvas, g } = sheet()
  const line = (d: string, width = 0.9) => shape(g, d, null, BACK_RED, width)
  g.fillStyle = BACK_RED
  g.fillRect(19, 17, W - 38, H - 34)

  // barra de renda, com a borda em ondas
  const lace = (inset: number) => {
    const [x0, y0, x1, y1] = [19 + inset, 17 + inset, W - 19 - inset, H - 17 - inset]
    const d = [`M${x0} ${y0}`]
    const wave = (n: number, dx: number, dy: number) => {
      const r = Math.hypot(dx, dy) / n / 2
      for (let i = 0; i < n; i++) d.push(`a${r} ${r * 0.55} ${dx ? 0 : 90} 0 1 ${dx / n} ${dy / n}`)
    }
    wave(11, x1 - x0, 0)
    wave(17, 0, y1 - y0)
    wave(11, x0 - x1, 0)
    wave(17, 0, y0 - y1)
    return `${d.join('')}Z`
  }
  shape(g, lace(9), WHITE, null)
  line(lace(11.5), 0.7)

  /** Folha em gota, com nervuras. */
  const leaf = (x: number, y: number, turn: number, size: number) =>
    at(g, x, y, () => {
      shape(g, 'M0 0C-7-6-7-17 0-24C7-17 7-6 0 0Z', WHITE, BACK_RED, 1.5)
      line('M0-3C-3.500-7-3.500-14 0-18C3.500-14 3.500-7 0-3ZM0-1L0-13', 1.1)
    }, size, size, turn)

  g.save()
  g.beginPath()
  g.rect(42, 40, W - 84, H - 80)
  g.clip()
  for (let y = 36; y < H; y += 5)
    for (let x = 40; x < W; x += 7) {
      const cx = x + ((y - 36) % 10 ? 3.5 : 0)
      line(`M${cx - 3.5} ${y}Q${cx} ${y + 6} ${cx + 3.5} ${y}`, 0.45)
    }
  g.restore()

  for (const sx of [1, -1])
    for (const sy of [1, -1])
      at(g, W / 2, H / 2, () => {
        // ramos, do canto ao centro
        for (const [d, leaves] of [
          ['M70 120C40 116 26 96 30 70', [[62, 119, -1.2], [50, 114, -2.7], [42, 107, -0.5], [35, 97, -2.3], [31, 86, 0.6], [30, 73, -0.5]]],
          ['M70 112C74 84 62 60 66 26', [[71, 100, -1.1], [69, 88, 0.3], [66, 74, -1.3], [65, 60, 0.4], [64, 46, -1], [66, 30, -0.2]]],
          ['M4 122C14 112 16 100 8 88', [[8, 118, 1.2], [13, 107, -0.8], [10, 92, 0.5]]],
          ['M56 6C48 24 58 40 50 62', [[56, 8, 0.9], [51, 20, -0.7], [53, 34, 0.9], [54, 46, -0.8], [50, 60, 0.1]]],
          ['M22 124C28 112 20 96 22 78', [[23, 122, 1], [25, 110, -0.9], [23, 97, 0.9], [22, 82, -0.3]]],
          ['M56 104C46 96 48 84 42 72', [[56, 104, 0.4], [50, 97, -1.2], [48, 86, 0.9], [43, 75, -0.4]]],
        ] as [string, number[][]][]) {
          line(d, 1.5)
          for (const [x, y, turn] of leaves) leaf(x, y, turn, 0.72)
        }
        leaf(72, 122, -0.55, 1.15)
        // folhinhas da barra, entre a renda e a moldura
        for (let x = 4; x < 78; x += 9.6) leaf(x, 135, x % 2 > 1 ? 1.1 : 2, 0.4)
        for (let y = 4; y < 132; y += 9.6) leaf(84, y, y % 2 > 1 ? 0.5 : -0.5, 0.4)
        leaf(82, 131, 2.35, 0.5)
      }, sx, sy)

  g.strokeStyle = BACK_RED
  for (const [d, width] of [[0, 1.4], [2.6, 0.6]]) {
    g.lineWidth = width
    g.strokeRect(41 + d, 39 + d, W - 82 - 2 * d, H - 78 - 2 * d)
  }

  // medalhão
  const ring = (rx: number, ry: number, bumps: number, depth: number) =>
    `M${Array.from({ length: 181 }, (_, i) => {
      const a = (i * Math.PI) / 90
      const k = 1 + depth * Math.abs(Math.cos((a * bumps) / 2))
      return `${(Math.cos(a) * rx * k).toFixed(2)} ${(Math.sin(a) * ry * k).toFixed(2)}`
    }).join('L')}Z`
  at(g, W / 2, H / 2, () => {
    shape(g, ring(38, 56, 16, 0.14), WHITE, BACK_RED, 1.6)
    line(ring(35, 52, 16, 0.14), 0.6)
    line(ring(29, 43, 16, 0.12), 1.1)
    for (let a = 0; a < 12; a++) {
      const t = (a * Math.PI) / 6
      leaf(Math.sin(t) * 13, -Math.cos(t) * 16, t, a % 3 ? 0.72 : 0.95)
    }
    for (const [r, fill] of [[14, WHITE], [11, BACK_RED]] as const) {
      g.beginPath()
      g.arc(0, 0, r, 0, 7)
      g.fillStyle = fill
      g.fill()
      g.lineWidth = 1
      g.stroke()
    }
    for (let a = 0; a < 4; a++) at(g, 0, 0, () => shape(g, 'M0 0C-5-3-4-8 0-9C4-8 5-3 0 0Z', WHITE, null), 1, 1, (a * Math.PI) / 2)
  })
  return canvas
}

function cached<K, V>(make: (k: K) => V) {
  const map = new Map<K, V>()
  return (k: K) => {
    if (!map.has(k)) map.set(k, make(k))
    return map.get(k)!
  }
}

/** Mesma arte na mão (CSS) e na mesa (textura). `null` = verso. */
const art = cached((card: Card | null) => (card === null ? drawBack() : drawFace(card)))
const face = (card: Card | null) => (card === null ? null : card % 52)
const url = cached((card: Card | null) => art(card).toDataURL())
const texture = cached((card: Card | null) => {
  const t = new CanvasTexture(art(card))
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
})
export const cardUrl = (card: Card | null) => url(face(card))
export const cardTexture = (card: Card | null) => texture(face(card))
