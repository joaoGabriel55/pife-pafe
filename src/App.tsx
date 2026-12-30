import { Component, lazy, type ReactNode, Suspense, useEffect, useState } from 'react'
import type { Card } from '../shared/cards'
import { cardLabel } from '../shared/cards'
import { colorsOf, type Look } from '../shared/look'
import { type Action, BOT_LEVELS, type Place, PLACES, ROUND_LIMITS, type View } from '../shared/protocol'
import { cardUrl } from './cardArt'
import { Dresser } from './Dresser'
import { Hand } from './Hand'
import { LOCALE_NAMES, type Locale, setLocale, t, useLocale } from './i18n'
import { type Reaction, useReaction } from './reactions'
import { seating } from './seats'
import { invitedTo, savedName, useDayCycle, useGame, useMusic } from './useGame'

const Scene = lazy(() => import('./scene/Scene'))
type Act = (a: Action) => void

export function App() {
  useLocale() // trocar o idioma redesenha a partir daqui
  const game = useGame()
  const { view, act } = game
  const held = useHold(view)
  const [dayCycle, toggleDay] = useDayCycle()
  const [music, toggleMusic] = useMusic(!!view)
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
            <Scene view={view} act={act} canDraw={canDraw} dressing={dressing} dayCycle={dayCycle} place={view?.place ?? PLACES[0]} />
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
      {view && !dressing && <TopBar view={view} leave={game.leave} dayCycle={dayCycle} toggleDay={toggleDay} music={music} toggleMusic={toggleMusic} />}
      <div className="toast" role="alert">
        {game.error ? <p key={game.error.code}>{t.error[game.error.code]}</p> : !game.online && view ? <p>{t.reconnecting}</p> : null}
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
      <LocaleSelect />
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
          {t.yourName}
          <input name="nome" value={name} onChange={(e) => setName(e.target.value)} maxLength={16} autoComplete="nickname" required />
        </label>
        <label>
          {t.tableCode} <small>{t.codeHint}</small>
          <input
            name="mesa"
            className="code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            maxLength={5}
            minLength={5}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
          />
        </label>
        <button className="primary" disabled={!ready}>
          {joining ? t.joining : code ? t.joinTable : t.openTable}
        </button>
        <button type="button" onClick={dress}>{t.character}</button>
      </form>
      <Donate />
      <small className="credit">
        {t.music}: <a href="https://incompetech.com" target="_blank" rel="noreferrer">“Bossa Antigua”, Kevin MacLeod</a> (
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>)
      </small>
    </main>
  )
}

/** O botão oficial do Ko-fi, sem o script deles: ele usa document.write, que não funciona numa página já aberta. */
function Donate() {
  return (
    <a className="donate" lang="en" href="https://ko-fi.com/O5I528IC3A" target="_blank" rel="noreferrer">
      <img src="/kofi-cup.png" alt="" width={20} height={16} />
      Support me on Ko-fi
    </a>
  )
}

function LocaleSelect() {
  return (
    <select className="locale" aria-label={t.language} value={useLocale()} onChange={(e) => setLocale(e.target.value as Locale)}>
      {(Object.keys(LOCALE_NAMES) as Locale[]).map((l) => (
        <option key={l} value={l}>{LOCALE_NAMES[l]}</option>
      ))}
    </select>
  )
}

interface DayProps {
  dayCycle: boolean
  toggleDay: () => void
}

function TopBar({ view, leave, dayCycle, toggleDay, music, toggleMusic }: { view: View; leave: () => void; music: boolean; toggleMusic: () => void } & DayProps) {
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
        {copied ? t.linkCopied : <><span className="word">{t.table} </span><b>{view.code}</b></>}
      </button>
      {view.status !== 'LOBBY' && <span className="round">{t.round(view.round, view.maxRounds)}</span>}
      <span className="right">
        {view.status === 'LOBBY' && <LocaleSelect />}
        {view.status !== 'LOBBY' && !asking && (
          <button type="button" className="ghost day" aria-pressed={dayCycle} aria-label={t.dayCycle} title={dayCycle ? t.dayOn : t.dayOff} onClick={toggleDay}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M12 5a7 7 0 0 0 0 14z" fill="currentColor" />
              <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M12 1v2M12 21v2M1 12h2M4.2 4.2l1.4 1.4M4.2 19.8l1.4-1.4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        )}
        {!asking && (
          <button type="button" className="ghost day" aria-pressed={music} aria-label={t.music} title={music ? t.musicOn : t.musicOff} onClick={toggleMusic}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M3 9v6h4l5 4V5L7 9z" fill="currentColor" />
              <path d={music ? 'M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11' : 'M16 9.5l5 5M21 9.5l-5 5'} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        )}
        <button type="button" className={asking ? 'danger' : 'ghost'} onClick={() => (risky && !asking ? setAsking(true) : leave())}>
          {asking ? t.leaveConfirm : t.leave}
        </button>
      </span>
    </header>
  )
}

function Lobby({ view, act, sit, dress, dayCycle, toggleDay }: { view: View; act: Act; sit: () => void; dress: () => void } & DayProps) {
  const n = view.players.length
  const owner = !!view.you && view.players.find((p) => !p.bot)?.id === view.you
  return (
    <main className="panel lobby">
      <h2>{t.table} {view.code}</h2>
      <ol>
        {[0, 1, 2, 3].map((i) => {
          const p = view.players[i]
          return (
            <li key={i} className={p ? '' : 'empty'}>
              {p?.name ?? t.freeSeat}
              {p && p.id === view.you && <small> {t.you}</small>}
              {p?.bot && <small> bot, {t.botLevel[p.bot].toLowerCase()}</small>}
              {p?.bot && owner && (
                <button type="button" className="remove" aria-label={t.removeBot(p.name)} onClick={() => act({ type: 'REMOVE_BOT', id: p.id })}>×</button>
              )}
            </li>
          )
        })}
      </ol>
      {owner && n < 4 && (
        <div className="bots" role="group" aria-label={t.addBot}>
          <span>{t.addBot}</span>
          {BOT_LEVELS.map((level) => (
            <button key={level} type="button" onClick={() => act({ type: 'ADD_BOT', level })}>{t.botLevel[level]}</button>
          ))}
        </div>
      )}
      {view.you ? (
        <button type="button" className="primary" disabled={n < 2} onClick={() => act({ type: 'START' })}>
          {n < 2 ? t.waiting : t.start(n)}
        </button>
      ) : (
        <button type="button" className="primary" disabled={n >= 4} onClick={sit}>
          {n >= 4 ? t.tableFull : t.sit}
        </button>
      )}
      {view.you && <button type="button" onClick={dress}>{t.changeCharacter}</button>}
      <label className="check">
        <input type="checkbox" checked={dayCycle} onChange={toggleDay} />
        {t.dayOption}
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={view.canSitOut}
          disabled={!owner}
          onChange={(e) => act({ type: 'SIT_OUT', on: e.target.checked })}
        />
        {t.sitOutOption}
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={view.untimed}
          disabled={!owner}
          onChange={(e) => act({ type: 'UNTIMED', on: e.target.checked })}
        />
        {t.untimedOption}
      </label>
      <label className="check">
        {t.placeOption}
        <select
          className="locale"
          value={view.place}
          disabled={!owner}
          onChange={(e) => act({ type: 'PLACE', place: e.target.value as Place })}
        >
          {PLACES.map((p) => (
            <option key={p} value={p}>{t.placeName[p]}</option>
          ))}
        </select>
      </label>
      <label className="check">
        {t.roundsOption}
        <select
          className="locale"
          value={view.maxRounds}
          disabled={!owner}
          onChange={(e) => act({ type: 'MAX_ROUNDS', rounds: Number(e.target.value) })}
        >
          {ROUND_LIMITS.map((n) => (
            <option key={n} value={n}>{n || t.noLimit}</option>
          ))}
        </select>
      </label>
      <p>{t.shareHint(view.code)}</p>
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

function Board({ view, act, canDraw, held }: { view: View; act: Act; canDraw: boolean; held: boolean }) {
  const [picked, setPicked] = useState<Card | null>(null)
  const selected = picked !== null && view.hand.includes(picked) ? picked : null
  const me = view.players.find((p) => p.id === view.you)
  const over = view.phase === 'SETTLEMENT' || view.status === 'GAME_OVER'
  const reaction = useReaction(view)

  return (
    <main className="board">
      {seating(view).map(({ player, slot }) => {
        const said = view.event?.playerId === player.id && t.event[view.event.kind]?.(view.event.amount)
        return (
          <section
            key={player.id}
            id={slot ? `at-seat-${slot}` : undefined}
            className={`plate slot-${slot} ${player.status.toLowerCase()}${view.turnId === player.id ? ' turn' : ''}`}
            aria-label={player.name}
          >
            <div>
              <b>{player.name}</b>
              {view.dealerId === player.id && <abbr title={t.dealer}>D</abbr>}
            </div>
            <span className="sticks">{t.sticks(player.matches)}</span>
            {player.status === 'FOLDED' && <em>{t.folded}</em>}
            {player.status === 'ELIMINATED' && <em>{t.out}</em>}
            {player.status === 'ACTIVE' && said && <em key={view.v}>{said}</em>}
            {view.turnId === player.id && <Timer view={view} />}
            {reaction?.playerId === player.id && (slot !== 0 || over) && <Bubble reaction={reaction} />}
          </section>
        )
      })}
      {!over && (
        <>
          <span id="at-pot" className="tag pot">{t.pot} {view.pot}</span>
          {view.phase !== 'AUCTION' && (
            <>
              <span id="at-pile" className="tag">{t.pile} {view.drawCount}</span>
              <span id="at-discard" className="tag">{t.discardPile}{view.discardTop !== null && ` ${cardLabel(view.discardTop)}`}</span>
            </>
          )}
        </>
      )}

      {over ? (
        <Settlement view={view} act={act} />
      ) : (
        <div className="bottom">
          {reaction && reaction.playerId === view.you && <Bubble reaction={reaction} />}
          <div className="actions" aria-live="polite">
            <Actions view={view} act={act} canDraw={canDraw} held={held} selected={selected} status={me?.status} />
          </div>
          {me && view.hand.length > 0 && <Hand cards={view.hand} drawn={view.drawn} selected={selected} skin={colorsOf('skin', me.look)[0]} onSelect={setPicked} />}
        </div>
      )}
    </main>
  )
}

function Bubble({ reaction: { mood, v } }: { reaction: Reaction }) {
  const lines = t.reactions[mood]
  // a versão da mesa escolhe a frase, para todos lerem a mesma
  return <q key={v} className="bubble">{lines[v % lines.length]}</q>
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
  const name = view.players.find((p) => p.id === view.turnId)?.name ?? ''

  if (can.rebate)
    return (
      <>
        <p>{t.rebateReady}</p>
        <button type="button" className="primary shout" onClick={() => act({ type: 'REBATE' })}>
          {t.rebate}
        </button>
      </>
    )
  if (!view.you || status !== 'ACTIVE') return <p>{view.you && status === 'FOLDED' ? t.youFolded : t.watching}</p>
  if (view.turnId !== view.you) return <p>{view.phase === 'AUCTION' ? t.deciding(name) : t.turnOf(name)}</p>
  if (view.phase === 'AUCTION') return <Auction key={view.round} view={view} act={act} />
  if (held) return <p>{t.hold}</p>
  if (view.step === 'DRAW')
    return (
      <>
        <p>{t.yourTurn}</p>
        <button type="button" className="primary" disabled={!canDraw} onClick={() => act({ type: 'DRAW', from: 'pile' })}>
          {t.fromPile}
        </button>
        <button
          type="button"
          disabled={!canDraw || !can.takeDiscard}
          onClick={() => act({ type: 'DRAW', from: 'discard' })}
        >
          {t.fromDiscard}{view.discardTop !== null && <span className="sr"> ({t.card(view.discardTop)})</span>}
        </button>
      </>
    )
  return (
    <>
      {can.win ? (
        <button type="button" className="primary shout" onClick={() => act({ type: 'WIN' })}>
          {t.win}
        </button>
      ) : (
        <p>{selected === null ? t.chooseDiscard : t.card(selected)}</p>
      )}
      <button
        type="button"
        className={can.win ? '' : 'primary'}
        disabled={selected === null}
        onClick={() => selected !== null && act({ type: 'DISCARD', card: selected })}
      >
        {t.discard}
      </button>
    </>
  )
}

function Auction({ view, act }: { view: View; act: Act }) {
  const { can, stake } = view
  const [wanted, setWanted] = useState(1)
  const amount = Math.min(can.maxBet, wanted)
  if (!can.openBet)
    return (
      <>
        <p>{t.bet(stake)}</p>
        <button type="button" onClick={() => act({ type: 'FOLD' })}>
          {t.fold}
        </button>
        <button type="button" className="primary" onClick={() => act({ type: 'CALL' })}>
          {t.call(can.toCall)}
        </button>
      </>
    )
  return (
    <>
      <p>{t.setBet}</p>
      <span className="raise">
        <button type="button" aria-label={t.less} disabled={amount <= 1} onClick={() => setWanted(amount - 1)}>
          −
        </button>
        <button type="button" className="primary" onClick={() => act({ type: 'BET', amount })}>
          {t.place(amount)}
        </button>
        <button type="button" aria-label={t.more} disabled={amount >= can.maxBet} onClick={() => setWanted(amount + 1)}>
          +
        </button>
      </span>
    </>
  )
}

function Settlement({ view, act }: { view: View; act: Act }) {
  const { result } = view
  const champion = view.status === 'GAME_OVER' ? view.players.reduce((a, b) => (b.matches > a.matches ? b : a)) : null
  const winner = view.players.find((p) => p.id === result?.winnerId)
  return (
    <section className="panel settlement" aria-live="polite">
      <h2>{champion ? t.champion(champion.name) : result && winner && t.won[result.reason](winner.name)}</h2>
      {result && result.melds.length > 0 && (
        <div className="melds">
          {result.melds.map((meld) => (
            <div key={meld[0]}>
              {meld.map((c) => (
                <img key={c} src={cardUrl(c)} alt={t.card(c)} />
              ))}
            </div>
          ))}
        </div>
      )}
      <p>{champion ? t.finishedWith(t.sticks(champion.matches)) : result && t.collected(t.sticks(result.amount))}</p>
      {champion ? (
        view.you && (
          <button type="button" className="primary" onClick={() => act({ type: 'START' })}>
            {t.newGame}
          </button>
        )
      ) : (
        <div className="next">
          {t.nextRound}
          <Timer view={view} />
        </div>
      )}
      {champion && <Donate />}
    </section>
  )
}
