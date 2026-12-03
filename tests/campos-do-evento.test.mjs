import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { montarReferencia } from '../src/lcn/referencia.js'
import * as prosa from '../src/web/public/logic/acoes.js'
import { CAMPOS_DO_EVENTO } from '../src/lcn/campos-do-evento.js'
import { campoDoEvento } from '../src/web/public/logic/campos-do-evento.js'
import { ajudaNaPosicao } from '../src/web/public/logic/ajuda-ao-passar.js'

const referencia = montarReferencia({ prosa })
const ajuda = (texto, trecho, deslocamento = 1) =>
  ajudaNaPosicao({ texto, linha: 1, coluna: texto.indexOf(trecho) + deslocamento, referencia })

test('a referência carrega o catálogo de campos', () => {
  assert.equal(referencia.campos, CAMPOS_DO_EVENTO)
  assert.ok(referencia.campos.every((c) => c.caminho && c.tipo && c.ajuda))
})

test('curingas casam um pedaço; resultado.dados casa em qualquer profundidade', () => {
  const c = referencia.campos
  assert.equal(campoDoEvento(c, 'var.sender.pontos').caminho, 'var.<escopo>.<nome>')
  assert.equal(campoDoEvento(c, 'resultado.dados.itens.0.nome').caminho, 'resultado.dados.<campo>')
  assert.equal(campoDoEvento(c, 'sender.lists.vip').caminho, 'sender.lists.<nome>')
  assert.equal(campoDoEvento(c, 'quoted.channelId').caminho, 'quoted.channelId')
  assert.equal(campoDoEvento(c, 'group.participants.0.id').caminho, 'group.participants.<n>.id')
  assert.equal(campoDoEvento(c, 'group.action').caminho, 'group.action')
  assert.equal(campoDoEvento(c, 'inexistente.x'), null)
})

test('hover no caminho de uma condição explica o campo, não só o "se"', () => {
  const t = 'se evento quoted.channelId contém ""'
  const a = ajuda(t, 'quoted.channelId')
  assert.equal(a.titulo, 'quoted.channelId')
  assert.equal(a.podeFaltar, true)
  assert.ok(a.texto.includes('canal'))
})

test('hover no operador, na origem e no valor', () => {
  const t = 'se evento message.text começa com "/x"'
  assert.equal(ajuda(t, 'começa').rotulo, 'operador de comparação')
  assert.equal(ajuda(t, 'com "/x"').titulo, 'começa com')
  assert.equal(ajuda(t, 'evento').titulo, 'evento')
  assert.equal(ajuda(t, '"/x"').rotulo, 'valor comparado')
  assert.equal(ajuda(t, 'se').titulo, 'se', 'a palavra se continua explicando a condição')
})

test('hover em {{…}} dentro do texto de uma ação', () => {
  const t = '  responde "oi {{sender.name}}, {{resultado.dados.titulo}}"'
  assert.equal(ajuda(t, 'sender.name').titulo, 'sender.name')
  assert.equal(ajuda(t, 'resultado.dados.titulo').titulo, 'resultado.dados.titulo')
  assert.equal(ajuda(t, 'oi ', 1).titulo, 'responde', 'fora das chaves vale a ajuda da ação')
  assert.equal(ajuda('  responde "{{nada.disso}}"', 'nada').rotulo, 'dado desconhecido')
})

// Deriva: toda chave que o motor põe no contexto de interpolação precisa estar
// no catálogo. O teste lê o código-fonte do motor, de propósito: uma chave
// nova lá sem explicação aqui é exatamente o buraco que esta lista fecha.
test('os namespaces do contexto do motor estão todos no catálogo', () => {
  const fonte = readFileSync(new URL('../src/engine/server/evaluator.js', import.meta.url), 'utf8')
  const bloco = fonte.slice(fonte.indexOf('const contexto = {\n    // A chamada externa'), fonte.indexOf('var: carregarVariaveis(db, evento)') + 60)
  const namespaces = ['group', 'sender', 'chat', 'target', 'quoted', 'media', 'bot', 'now', 'var', 'argumentos']
  for (const ns of namespaces) {
    assert.ok(new RegExp(`\\b${ns}\\b`).test(bloco), `${ns} sumiu do contexto do motor — atualize o catálogo`)
    assert.ok(referencia.campos.some((c) => c.caminho === ns || c.caminho.startsWith(`${ns}.`)), `${ns} sem entrada no catálogo`)
  }
})
