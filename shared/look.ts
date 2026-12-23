interface Option {
  label: string
  /** Primeira cor = principal; as outras são detalhes (flores da camisa). */
  colors?: string[]
}

/** Tudo que dá para mudar no personagem. A opção 0 de cada item forma o modelo base, o Seu Zeca. */
export const LOOKS = {
  skin: [
    { label: 'Bronzeada', colors: ['#dc9a6c'] },
    { label: 'Clara', colors: ['#f0bd97'] },
    { label: 'Morena', colors: ['#c07f54'] },
    { label: 'Parda', colors: ['#9c6240'] },
    { label: 'Negra', colors: ['#784a30'] },
    { label: 'Retinta', colors: ['#54321f'] },
  ],
  hair: [{ label: 'Penteado' }, { label: 'Só dos lados' }, { label: 'Crespo' }, { label: 'Coque' }, { label: 'Chanel' }, { label: 'Careca' }],
  hairColor: [
    { label: 'Branco', colors: ['#f4f1ec'] },
    { label: 'Grisalho', colors: ['#a9a6a8'] },
    { label: 'Preto', colors: ['#3a3134'] },
    { label: 'Castanho', colors: ['#7a4a2c'] },
    { label: 'Ruivo', colors: ['#c4622d'] },
  ],
  face: [{ label: 'Lisa' }, { label: 'Bigode' }, { label: 'Barba' }],
  shirt: [
    { label: 'Creme', colors: ['#ece7cb', '#e2605a', '#f0a25c', '#6fa287'] },
    { label: 'Turquesa', colors: ['#1fa3a0', '#ffb52e', '#fff0c9', '#0c6d74'] },
    { label: 'Coral', colors: ['#ef7d5d', '#ffeede', '#ffd08a', '#c9503a'] },
    { label: 'Marinho', colors: ['#2f5d9e', '#fff3d6', '#ffcf5a', '#1e3f74'] },
    { label: 'Mata', colors: ['#1f8a5b', '#ff7a59', '#ffc145', '#0f5f43'] },
    { label: 'Amarela', colors: ['#ffc94d', '#e8553f', '#fff6df', '#2f8f6b'] },
  ],
  glasses: [{ label: 'Nenhum' }, { label: 'De grau' }, { label: 'Escuros' }],
  hat: [{ label: 'Nenhum' }, { label: 'De palha' }, { label: 'Boné' }],
  jewel: [{ label: 'Nenhuma' }, { label: 'Colar e brincos' }],
} satisfies Record<string, Option[]>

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
