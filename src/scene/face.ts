export type Mood = 'smile' | 'laugh' | 'think' | 'puzzled' | 'bluff'

/** Lado do quadrado do rosto, em metros: o desenho é projetado de frente na cabeça. */
export const FACE_SIZE = 0.38
const INK = '#38191a'
const LIPS = '#c8384a'

/** Desenha traços do rosto. Unidades: ±100 cobre FACE_SIZE; y cresce para baixo. */
export function drawFace(g: CanvasRenderingContext2D, mood: Mood, blink: boolean, brow: string, woman: boolean) {
  const half = g.canvas.width / 2
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.clearRect(0, 0, half * 2, half * 2)
  g.setTransform(half / 100, 0, 0, half / 100, half, half)
  g.lineCap = g.lineJoin = 'round'

  const line = (color: string, width: number, ...curves: number[][]) => {
    g.strokeStyle = color
    g.lineWidth = width
    for (const [x0, y0, cx, cy, x1, y1] of curves) {
      g.beginPath()
      g.moveTo(x0, y0)
      g.quadraticCurveTo(cx, cy, x1, y1)
      g.stroke()
    }
  }
  const both = (c: number[]) => [c, c.map((v, i) => (i % 2 ? v : -v))]
  const laugh = mood === 'laugh'

  for (const x of [-38, 38]) {
    const blush = g.createRadialGradient(x, 17, 1, x, 17, 17)
    blush.addColorStop(0, 'rgba(226,84,62,.38)')
    blush.addColorStop(1, 'rgba(226,84,62,0)')
    g.fillStyle = blush
    g.fillRect(x - 17, 0, 34, 34)
  }

  // rugas: testa, pés de galinha, olheiras, bigode chinês e queixo
  const wrinkle = 'rgba(92,34,20,.5)'
  if (!woman) line(wrinkle, 1.5, [-26, -47, 0, -51, 26, -47], [-20, -55, 0, -59, 20, -55])
  if (mood === 'puzzled') line(wrinkle, 1.7, [-29, -39, 0, -45, 29, -39], [-4, -22, -2, -27, -4, -31], [4, -22, 2, -27, 4, -31])
  if (!woman) {
    line(wrinkle, 1.4, ...both([44, -13, 49, -16, 53, -19]), ...both([45, -9, 50, -9, 55, -10]), ...both([44, -5, 49, -3, 53, -1]))
    line(wrinkle, 1.5, ...both([19, 3, 28, 8, 38, 2]))
    line(wrinkle, 2, ...both([15, 17, 32, 24, laugh ? 37 : 33, 42]))
    line(wrinkle, 1.6, [-9, 67, 0, 63, 9, 67])
  }

  for (const s of [-1, 1]) {
    const x = s * 27
    const wink = mood === 'bluff' && s === 1
    if (blink || laugh || wink) {
      // olho fechado sorrindo faz arco para cima; piscada faz arco para baixo
      line(INK, 3.4, [x - 12, -7, x, blink && !laugh ? 0 : -18, x + 12, -7])
    } else {
      const open = mood === 'puzzled' ? 10.5 : mood === 'think' ? 6.5 : 8.5
      g.fillStyle = '#fffaf2'
      g.beginPath()
      g.ellipse(x, -10, 12, open, 0, 0, 7)
      g.fill()
      g.save()
      g.clip()
      const [dx, dy] = mood === 'puzzled' ? [5, 1] : mood === 'think' ? [0, 3] : mood === 'bluff' ? [4, 0] : [-s, 0]
      g.fillStyle = '#54301c'
      g.beginPath()
      g.arc(x + dx, -10 + dy, 7, 0, 7)
      g.fill()
      g.fillStyle = '#1c0f10'
      g.beginPath()
      g.arc(x + dx, -10 + dy, 4, 0, 7)
      g.fill()
      g.fillStyle = '#fff'
      g.beginPath()
      g.arc(x + dx + 2.4, -12.6 + dy, 2, 0, 7)
      g.fill()
      g.restore()
      line(INK, 3.2, [x - 13, -9, x, -11 - open * 1.75, x + 13, -9])
      line(INK, 1.4, [x - 10, -5, x, -10 + open * 1.6, x + 10, -5])
    }
    // cílios no canto de fora
    if (woman) line(INK, 2.6, [x + s * 11, -10, x + s * 16, -12, x + s * 19, -17], [x + s * 8, -14, x + s * 12, -17, x + s * 14, -22])
    // [ponta de dentro, meio, ponta de fora]
    const [inner, mid, outer] =
      mood === 'puzzled' ? [-36, -36, -25] : mood === 'bluff' ? (s === 1 ? [-21, -28, -25] : [-28, -42, -33]) : laugh ? [-29, -40, -27] : [-27, -36, -25]
    const curve = [s * 13, inner, s * 27, mid, s * 43, outer]
    line(INK, woman ? 7 : 10.5, curve)
    line(brow, woman ? 4.2 : 7.2, curve)
  }

  const teeth = (path: () => void, bottom: number) => {
    g.beginPath()
    path()
    g.fillStyle = '#7c1f2b'
    g.fill()
    g.save()
    g.clip()
    if (laugh) {
      g.fillStyle = '#e5706a'
      g.beginPath()
      g.ellipse(0, bottom, 15, 9, 0, 0, 7)
      g.fill()
    }
    g.fillStyle = '#fffaf0'
    g.fillRect(-40, 20, 80, laugh ? 19 : 40)
    g.restore()
    g.beginPath()
    path()
    g.strokeStyle = INK
    g.lineWidth = woman ? 7 : 2.6
    g.stroke()
    if (woman) {
      g.strokeStyle = LIPS
      g.lineWidth = 4
      g.stroke()
    }
  }
  /** Boca fechada: um traço só, ou lábios pintados. */
  const closed = (...curves: number[][]) => {
    if (woman) line(LIPS, 7, ...curves)
    line(INK, woman ? 1.8 : 3, ...curves)
  }
  if (laugh)
    teeth(() => {
      g.moveTo(-29, 30)
      g.quadraticCurveTo(0, 37, 29, 30)
      g.bezierCurveTo(26, 64, -26, 64, -29, 30)
    }, 56)
  else if (mood === 'smile')
    teeth(() => {
      g.moveTo(-27, 31)
      g.quadraticCurveTo(0, 39, 27, 31)
      g.quadraticCurveTo(0, 60, -27, 31)
    }, 0)
  else if (mood === 'puzzled')
    teeth(() => {
      g.moveTo(-20, 45)
      g.quadraticCurveTo(-4, 33, 20, 41)
      g.quadraticCurveTo(22, 49, 14, 48)
      g.quadraticCurveTo(-4, 42, -20, 45)
    }, 0)
  else if (mood === 'think') closed([-19, 39, 0, 46, 19, 38])
  else closed([-17, 43, 10, 48, 26, 33], [24, 30, 29, 31, 30, 35])
}
