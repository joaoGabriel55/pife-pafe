import { useRef, useState } from 'react'
import { arrange, type Card, isMeld } from '../shared/cards'
import { cardUrl } from './cardArt'
import { Arms } from './Hands'
import { t } from './i18n'

interface Props {
  cards: Card[]
  drawn: Card | null
  selected: Card | null
  skin: string
  onSelect: (c: Card | null) => void
}

export function Hand({ cards, drawn, selected, skin, onSelect }: Props) {
  const [order, setOrder] = useState<Card[]>([])
  // A ordem é do jogador: o servidor só diz quais cartas entram e saem.
  const mine = [...order.filter((c) => cards.includes(c)), ...cards.filter((c) => !order.includes(c))]
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ card: Card; x: number; moved: boolean } | null>(null)

  const move = (card: Card, to: number) => {
    const rest = mine.filter((c) => c !== card)
    rest.splice(Math.max(0, Math.min(rest.length, to)), 0, card)
    setOrder(rest)
  }
  const inMeld = new Set<Card>()
  for (let i = 0; i + 2 < mine.length; ) {
    const trio = mine.slice(i, i + 3)
    if (isMeld(trio[0], trio[1], trio[2])) {
      trio.forEach((c) => inMeld.add(c))
      i += 3
    } else i++
  }

  return (
    <div className="hand-wrap">
      <div className="hand" ref={box} role="group" aria-label={t.yourHand} style={{ '--n': mine.length } as React.CSSProperties}>
        <Arms skin={skin} layer="back" />
        {mine.map((card, i) => {
          const off = i - (mine.length - 1) / 2
          return (
            <button
              key={card}
              type="button"
              className={`card${selected === card ? ' selected' : ''}${drawn === card ? ' drawn' : ''}${inMeld.has(card) ? ' meld' : ''}`}
              style={{ '--off': off, backgroundImage: `url(${cardUrl(card)})` } as React.CSSProperties}
              aria-label={[t.card(card), inMeld.has(card) && t.inMeld, drawn === card && t.justDrawn].filter(Boolean).join(', ')}
              aria-pressed={selected === card}
              onPointerDown={(e) => {
                drag.current = { card, x: e.clientX, moved: false }
                e.currentTarget.setPointerCapture(e.pointerId)
              }}
              onPointerMove={(e) => {
                const d = drag.current
                if (!d || !box.current) return
                if (!d.moved && Math.abs(e.clientX - d.x) < 10) return
                d.moved = true
                const r = box.current.getBoundingClientRect()
                const to = Math.floor(((e.clientX - r.left) / r.width) * mine.length)
                if (mine.indexOf(d.card) !== to) move(d.card, to)
              }}
              onPointerCancel={() => (drag.current = null)}
              onClick={() => {
                const dragged = drag.current?.moved
                drag.current = null
                if (!dragged) onSelect(selected === card ? null : card)
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') move(card, i - 1)
                if (e.key === 'ArrowRight') move(card, i + 1)
              }}
            />
          )
        })}
        <Arms skin={skin} layer="front" />
      </div>
      <button type="button" className="ghost sort" onClick={() => setOrder(arrange(mine))}>
        {t.sort}
      </button>
    </div>
  )
}
