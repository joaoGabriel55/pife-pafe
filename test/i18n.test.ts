import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LOOK_KEYS, LOOKS } from '../shared/look.js'
import { LOCALES, pickLocale } from '../src/i18n.js'

test('idiomas: escolhe o primeiro que existe e cobre todas as opções do personagem', () => {
  assert.equal(pickLocale([null, 'fr-FR', 'es-AR', 'pt-BR']), 'es')
  assert.equal(pickLocale(['pt', 'en-US']), 'pt')
  assert.equal(pickLocale([null, 'toString', 'de']), 'en')
  for (const t of Object.values(LOCALES)) for (const k of LOOK_KEYS) assert.equal(t.look[k].length, LOOKS[k].length + 1, `${t.tag} ${k}`)
})
