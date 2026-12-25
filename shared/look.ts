interface Option {
  /** Primeira cor = principal; as outras são detalhes (flores da camisa). */
  colors?: string[]
}

/** Opções sem cor; os nomes ficam em `src/i18n.ts`. */
const shapes = (n: number) => Array.from({ length: n }, (): Option => ({}))

/** Tudo que dá para mudar no personagem. A opção 0 de cada item forma o modelo base, o Seu Zeca. */
export const LOOKS = {
  /** Homem ou mulher. */
  body: shapes(2),
  skin: [
    { colors: ['#dc9a6c'] },
    { colors: ['#f0bd97'] },
    { colors: ['#c07f54'] },
    { colors: ['#9c6240'] },
    { colors: ['#784a30'] },
    { colors: ['#54321f'] },
  ],
  hair: shapes(6),
  hairColor: [
    { colors: ['#f4f1ec'] },
    { colors: ['#a9a6a8'] },
    { colors: ['#3a3134'] },
    { colors: ['#7a4a2c'] },
    { colors: ['#c4622d'] },
  ],
  face: shapes(3),
  /** Só para mulher: camisa e bermuda, blusa e saia, vestido curto, vestido longo. */
  outfit: shapes(4),
  /** Estampa da camisa ou do vestido. */
  shirt: [
    { colors: ['#ece7cb', '#e2605a', '#f0a25c', '#6fa287'] },
    { colors: ['#1fa3a0', '#ffb52e', '#fff0c9', '#0c6d74'] },
    { colors: ['#ef7d5d', '#ffeede', '#ffd08a', '#c9503a'] },
    { colors: ['#2f5d9e', '#fff3d6', '#ffcf5a', '#1e3f74'] },
    { colors: ['#1f8a5b', '#ff7a59', '#ffc145', '#0f5f43'] },
    { colors: ['#ffc94d', '#e8553f', '#fff6df', '#2f8f6b'] },
  ],
  glasses: shapes(3),
  hat: shapes(3),
  jewel: shapes(2),
} satisfies Record<string, Option[]>


/** Mesas salvas antes desta opção não têm `body`: contam como homem. */
export const isWoman = (look: Look) => look.body === 1
/** Itens que fazem efeito no personagem escolhido. */
export const keysFor = (look: Look) => LOOK_KEYS.filter((k) => k !== (isWoman(look) ? 'face' : 'outfit'))

export type LookKey = keyof typeof LOOKS
export type Look = Record<LookKey, number>
export const LOOK_KEYS = Object.keys(LOOKS) as LookKey[]
export const optionsOf = (key: LookKey): Option[] => LOOKS[key]
export const colorsOf = (key: 'skin' | 'hairColor' | 'shirt', look: Look) => LOOKS[key][look[key]].colors

/** Aceita só índices que existem; o resto vira o modelo base. */
export function cleanLook(raw: unknown): Look {
  const from = (raw ?? {}) as Record<string, unknown>
  return Object.fromEntries(LOOK_KEYS.map((k) => [k, Number.isInteger(from[k]) && LOOKS[k][from[k] as number] ? from[k] : 0])) as Look
}

export const randomLook = () => cleanLook(Object.fromEntries(LOOK_KEYS.map((k) => [k, Math.floor(Math.random() * LOOKS[k].length)])))
