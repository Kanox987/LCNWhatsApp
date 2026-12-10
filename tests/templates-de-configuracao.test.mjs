// Os três comandos que o dono instala pelo painel para mexer em prefixo, ordem
// e menu: instalados como o painel instala, e rodados até o arquivo no acervo.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import * as acervo from '../src/mediaLibrary.js'
import { abrirBanco } from '../src/engine/server/db.js'
import { avaliarEvento } from '../src/engine/server/evaluator.js'
import { executarComandos } from '../src/engine/gatewayExecutor.js'
import { criarOrcamentoDeMidia } from '../src/mediaBudget.js'
import { carregarCatalogo } from '../src/engine/templates/catalog.js'
import { renderizarTemplate } from '../src/engine/templates/render.js'
import { compilar } from '../src/lcn/compilar.js'
import { descompilar } from '../src/lcn/descompilar.js'

let falhas = 0
const check = (nome, ok, extra) => { if (!ok) falhas++; console.log(`${ok ? '✅' : '❌'} ${nome}${extra ? ` (${extra})` : ''}`) }

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'lcn-conf-'))
acervo._usarPastaParaTeste(pasta)
const GRUPO = '120363000000000011@g.us'
const PESSOA = '5511900000555@s.whatsapp.net'
const db = abrirBanco(':memory:')
const agora = new Date().toISOString()
db.prepare('INSERT INTO pools (id, label, created_at, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'Pool', agora, agora)
db.prepare('INSERT OR REPLACE INTO entity_attributes (scope_kind, scope_id, key, value_json, updated_at) VALUES (?,?,?,?,?)')
  .run('group', GRUPO, 'grupo_ativo', '"sim"', agora)

const catalogo = carregarCatalogo()
function instalar (id) {
  const documento = renderizarTemplate(catalogo.get(id), { poolId: 'p1' })
  documento.id = id
  documento.revision = 1
  documento.enabled = true
  documento.scope = { include: [{ kind: 'everywhere' }], exclude: [] }
  documento.responder = { strategy: 'weighted_rendezvous', poolId: 'p1' }
  db.prepare('INSERT INTO automations (id, schema_version, enabled, deployment_mode, created_at, updated_at) VALUES (?, 1, 1, ?, ?, ?)').run(id, 'live', agora, agora)
  const rev = db.prepare('INSERT INTO automation_revisions (automation_id, revision, status, doc_json, created_at) VALUES (?, 1, ?, ?, ?)').run(id, 'active', JSON.stringify(documento), agora)
  db.prepare('INSERT INTO automation_scopes (automation_revision_id, direction, kind, ref_id) VALUES (?, ?, ?, ?)').run(rev.lastInsertRowid, 'include', 'everywhere', '*')
  db.prepare('UPDATE automations SET active_revision_id = ? WHERE id = ?').run(rev.lastInsertRowid, id)
  check(`${id}: a ida e volta fecha`, isDeepStrictEqual(compilar(descompilar(documento)).flow, documento.flow))
  return documento
}
for (const id of ['trocar-prefixo', 'ordem-do-menu', 'menu-proprio']) instalar(id)

const orcamento = criarOrcamentoDeMidia(1024 * 1024)
let n = 0
// Roda a mensagem e executa o que o motor mandar; devolve o texto que o bot diria.
async function dizer (texto, chat = GRUPO) {
  const kind = chat.endsWith('@g.us') ? 'group' : 'direct'
  const r = avaliarEvento(db, {
    provider: 'zapo', accountId: 'conta', eventId: `conta:${chat}:x:c${++n}`,
    occurredAt: agora, replay: false,
    chat: { id: chat, kind },
    sender: { id: PESSOA, authoredBySelf: true, authoredByBot: false, name: 'Dono', isAdmin: true },
    message: { kind: 'text', text: texto },
    providerRef: { provider: 'zapo', id: `c${n}`, remoteJid: chat }
  })
  const ditos = []
  for (const x of (r.results || []).filter((y) => y.status === 'matched_live')) {
    for (const comando of x.commands || []) {
      await executarComandos(
        { message: { send: async (_, m) => { ditos.push(typeof m === 'string' ? m : (m.text ?? m.conversation ?? JSON.stringify(m))); return { id: 'M' } } } },
        [{ id: `k${++n}`, commandType: comando.commandType, payload: comando.payload }],
        { execucoes: { confirmar: async () => ({ ok: true }) } },
        { acervo, orcamento, limiteBytes: 1024 * 1024 })
    }
  }
  return ditos.join('\n')
}

// O dono é quem usa: `só dono` aceita as mensagens do próprio número.
const ajuda = await dizer('/prefixo')
check('sem valor mostra o prefixo daqui e o uso', ajuda.includes('Prefixo desta conversa: /') && ajuda.includes('geral'), JSON.stringify(ajuda))
check('troca só nesta conversa', (await dizer('/prefixo #')).includes('Prefixo salvo') && acervo.textoDeConfig('config/prefixo/120363000000000011.txt') === '#')
check('no privado segue a barra', (await dizer('/prefixo', PESSOA)).includes('Prefixo desta conversa: /'))
await dizer('#prefixo geral !')
check('geral grava o arquivo geral', acervo.textoDeConfig('config/prefixo.txt') === '!')
check('e a conversa continua com o dela', (await dizer('/prefixo')).includes('Prefixo desta conversa: #'))
await dizer('/prefixo privado ;')
check('privado', acervo.textoDeConfig('config/prefixo-privado.txt') === ';' && (await dizer('/prefixo', PESSOA)).includes(': ;'))
await dizer('/prefixo grupos %')
check('grupos', acervo.textoDeConfig('config/prefixo-grupos.txt') === '%')
check('lugar desconhecido não grava nada', (await dizer('/prefixo lua $')).includes('só nesta conversa'))

check('ordem sem nomes explica', (await dizer('/ordemmenu')).includes('separadas por vírgula'))
check('grava a ordem', (await dizer('/ordemmenu utilitarios, configuracoes')).includes('Ordem do menu salva'))
check('o comando comum já pede o prefixo novo', (await dizer('/menu2')) === '')
const menu = await dizer('#menu2')
check('o menu lê a ordem e o prefixo daqui', menu.indexOf('*UTILITÁRIOS*') > 0 && menu.indexOf('*UTILITÁRIOS*') < menu.indexOf('*CONFIGURAÇÕES*') && menu.indexOf('#prefixo') > 0 && menu.indexOf('#ordemmenu') > 0 && !menu.includes('{{'), JSON.stringify(menu))

fs.rmSync(pasta, { recursive: true, force: true })
console.log(falhas ? `\n${falhas} falha(s)` : '\nTUDO OK')
process.exit(falhas ? 1 : 0)
