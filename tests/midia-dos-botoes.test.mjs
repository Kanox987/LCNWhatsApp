import assert from 'node:assert/strict'
import * as m from '../src/engine/midiaDosBotoes.js'

m.guardar('chat1', { token: 'tok-1', mediaKind: 'image' })
assert.deepEqual(m.buscar('chat1'), { token: 'tok-1', kind: 'media', mediaKind: 'image' })
assert.equal(m.buscar('chat2'), undefined)
m.guardar('chat1', { token: 'tok-2' })
assert.deepEqual(m.buscar('chat1'), { token: 'tok-2', kind: 'media' })
m.guardar('chat3', {})
assert.equal(m.buscar('chat3'), undefined)
m._reiniciarParaTeste()
assert.equal(m.buscar('chat1'), undefined)
console.log('ok midia-dos-botoes')
