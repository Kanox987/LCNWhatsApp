// Prefixo dos comandos trocável por conversa, gravado em arquivo do acervo.
//
// Pedido do dono: "mudar o prefixo sem ter que reestruturar os comandos,
// inclusive só em um local, como grupos específicos ou no pv de clientes".
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { _usarPastaParaTeste, gravarNoCaminho, guardar, reescrever, textoDeConfig } from '../src/mediaLibrary.js'
import { abrirBanco } from '../src/engine/server/db.js'
import { avaliarEvento } from '../src/engine/server/evaluator.js'
import { prefixoDe } from '../src/engine/server/prefixo.js'
import { compilar } from '../src/lcn/compilar.js'
import { descompilar } from '../src/lcn/descompilar.js'

let falhas = 0
const check = (nome, ok, extra) => { if (!ok) falhas++; console.log(`${ok ? '✅' : '❌'} ${nome}${extra ? ` (${extra})` : ''}`) }

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'lcn-prefixo-'))
_usarPastaParaTeste(pasta)

const GRUPO = '120363000000000099@g.us'
const OUTRO = '120363000000000077@g.us'
const PESSOA = '5511900000555@s.whatsapp.net'
const chatDe = (id) => ({ id, kind: id.endsWith('@g.us') ? 'group' : 'direct' })

// ---- linguagem ----
const fonte = [
  'automação', '  nome: Tocar', '  tipo: comando', '  dispara com: /play, /p',
  '  pool: p1', '  acessa: texto', '  casa: exato ou com argumentos', '  quem: qualquer um',
  '', '  responde "[{{message.args}}] {{bot.prefixo}}"'
].join('\n')
const doc = compilar(fonte)
check('sem a linha, o documento não ganha o campo', doc.flow.nodes[0].config.prefix === undefined)
check('"o da conversa" também não grava nada',
  compilar(fonte.replace('  pool: p1', '  prefixo: o da conversa\n  pool: p1')).flow.nodes[0].config.prefix === undefined)
const duplo = compilar(fonte.replace('  pool: p1', '  prefixo: o da conversa ou como escrito\n  pool: p1'))
check('"ou como escrito" grava o modo', duplo.flow.nodes[0].config.prefix === 'both')
check('a ida e volta fecha', isDeepStrictEqual(compilar(descompilar(duplo)).flow, duplo.flow))

// ---- motor ----
const db = abrirBanco(':memory:')
const agora = new Date().toISOString()
db.prepare('INSERT INTO pools (id, label, created_at, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'Pool', agora, agora)
for (const g of [GRUPO, OUTRO]) {
  db.prepare('INSERT OR REPLACE INTO entity_attributes (scope_kind, scope_id, key, value_json, updated_at) VALUES (?,?,?,?,?)')
    .run('group', g, 'grupo_ativo', '"sim"', agora)
}
function publicar (id, trigger) {
  const documento = {
    schemaVersion: 1, id, revision: 1, name: id, enabled: true,
    scope: { include: [GRUPO, OUTRO].map((g) => ({ kind: 'group', id: g })), exclude: [] },
    inputPolicy: { acceptedMessageKinds: ['text'], historyPolicy: 'live_only' },
    responder: { strategy: 'weighted_rendezvous', poolId: 'p1' },
    flow: {
      nodes: [
        { id: 'g', type: 'trigger.command', config: trigger },
        { id: 'r', type: 'action.whatsapp.reply', config: { text: `${id}:{{message.args}}:{{bot.prefixo}}` } }
      ],
      edges: [{ from: 'g', to: 'r', on: 'matched' }]
    }
  }
  db.prepare('INSERT INTO automations (id, schema_version, enabled, deployment_mode, created_at, updated_at) VALUES (?, 1, 1, ?, ?, ?)').run(id, 'live', agora, agora)
  const rev = db.prepare('INSERT INTO automation_revisions (automation_id, revision, status, doc_json, created_at) VALUES (?, 1, ?, ?, ?)').run(id, 'active', JSON.stringify(documento), agora)
  for (const g of [GRUPO, OUTRO]) {
    db.prepare('INSERT INTO automation_scopes (automation_revision_id, direction, kind, ref_id) VALUES (?, ?, ?, ?)').run(rev.lastInsertRowid, 'include', 'group', g)
  }
  db.prepare('UPDATE automations SET active_revision_id = ? WHERE id = ?').run(rev.lastInsertRowid, id)
}
publicar('play', { command: '/play', aliases: ['/p'], match: 'exact_or_args', allowFrom: 'any' })
publicar('troca', { command: '/trocar', match: 'exact_or_args', allowFrom: 'any', prefix: 'both' })

let n = 0
// O que o bot respondeu a esta mensagem, ou "" quando nada casou.
const dizer = (texto, chat) => {
  const r = avaliarEvento(db, {
    provider: 'zapo', accountId: 'conta', eventId: `conta:${chat}:${PESSOA}:a${++n}`,
    occurredAt: agora, replay: false,
    chat: chatDe(chat),
    sender: { id: PESSOA, authoredBySelf: false, authoredByBot: false, name: 'Quem', isAdmin: true },
    message: { kind: 'text', text: texto },
    providerRef: { provider: 'zapo', id: `a${n}`, remoteJid: chat }
  })
  return (r.results || []).filter((x) => x.status === 'matched_live')
    .map((x) => x.commands?.[0]?.payload?.text).join(' | ')
}
const respondeu = (saida, esperado) => saida === esperado

// Sem arquivo nenhum: exatamente como antes.
check('sem arquivo, "/play" responde', respondeu(dizer('/play musica', GRUPO), 'play:musica:/'))
check('sem arquivo, "!play" não responde', !dizer('!play musica', GRUPO).includes('play:musica'))

const grava = (nome, folder, texto) => guardar(Buffer.from(texto), { mimetype: 'text/plain', name: nome, folder })

await grava('prefixo.txt', 'config', '!\n')
check('geral: "!play" responde e entrega o prefixo', respondeu(dizer('!play musica', GRUPO), 'play:musica:!'))
check('geral: o atalho acompanha', respondeu(dizer('!p musica', GRUPO), 'play:musica:!'))
check('geral: "/play" deixa de responder', !dizer('/play musica', GRUPO).includes('play:musica'))
check('"como escrito" continua aceitando "/"', respondeu(dizer('/trocar #', GRUPO), 'troca:#:!'))
check('e também o prefixo da conversa', respondeu(dizer('!trocar #', GRUPO), 'troca:#:!'))

await grava('prefixo-privado.txt', 'config', '.')
check('privado vence o geral', prefixoDe(chatDe(PESSOA)) === '.')
check('grupo segue o geral', prefixoDe(chatDe(GRUPO)) === '!')
const doGrupo = await grava('120363000000000099.txt', 'config/prefixo', '#')
check('a conversa vence o tipo', prefixoDe(chatDe(GRUPO)) === '#')
check('outro grupo não é afetado', prefixoDe(chatDe(OUTRO)) === '!')
check('no grupo escolhido, "#play" responde', respondeu(dizer('#play x', GRUPO), 'play:x:#'))
check('no outro, "#play" não responde', !dizer('#play x', OUTRO).includes('play:x'))

await reescrever(doGrupo.id, Buffer.from('com espaço'))
check('valor com espaço é ignorado', prefixoDe(chatDe(GRUPO)) === '!', prefixoDe(chatDe(GRUPO)))
await reescrever(doGrupo.id, Buffer.from('/'))
check('dá para voltar um grupo ao "/"', prefixoDe(chatDe(GRUPO)) === '/')

await grava('prefixo.txt', 'qualquer', '$')
check('só a pasta config vale', textoDeConfig('config/prefixo.txt').trim() === '!' && prefixoDe(chatDe(OUTRO)) === '!')

// ---- gravar mesmo que não exista (o comando que troca o prefixo) ----
const fonteTroca = [
  'automação', '  nome: Prefixo aqui', '  tipo: comando', '  dispara com: /prefixoaqui', '  pool: p1',
  '  acessa: texto', '  casa: exato ou com argumentos', '  prefixo: o da conversa ou como escrito', '  quem: qualquer um',
  '', '  sobrescreve no acervo "config/prefixo/{{chat.number}}.txt"', '    conteúdo: "{{message.args}}"', '    cria se faltar: sim'
].join('\n')
const docTroca = compilar(fonteTroca)
check('"cria se faltar" compila', docTroca.flow.nodes[1].config.createIfMissing === true, JSON.stringify(docTroca.flow.nodes[1].config))
check('e volta igual', isDeepStrictEqual(compilar(descompilar(docTroca)).flow, docTroca.flow))

const novo = gravarNoCaminho('config/prefixo/5522.txt', Buffer.from('%'))
const deNovo = gravarNoCaminho('config/prefixo/5522.txt', Buffer.from('&'))
check('cria na primeira e mantém o id depois', novo.id === deNovo.id && textoDeConfig('config/prefixo/5522.txt') === '&')
await grava('5533.txt', 'outra', 'nao mexer')
const exato = gravarNoCaminho('config/prefixo/5533', Buffer.from('?'))
check('não sobrescreve arquivo de mesmo nome em outra pasta', exato.path === 'config/prefixo/5533.txt', exato.path)

// ---- o resto do caminho: menu, botões, regra de link, arquivo gravado ----
fs.mkdirSync(pasta, { recursive: true })
db.prepare('INSERT OR REPLACE INTO entity_attributes (scope_kind, scope_id, key, value_json, updated_at) VALUES (?,?,?,?,?)')
  .run('group', GRUPO, 'grupo_ativo', '"sim"', agora)
await grava('120363000000000099.txt', 'config/prefixo', '!')

function montar (id, gatilho, no, extras = {}) {
  const documento = {
    schemaVersion: 1, id, revision: 1, name: id, enabled: true,
    ...(extras.display ? { display: extras.display } : {}),
    scope: { include: [{ kind: 'everywhere' }], exclude: [] },
    inputPolicy: { acceptedMessageKinds: ['text'], historyPolicy: 'live_only' },
    responder: { strategy: 'weighted_rendezvous', poolId: 'p1' },
    flow: {
      nodes: [{ id: 'g', ...gatilho }, { id: 'r', ...no }],
      edges: [{ from: 'g', to: 'r', on: 'matched' }]
    }
  }
  db.prepare('INSERT INTO automations (id, schema_version, enabled, deployment_mode, created_at, updated_at) VALUES (?, 1, 1, ?, ?, ?)').run(id, 'live', agora, agora)
  const rev = db.prepare('INSERT INTO automation_revisions (automation_id, revision, status, doc_json, created_at) VALUES (?, 1, ?, ?, ?)').run(id, 'active', JSON.stringify(documento), agora)
  db.prepare('INSERT INTO automation_scopes (automation_revision_id, direction, kind, ref_id) VALUES (?, ?, ?, ?)').run(rev.lastInsertRowid, 'include', 'everywhere', '*')
  db.prepare('UPDATE automations SET active_revision_id = ? WHERE id = ?').run(rev.lastInsertRowid, id)
}
const comando = (command, extra = {}) => ({ type: 'trigger.command', config: { command, match: 'exact_or_args', allowFrom: 'any', ...extra } })
const emitidos = (texto, chat, kind) => {
  const r = avaliarEvento(db, {
    provider: 'zapo', accountId: 'conta', eventId: `conta:${chat}:${PESSOA}:b${++n}`,
    occurredAt: agora, replay: false,
    chat: { id: chat, kind: kind || chatDe(chat).kind },
    sender: { id: PESSOA, authoredBySelf: false, authoredByBot: false, name: 'Quem', isAdmin: true },
    message: { kind: 'text', text: texto },
    providerRef: { provider: 'zapo', id: `b${n}`, remoteJid: chat }
  })
  return (r.results || []).filter((x) => x.status === 'matched_live')
    .flatMap((x) => (x.commands || []).map((c) => ({ de: x.automationId, ...c })))
}

montar('baixar', comando('/dow'), { type: 'action.whatsapp.reply', config: { text: 'baixando' } },
  { display: { family: 'mídia', menuExample: '/dow https://…' } })
montar('link', { type: 'trigger.message', config: { containsLink: true, allowFrom: 'any' } },
  { type: 'action.whatsapp.reply', config: { text: 'link' } })
const doLink = emitidos('!dow https://youtu.be/abc', GRUPO)
check('comando com prefixo cala a regra de link', doLink.map((c) => c.de).join() === 'baixar', doLink.map((c) => c.de).join())
const semPrefixo = emitidos('/dow https://youtu.be/abc', GRUPO)
check('com "/" ali vira só uma mensagem com link', semPrefixo.map((c) => c.de).join() === 'link', semPrefixo.map((c) => c.de).join())

montar('lista', comando('/menu'), { type: 'action.menu.render', config: {} })
const menu = emitidos('!menu', GRUPO)[0]?.payload?.text || ''
check('o menu mostra o prefixo daqui', menu.includes('!dow') && menu.includes('Ex.: !dow https://…') && !menu.includes('/dow https'), JSON.stringify(menu))

montar('botoes', comando('/botoes'), {
  type: 'action.whatsapp.buttons',
  config: { text: 'escolha', buttons: [{ text: 'Baixar', command: '/dow' }, { text: 'Literal', command: '+x' }] }
})
const ids = (emitidos('!botoes', GRUPO)[0]?.payload?.buttons || []).map((b) => b.id).join()
check('o toque no botão volta com o prefixo daqui', ids === '!dow,+x', ids)

montar('cards', comando('/cards'), {
  type: 'action.whatsapp.carousel',
  config: { cards: [{ title: 'um', buttonText: 'ir', buttonCommand: '/dow' }], buttonCommand: '/menu' }
})
const carrossel = emitidos('!cards', GRUPO)[0]?.payload
check('o carrossel também', carrossel?.cards?.[0]?.buttonCommand === '!dow' && carrossel?.buttonCommand === '!menu', JSON.stringify(carrossel))

// O comando que troca o prefixo grava o arquivo que o motor vai ler.
montar('trocaaqui', docTroca.flow.nodes[0].type ? { type: 'trigger.command', config: docTroca.flow.nodes[0].config } : null,
  { type: docTroca.flow.nodes[1].type, config: docTroca.flow.nodes[1].config })
const acervo = await import('../src/mediaLibrary.js')
const { executarComandos } = await import('../src/engine/gatewayExecutor.js')
const { criarOrcamentoDeMidia } = await import('../src/mediaBudget.js')
const orcamento = criarOrcamentoDeMidia(1024 * 1024)
const gravar = async (comandoEmitido) => {
  const confirmacoes = []
  await executarComandos(
    { message: { send: async () => ({ id: 'M1' }) } },
    [{ id: `e${++n}`, commandType: comandoEmitido.commandType, payload: comandoEmitido.payload }],
    { execucoes: { confirmar: async (id, corpo) => { confirmacoes.push(corpo); return { ok: true } } } },
    { acervo, orcamento, limiteBytes: 1024 * 1024 })
  return confirmacoes[0]?.status
}
for (const [onde, chat, kind, valor] of [
  ['grupo', OUTRO, 'group', '%'],
  ['privado', PESSOA, 'direct', ';'],
  ['privado só com LID', '998877665544@lid', 'direct', '~']
]) {
  const [c] = emitidos(`/prefixoaqui ${valor}`, chat, kind)
  const status = c ? await gravar(c) : 'nada'
  check(`${onde}: o arquivo gravado é o que o motor lê`, status === 'sent' && prefixoDe({ id: chat, kind }) === valor,
    `${status} ${c?.payload?.caminho} → ${prefixoDe({ id: chat, kind })}`)
}
const [segunda] = emitidos('/prefixoaqui /', OUTRO)
await gravar(segunda)
check('trocar de novo regrava o mesmo arquivo', prefixoDe({ id: OUTRO, kind: 'group' }) === '/')

fs.rmSync(pasta, { recursive: true, force: true })
console.log(falhas ? `\n${falhas} falha(s)` : '\nTUDO OK')
process.exit(falhas ? 1 : 0)
