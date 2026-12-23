import { Component, lazy, type ReactNode, Suspense, useEffect, useState } from 'react'
import type { Card } from '../shared/cards'
import { cardLabel, cardName } from '../shared/cards'
import { colorsOf, type Look } from '../shared/look'
import type { Action, View } from '../shared/protocol'
import { cardUrl } from './cardArt'
import { Dresser } from './Dresser'
import { Hand } from './Hand'
import { seating } from './seats'
import { invitedTo, savedName, useDayCycle, useGame } from './useGame'

const Scene = lazy(() => import('./scene/Scene'))
type Act = (a: Action) => void
const palitos = (n: number) => `${n} palito${n === 1 ? '' : 's'}`

export function App() {
  const game = useGame()
  const { view, act } = game
  const held = useHold(view)
  const [dayCycle, toggleDay] = useDayCycle()
  const [draft, setDraft] = useState<Look | null>(null)
  // se a partida começar com o armário aberto, ele fecha
  const dressing = !view || (view.status === 'LOBBY' && view.you) ? draft : null
  const myTurn = !!view?.you && view.turnId === view.you
  const canDraw = myTurn && view.phase === 'PLAYER_TURN' && view.step === 'DRAW' && !held

  return (
    <>
      <div className="stage">
        <SceneGuard>
          <Suspense>
            <Scene view={view} act={act} canDraw={canDraw} dressing={dressing} dayCycle={dayCycle} />
          </Suspense>
        </SceneGuard>
      </div>
      {/* escondido, e não desmontado, para não perder o nome digitado */}
      <div hidden={!!dressing}>
        {!view && <Home joining={game.joining} enter={game.enter} dress={() => setDraft(game.look)} />}
        {view?.status === 'LOBBY' && <Lobby view={view} act={act} sit={game.sit} dress={() => setDraft(game.look)} dayCycle={dayCycle} toggleDay={toggleDay} />}
      </div>
      {dressing && (
        <Dresser
          look={dressing}
          change={setDraft}
          save={() => {
            game.dress(dressing)
            setDraft(null)
          }}
          cancel={() => setDraft(null)}
        />
      )}
      {view && view.status !== 'LOBBY' && <Board view={view} act={act} canDraw={canDraw} held={held} />}
      {view && !dressing && <TopBar view={view} leave={game.leave} dayCycle={dayCycle} toggleDay={toggleDay} />}
      <div className="toast" role="alert">
        {game.error ? <p key={game.error.msg}>{game.error.msg}</p> : !game.online && view ? <p>Reconectando…</p> : null}
      </div>
    </>
  )
}

/** Sem WebGL a cena some, mas dá para jogar pelos botões. */
class SceneGuard extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  render() {
    return this.state.failed ? null : this.props.children
  }
}

/** Verdadeiro enquanto o servidor segura a compra para um possível rebate. */
function useHold(view: View | null) {
  const [released, setReleased] = useState(-1)
  useEffect(() => {
    if (!view?.holdMs) return
    const id = setTimeout(() => setReleased(view.v), view.holdMs + 50)
    return () => clearTimeout(id)
  }, [view])
  return !!view?.holdMs && released !== view.v
}

function Home({ joining, enter, dress }: { joining: boolean; enter: (name: string, code: string | null) => void; dress: () => void }) {
  const [name, setName] = useState(savedName)
  const [code, setCode] = useState(invitedTo)
  const ready = name.trim() && !joining
  return (
    <main className="home">
      <h1>
        Pife-Pafe <span>Sunset</span>
      </h1>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (ready) enter(name.trim(), code.length === 5 ? code : null)
        }}
      >
        <label>
          Seu nome
          <input name="nome" value={name} onChange={(e) => setName(e.target.value)} maxLength={16} autoComplete="nickname" required />
        </label>
        <label>
          Código da mesa <small>deixe vazio para abrir uma nova</small>
          <input
            name="mesa"
            className="code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            maxLength={5}
            minLength={5}
            autoComplete="off"
          />
        </label>
        <button className="primary" disabled={!ready}>
          {joining ? 'Entrando…' : code ? 'Entrar na mesa' : 'Abrir mesa'}
        </button>
        <button type="button" onClick={dress}>Personagem</button>
      </form>
    </main>
  )
}

interface DayProps {
  dayCycle: boolean
  toggleDay: () => void
}

function TopBar({ view, leave, dayCycle, toggleDay }: { view: View; leave: () => void } & DayProps) {
  const [asking, setAsking] = useState(false)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => (setAsking(false), setCopied(false)), 3500)
    return () => clearTimeout(id)
  }, [asking, copied])
  const me = view.players.find((p) => p.id === view.you)
  const risky = view.status === 'IN_PROGRESS' && me && me.status !== 'ELIMINATED'
  const share = async () => {
    const url = `${location.origin}/?mesa=${view.code}`
    // clipboard só existe em contexto seguro; em http na rede local o código continua visível
    await navigator.clipboard?.writeText(url).then(() => setCopied(true))
  }
  return (
    <header className="top">
      <button type="button" className="ghost" onClick={share}>
        {copied ? 'Link copiado' : <>Mesa <b>{view.code}</b></>}
      </button>
      {view.status !== 'LOBBY' && <span className="round">Rodada {view.round}</span>}
      <span className="right">
        {view.status !== 'LOBBY' && !asking && (
          <button type="button" className="ghost day" aria-pressed={dayCycle} aria-label="Passagem do dia" title={dayCycle ? 'Passagem do dia ligada' : 'Sempre pôr do sol'} onClick={toggleDay}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M12 5a7 7 0 0 0 0 14z" fill="currentColor" />
              <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M12 1v2M12 21v2M1 12h2M4.2 4.2l1.4 1.4M4.2 19.8l1.4-1.4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        )}
        <button type="button" className={asking ? 'danger' : 'ghost'} onClick={() => (risky && !asking ? setAsking(true) : leave())}>
          {asking ? 'Sair e perder os palitos?' : 'Sair'}
        </button>
      </span>
    </header>
  )
}

function Lobby({ view, act, sit, dress, dayCycle, toggleDay }: { view: View; act: Act; sit: () => void; dress: () => void } & DayProps) {
  const n = view.players.length
  return (
    <main className="panel lobby">
      <h2>Mesa {view.code}</h2>
      <ol>
        {[0, 1, 2, 3].map((i) => (
          <li key={i} className={view.players[i] ? '' : 'empty'}>
            {view.players[i]?.name ?? 'Cadeira livre'}
            {view.players[i]?.id === view.you && view.you && <small> você</small>}
          </li>
        ))}
      </ol>
      {view.you ? (
        <button type="button" className="primary" disabled={n < 2} onClick={() => act({ type: 'START' })}>
          {n < 2 ? 'Esperando mais alguém' : `Começar com ${n}`}
        </button>
      ) : (
        <button type="button" className="primary" disabled={n >= 4} onClick={sit}>
          {n >= 4 ? 'Mesa cheia' : 'Sentar'}
        </button>
      )}
      {view.you && <button type="button" onClick={dress}>Mudar personagem</button>}
      <label className="check">
        <input type="checkbox" checked={dayCycle} onChange={toggleDay} />
        Passagem do dia, do meio-dia à madrugada
      </label>
      <p>Passe o código, ou toque em “Mesa {view.code}” no topo para copiar o link.</p>
    </main>
  )
}

const TOTAL = { AUCTION: 15_000, PLAYER_TURN: 20_000, SETTLEMENT: 10_000 }

function Timer({ view }: { view: View }) {
  if (view.remainingMs === null) return null
  return (
    <i
      key={view.v}
      className="timer"
      style={{ animationDuration: `${view.remainingMs}ms`, '--from': Math.min(1, view.remainingMs / TOTAL[view.phase]) } as React.CSSProperties}
    />
  )
}

const EVENT: Record<string, (n?: number) => string> = {
  CHECK: () => 'Mantém',
  CALL: (n) => `Cobre ${n}`,
  RAISE: (n) => `Sobe para ${n}`,
  FOLD: () => 'Corre',
  DRAW: () => 'Comprou',
  DISCARD: () => 'Descartou',
  LEAVE: () => 'Saiu',
}

function Board({ view, act, canDraw, held }: { view: View; act: Act; canDraw: boolean; held: boolean }) {
  const [picked, setPicked] = useState<Card | null>(null)
  const selected = picked !== null && view.hand.includes(picked) ? picked : null
  const me = view.players.find((p) => p.id === view.you)
  const over = view.phase === 'SETTLEMENT' || view.status === 'GAME_OVER'

  return (
    <main className="board">
      {seating(view).map(({ player, slot }) => {
        const said = view.event?.playerId === player.id && EVENT[view.event.kind]?.(view.event.amount)
        return (
          <section
            key={player.id}
            id={slot ? `at-seat-${slot}` : undefined}
            className={`plate slot-${slot} ${player.status.toLowerCase()}${view.turnId === player.id ? ' turn' : ''}`}
            aria-label={player.name}
          >
            <div>
              <b>{player.name}</b>
              {view.dealerId === player.id && <abbr title="Carteador">D</abbr>}
            </div>
            <span className="sticks">{palitos(player.matches)}</span>
            {player.status === 'FOLDED' && <em>Correu</em>}
            {player.status === 'ELIMINATED' && <em>Fora</em>}
            {player.status === 'ACTIVE' && said && <em key={view.v}>{said}</em>}
            {view.turnId === player.id && <Timer view={view} />}
          </section>
        )
      })}
      {!over && (
        <>
          <span id="at-pot" className="tag pot">Pote {view.pot}</span>
          {view.phase !== 'AUCTION' && (
            <>
              <span id="at-pile" className="tag">Monte {view.drawCount}</span>
              <span id="at-discard" className="tag">Lixo{view.discardTop !== null && ` ${cardLabel(view.discardTop)}`}</span>
            </>
          )}
        </>
      )}

      {over ? (
        <Settlement view={view} act={act} />
      ) : (
        <div className="bottom">
          <div className="actions" aria-live="polite">
            <Actions view={view} act={act} canDraw={canDraw} held={held} selected={selected} status={me?.status} />
          </div>
          {me && view.hand.length > 0 && <Hand cards={view.hand} drawn={view.drawn} selected={selected} skin={colorsOf('skin', me.look)[0]} onSelect={setPicked} />}
        </div>
      )}
    </main>
  )
}

interface ActionsProps {
  view: View
  act: Act
  canDraw: boolean
  held: boolean
  selected: Card | null
  status?: string
}

function Actions({ view, act, canDraw, held, selected, status }: ActionsProps) {
  const { can } = view
  const name = view.players.find((p) => p.id === view.turnId)?.name

  if (can.rebate)
    return (
      <>
        <p>O descarte fecha a sua mão.</p>
        <button type="button" className="primary shout" onClick={() => act({ type: 'REBATE' })}>
          Rebate!
        </button>
      </>
    )
  if (!view.you || status !== 'ACTIVE') return <p>{view.you && status === 'FOLDED' ? 'Você correu desta mão.' : 'Você está assistindo.'}</p>
  if (view.turnId !== view.you) return <p>{view.phase === 'AUCTION' ? `${name} decide a aposta.` : `Vez de ${name}.`}</p>
  if (view.phase === 'AUCTION') return <Auction key={view.round} view={view} act={act} />
  if (held) return <p>Aguarde: alguém pode pedir rebate.</p>
  if (view.step === 'DRAW')
    return (
      <>
        <p>Sua vez. Compre uma carta.</p>
        <button type="button" className="primary" disabled={!canDraw} onClick={() => act({ type: 'DRAW', from: 'pile' })}>
          Do monte
        </button>
        <button
          type="button"
          disabled={!canDraw || !can.takeDiscard}
          title={can.takeDiscard ? undefined : 'Só pode comprar do lixo se a carta fechar um jogo'}
          onClick={() => act({ type: 'DRAW', from: 'discard' })}
        >
          Do lixo{view.discardTop !== null && <span className="sr"> ({cardName(view.discardTop)})</span>}
        </button>
      </>
    )
  return (
    <>
      {can.win ? (
        <button type="button" className="primary shout" onClick={() => act({ type: 'WIN' })}>
          Bater!
        </button>
      ) : (
        <p>{selected === null ? 'Escolha uma carta para descartar.' : cardName(selected)}</p>
      )}
      <button
        type="button"
        className={can.win ? '' : 'primary'}
        disabled={selected === null}
        onClick={() => selected !== null && act({ type: 'DISCARD', card: selected })}
      >
        Descartar
      </button>
    </>
  )
}

function Auction({ view, act }: { view: View; act: Act }) {
  const { can, highestBet } = view
  const [wanted, setWanted] = useState(0)
  const to = Math.min(can.maxBet, Math.max(highestBet + 1, wanted))
  return (
    <>
      <p>
        Aposta em {highestBet}
        {can.toCall > 0 && `, faltam ${can.toCall}`}
      </p>
      <button type="button" onClick={() => act({ type: 'FOLD' })}>
        Correr
      </button>
      <button type="button" className="primary" onClick={() => act({ type: can.toCall ? 'CALL' : 'CHECK' })}>
        {can.toCall ? `Cobrir ${can.toCall}` : 'Manter'}
      </button>
      {can.raise && (
        <span className="raise">
          <button type="button" aria-label="Menos um palito" disabled={to <= highestBet + 1} onClick={() => setWanted(to - 1)}>
            −
          </button>
          <button type="button" onClick={() => act({ type: 'RAISE', to })}>
            Subir para {to}
          </button>
          <button type="button" aria-label="Mais um palito" disabled={to >= can.maxBet} onClick={() => setWanted(to + 1)}>
            +
          </button>
        </span>
      )}
    </>
  )
}

const REASON = { BATIDA: 'bateu', PIFE_DE_MAO: 'saiu com pife de mão', REBATE: 'bateu no rebate', WO: 'levou sem disputa' }

function Settlement({ view, act }: { view: View; act: Act }) {
  const { result } = view
  const champion = view.status === 'GAME_OVER' ? view.players.find((p) => p.status !== 'ELIMINATED') : null
  const winner = view.players.find((p) => p.id === result?.winnerId)
  return (
    <section className="panel settlement" aria-live="polite">
      <h2>{champion ? `${champion.name} é campeão da mesa` : `${winner?.name} ${result && REASON[result.reason]}`}</h2>
      {result && result.melds.length > 0 && (
        <div className="melds">
          {result.melds.map((meld) => (
            <div key={meld[0]}>
              {meld.map((c) => (
                <img key={c} src={cardUrl(c)} alt={cardName(c)} />
              ))}
            </div>
          ))}
        </div>
      )}
      <p>{champion ? `Terminou com ${palitos(champion.matches)}.` : result && `Recolheu ${palitos(result.amount)}.`}</p>
      {champion ? (
        view.you && (
          <button type="button" className="primary" onClick={() => act({ type: 'START' })}>
            Nova partida
          </button>
        )
      ) : (
        <div className="next">
          Próxima rodada
          <Timer view={view} />
        </div>
      )}
    </section>
  )
}
