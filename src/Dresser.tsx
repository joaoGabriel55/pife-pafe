import { keysFor, type Look, optionsOf, randomLook } from '../shared/look'
import { t } from './i18n'

/** Monta o personagem; a cena mostra o resultado ao lado. */
export function Dresser({ look, change, save, cancel }: { look: Look; change: (l: Look) => void; save: () => void; cancel: () => void }) {
  return (
    <form
      className="panel dresser"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <h2>{t.yourCharacter}</h2>
      <div className="options">
        {keysFor(look).map((key) => (
          <fieldset key={key}>
            <legend>{t.look[key][0]}</legend>
            {optionsOf(key).map(({ colors }, i) => {
              const label = t.look[key][i + 1]
              return (
                <label key={i} className={colors ? 'swatch' : 'chip'} title={colors && label}>
                  <input type="radio" name={key} checked={look[key] === i} onChange={() => change({ ...look, [key]: i })} />
                  {colors && <i style={{ background: colors[1] ? `radial-gradient(circle, ${colors[2]} 18%, ${colors[1]} 20% 44%, ${colors[0]} 46%)` : colors[0] }} />}
                  <span className={colors && 'sr'}>{label}</span>
                </label>
              )
            })}
          </fieldset>
        ))}
      </div>
      <div className="row">
        <button className="primary">{t.done}</button>
        <button type="button" onClick={() => change(randomLook())}>{t.shuffle}</button>
        <button type="button" className="ghost" onClick={cancel}>{t.cancel}</button>
      </div>
    </form>
  )
}
