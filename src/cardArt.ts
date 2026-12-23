import { CanvasTexture, SRGBColorSpace } from 'three'
import { type Card, isRed, RANKS, rankOf, SUITS, suitOf } from '../shared/cards'

const W = 240
const H = 336
const L = 0.29
const R = 0.71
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

function sheet(fill: string) {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')!
  g.beginPath()
  g.roundRect(0, 0, W, H, 18)
  g.clip()
  g.fillStyle = fill
  g.fillRect(0, 0, W, H)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  return { canvas, g }
}

function drawFace(card: Card) {
  const { canvas, g } = sheet('#fffaf0')
  const rank = RANKS[rankOf(card)]
  // U+FE0E impede que o celular troque o naipe por emoji.
  const suit = `${SUITS[suitOf(card)]}\uFE0E`
  g.fillStyle = isRed(card) ? '#c42328' : '#1f1b1c'
  const corner = () => {
    g.font = '700 54px "Barlow Semi Condensed"'
    g.fillText(rank, 31, 36, 46)
    g.font = '40px serif'
    g.fillText(suit, 31, 76)
  }
  corner()
  g.save()
  g.translate(W, H)
  g.rotate(Math.PI)
  corner()
  g.restore()

  const n = rankOf(card)
  if (n >= 10) {
    g.save()
    g.globalAlpha = 0.12
    g.beginPath()
    g.roundRect(60, 48, W - 120, H - 96, 60)
    g.fill()
    g.restore()
    g.font = '132px Shrikhand'
    g.fillText(rank, W / 2, H / 2 - 22)
    g.font = '64px serif'
    g.fillText(suit, W / 2, H / 2 + 78)
  } else
    for (const [x, y] of PIPS[n]) {
      g.save()
      g.translate(x * W, y * H)
      if (y > 0.5) g.rotate(Math.PI)
      g.font = n === 0 ? '150px serif' : '58px serif'
      g.fillText(suit, 0, 0)
      g.restore()
    }
  return canvas
}

function drawBack() {
  const { canvas, g } = sheet('#fffaf0')
  g.beginPath()
  g.roundRect(14, 14, W - 28, H - 28, 10)
  g.clip()
  g.fillStyle = '#0f4c50'
  g.fillRect(0, 0, W, H)
  g.fillStyle = '#e8752a'
  g.fillRect(0, 0, W, H / 2)
  // Sol se pondo de um lado e do outro: o verso é igual de ponta-cabeça.
  for (const flip of [0, Math.PI]) {
    g.save()
    g.translate(W / 2, H / 2)
    g.rotate(flip)
    g.fillStyle = flip ? '#0f4c50' : '#e8752a'
    g.fillRect(-W, -H, 2 * W, H)
    g.fillStyle = '#ffdf9a'
    g.beginPath()
    g.arc(0, 0, 58, Math.PI, 0)
    g.fill()
    g.strokeStyle = '#ffdf9a'
    g.lineWidth = 7
    for (let a = 1; a < 12; a++) {
      const t = Math.PI + (a * Math.PI) / 12
      g.beginPath()
      g.moveTo(Math.cos(t) * 72, Math.sin(t) * 72)
      g.lineTo(Math.cos(t) * 210, Math.sin(t) * 210)
      g.stroke()
    }
    g.restore()
  }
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
