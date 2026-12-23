import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apply, join, newGame, viewFor } from '../server/engine.js'
import { reactionTo } from '../src/reactions.js'

test('balões: todos veem a mesma fala, e a da mão é sorteada sem olhar as cartas', () => {
  const g = newGame('ABCDE')
  for (const p of ['a', 'b', 'c']) join(g, p, p)
  apply(g, 'a', { type: 'START' }, 0)
  const seen = (token: string) => reactionTo(viewFor(g, token, 0))

  const drawn = new Set<string>()
  for (g.v = 1; g.v <= 200; g.v++) {
    const said = seen('a')!
    assert.deepEqual(seen('b'), said)
    assert.deepEqual(seen('intruso'), said) // quem assiste não tem mão: a fala não depende dela
    drawn.add(said.playerId + said.mood)
  }
  assert.equal(drawn.size, 6) // os três jogadores, com as duas falas

  const opener = g.players[g.turn!]
  apply(g, opener.token, { type: 'BET', amount: 5 }, 0)
  for (const token of ['a', 'b', 'intruso']) assert.deepEqual(seen(token), { playerId: opener.id, mood: 'hype', v: g.v })
  g.event!.amount = 4
  assert.equal(seen('a'), null)
})
