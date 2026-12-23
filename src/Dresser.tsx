import { LOOK_KEYS, type Look, type LookKey, optionsOf, randomLook } from '../shared/look'

const TITLE: Record<LookKey, string> = {
  skin: 'Pele', hair: 'Cabelo', hairColor: 'Cor do cabelo', face: 'Rosto', shirt: 'Camisa', glasses: 'Óculos', hat: 'Chapéu', jewel: 'Joias',
}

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
      <h2>Seu personagem</h2>
      <div className="options">
        {LOOK_KEYS.map((key) => (
          <fieldset key={key}>
            <legend>{TITLE[key]}</legend>
            {optionsOf(key).map(({ label, colors }, i) => (
              <label key={label} className={colors ? 'swatch' : 'chip'} title={colors && label}>
                <input type="radio" name={key} checked={look[key] === i} onChange={() => change({ ...look, [key]: i })} />
                {colors ? (
                  <>
                    <i style={{ background: colors[1] ? `radial-gradient(circle, ${colors[2]} 18%, ${colors[1]} 20% 44%, ${colors[0]} 46%)` : colors[0] }} />
                    <span className="sr">{label}</span>
                  </>
                ) : (
                  <span>{label}</span>
                )}
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <div className="row">
        <button className="primary">Pronto</button>
        <button type="button" onClick={() => change(randomLook())}>Sortear</button>
        <button type="button" className="ghost" onClick={cancel}>Cancelar</button>
      </div>
    </form>
  )
}
