// `monta a lista de comandos` e `{{config.<nome>}}`: as peças com que o dono
// escreve o próprio menu, sem uma opção pronta de menu.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { _usarPastaParaTeste, gravarNoCaminho } from '../src/mediaLibrary.js'
import { abrirBanco } from '../src/engine/server/db.js'
import { avaliarEvento } from '../src/engine/server/evaluator.js'
import { compilar } from '../src/lcn/compilar.js'
import { descompilar } from '../src/lcn/descompilar.js'

let falhas = 0
const check = (nome, ok, extra) => { if (!ok) falhas++; console.log(`${ok ? '✅' : '❌'} ${nome}${extra ? ` (${extra})` : ''}`) }

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'lcn-lista-'))
_usarPastaParaTeste(pasta)
const arquivo = (caminho, texto) => gravarNoCaminho(caminho, Buffer.from(texto))

const GRUPO = '120363000000000011@g.us'
const OUTRO = '120363000000000022@g.us'
const db = abrirBanco(':memory:')
const agora = new Date().toISOString()
db.prepare('INSERT INTO pools (id, label, created_at, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'Pool', agora, agora)
for (const g of [GRUPO, OUTRO]) {
  db.prepare('INSERT OR REPLACE INTO entity_attributes (scope_kind, scope_id, key, value_json, updated_at) VALUES (?,?,?,?,?)')
    .run('group', g, 'grupo_ativo', '"sim"', agora)
}

function publicar (documento) {
  const id = documento.id
  db.prepare('INSERT INTO automations (id, schema_version, enabled, deployment_mode, created_at, updated_at) VALUES (?, 1, 1, ?, ?, ?)').run(id, 'live', agora, agora)
  const rev = db.prepare('INSERT INTO automation_revisions (automation_id, revision, status, doc_json, created_at) VALUES (?, 1, ?, ?, ?)').run(id, 'active', JSON.stringify(documento), agora)
  db.prepare('INSERT INTO automation_scopes (automation_revision_id, direction, kind, ref_id) VALUES (?, ?, ?, ?)').run(rev.lastInsertRowid, 'include', 'everywhere', '*')
  db.prepare('UPDATE automations SET active_revision_id = ? WHERE id = ?').run(rev.lastInsertRowid, id)
}
const doc = (id, nos, display) => ({
  schemaVersion: 1, id, revision: 1, name: id, enabled: true,
  ...(display ? { display } : {}),
  scope: { include: [{ kind: 'everywhere' }], exclude: [] },
  inputPolicy: { acceptedMessageKinds: ['text'], historyPolicy: 'live_only' },
  responder: { strategy: 'weighted_rendezvous', poolId: 'p1' },
  flow: {
    nodes: nos.map((no, i) => ({ id: `n${i}`, ...no })),
    edges: nos.slice(1).map((_, i) => ({ from: `n${i}`, to: `n${i + 1}`, on: i ? 'success' : 'matched' }))
  }
})
const gatilho = (command) => ({ type: 'trigger.command', config: { command, match: 'exact', allowFrom: 'any' } })
const responde = (text) => ({ type: 'action.whatsapp.reply', config: { text } })

for (const [id, family, extra] of [
  ['figurinha', 'diversão', { menuDescription: 'Faz figurinha', menuExample: '/figurinha (foto)' }],
  ['play', 'mídia', { menuDescription: 'Toca música' }],
  ['dow', 'mídia', {}],
  ['clima', 'utilitarios', {}],
  ['secreto', 'oculta', {}]
]) {
  publicar(doc(id, [gatilho(`/${id}`), responde(id)], { family, ...extra }))
}

// O menu da casa e o mesmo menu escrito só com a linguagem.
publicar(doc('menu', [gatilho('/menu'), { type: 'action.menu.render', config: { header: 'Comandos disponíveis:' } }]))

const fonte = [
  'automação', '  nome: Meu menu', '  tipo: comando', '  dispara com: /meumenu', '  pool: p1',
  '  acessa: texto', '  casa: exato', '  quem: qualquer um', '',
  '  monta a lista de comandos',
  '    guarda em: lista',
  '    ordem das famílias: "{{config.menu_ordem}}"',
  '    título: "*{{FAMILIA}}*"',
  '    cada linha: "{{comando}}\\n> Ex.: {{exemplo}}\\n> {{descricao}}"',
  '    sem comandos: "Nada por aqui."',
  '  responde "*COMANDOS DISPONÍVEIS:*\\n\\n{{local.lista}}"'
].join('\n')
const meu = compilar(fonte)
check('compila para o nó da lista', meu.flow.nodes[1].type === 'action.variable.commandList', meu.flow.nodes[1].type)
check('a ida e volta fecha', isDeepStrictEqual(compilar(descompilar(meu)).flow, meu.flow))
publicar({ ...meu, id: 'meumenu', revision: 1, enabled: true, scope: { include: [{ kind: 'everywhere' }], exclude: [] } })

let n = 0
const dizer = (texto, chat = GRUPO) => {
  const r = avaliarEvento(db, {
    provider: 'zapo', accountId: 'conta', eventId: `conta:${chat}:x:a${++n}`,
    occurredAt: agora, replay: false,
    chat: { id: chat, kind: 'group' },
    sender: { id: '5511900000555@s.whatsapp.net', authoredBySelf: false, authoredByBot: false, name: 'Quem', isAdmin: true },
    message: { kind: 'text', text: texto },
    providerRef: { provider: 'zapo', id: `a${n}`, remoteJid: chat }
  })
  const com = (r.results || []).filter((x) => x.status === 'matched_live')
  if (!com.length) return JSON.stringify(r.results)
  return com[0].commands?.[0]?.payload?.text ?? ''
}

const daCasa = dizer('/menu')
const doDono = dizer('/meumenu')
check('o menu escrito na linguagem sai igual ao da casa', daCasa === doDono, `\n--- casa ---\n${daCasa}\n--- meu ---\n${doDono}`)

const titulos = (texto) => texto.split('\n').filter((l) => /^\*[^*]+\*$/.test(l)).slice(1).join()
check('sem arquivo, ordem alfabética', titulos(doDono) === '*DIVERSÃO*,*MÍDIA*,*UTILITÁRIOS*', titulos(doDono))
check('"{{config.menu_ordem}}" sem arquivo não vaza no texto', !doDono.includes('{{'))

arquivo('config/menu_ordem', 'utilitários\nmidia')
check('o arquivo muda a ordem, sem tocar no comando', titulos(dizer('/meumenu')) === '*UTILITÁRIOS*,*MÍDIA*,*DIVERSÃO*', titulos(dizer('/meumenu')))
check('o menu da casa não muda por causa disso', dizer('/menu') === daCasa)
arquivo('config/menu_ordem-grupos', 'diversao')
check('ordem própria dos grupos', titulos(dizer('/meumenu')).startsWith('*DIVERSÃO*'))
arquivo('config/menu_ordem/120363000000000022', 'mídia')
check('e a de um grupo só', titulos(dizer('/meumenu', OUTRO)).startsWith('*MÍDIA*') && titulos(dizer('/meumenu')).startsWith('*DIVERSÃO*'))

// Outra lista, bem diferente, sem mexer no motor.
arquivo('config/rodape', 'fim')
publicar(doc('curto', [
  gatilho('/curto'),
  { type: 'action.variable.commandList', config: { into: 'm', order: 'mídia', onlyListed: true, titleFormat: '', lineFormat: '{{numero}}) {{comando}} [{{familia}}]' } },
  responde('{{local.m}}\n{{config.rodape}}')
]))
const curto = dizer('/curto')
check('só uma família, numerada, sem título', curto === '1) /dow [Mídia]\n2) /play [Mídia]\nfim' || curto === '1) /play [Mídia]\n2) /dow [Mídia]\nfim', JSON.stringify(curto))

publicar(doc('vazio', [
  gatilho('/vazio'),
  { type: 'action.variable.commandList', config: { order: 'nada', onlyListed: true, emptyText: 'Nada para {{sender.name}}.' } },
  responde('[{{local.lista}}]')
]))
check('lista vazia usa o texto de vazio', dizer('/vazio') === '[Nada para Quem.]', dizer('/vazio'))

arquivo('config/prefixo', '!')
check('a lista mostra o prefixo do lugar', dizer('!meumenu').includes('!play'))

fs.rmSync(pasta, { recursive: true, force: true })
console.log(falhas ? `\n${falhas} falha(s)` : '\nTUDO OK')
process.exit(falhas ? 1 : 0)
