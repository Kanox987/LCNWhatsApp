// O que `{{quoted.*}}` mostra de uma mensagem marcada: menus, toques, mídia.
import assert from 'node:assert/strict'
import { abrirBanco } from '../src/engine/server/db.js'
import { avaliarEvento } from '../src/engine/server/evaluator.js'
import { carregarCatalogo } from '../src/engine/templates/catalog.js'
import { renderizarTemplate } from '../src/engine/templates/render.js'
import { compilar } from '../src/lcn/compilar.js'
import { descompilar } from '../src/lcn/descompilar.js'
import { brutoDaCitacao, corpoDaMensagem, botoesDaMensagem, linkDosBotoes, midiaDaMensagem } from '../src/engine/mensagemMarcada.js'
import { construirEventoDeMensagem } from '../src/engine/zapoAdapter.js'

const bruto = (quotedMessage) => brutoDaCitacao({ stanzaId: 'S1', quotedMessage }, null)
const arquivo = { mimetype: 'image/jpeg', url: 'https://mmg/SEGREDO', mediaKey: 'SEGREDO', directPath: '/SEGREDO', fileSha256: new Uint8Array(32), fileLength: { low: 2048, high: 0 }, width: 10, height: 20 }

// Menu interativo com carrossel, embrulhado em visualização única.
const carrossel = {
  viewOnceMessage: {
    message: {
      interactiveMessage: {
        body: { text: 'Escolha' },
        footer: { text: 'rodapé' },
        carouselMessage: {
          cards: [{
            header: { imageMessage: arquivo },
            body: { text: 'card um' },
            nativeFlowMessage: {
              buttons: [
                { name: 'cta_url', buttonParamsJson: JSON.stringify({ display_text: 'Site', url: 'https://exemplo.com/a' }) },
                { name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: 'Baixar', id: '/dow x' }) },
                { name: 'single_select', buttonParamsJson: JSON.stringify({ title: 'Mais', sections: [{ title: 'S', rows: [{ title: 'Um', id: 'r1' }] }] }) },
                { name: 'quebrado', buttonParamsJson: '{' }
              ]
            }
          }]
        }
      }
    }
  }
}
assert.equal(corpoDaMensagem(carrossel), 'Escolha\nrodapé')
const botoes = botoesDaMensagem(carrossel)
for (const trecho of ['card 1 · Site → link https://exemplo.com/a', 'card 1 · Baixar → id /dow x', 'card 1 · Mais → abre lista', 'S · Um → r1', 'quebrado']) {
  assert.ok(botoes.includes(trecho), `${trecho}\n${botoes}`)
}
assert.equal(linkDosBotoes(botoes), 'https://exemplo.com/a')
const cru = bruto(carrossel)
assert.ok(cru.includes('"display_text": "Site"') && cru.includes('https://exemplo.com/a') && cru.includes('card um'), cru)
assert.ok(!/SEGREDO|mediaKey|directPath|fileSha256|<fundo demais>/.test(cru), cru)
const midia = midiaDaMensagem(carrossel, 'S1')
assert.equal(midia.mediaKind, 'image')
assert.equal(midia.size, '2 KB')
assert.ok(midia.media.includes('dimensões: 10x20') && midia.media.includes('visualização única') && midia.media.includes('id: S1'), midia.media)

// Link de botão fica; endereço de arquivo sai — nas duas formas.
const modelo = { templateMessage: { hydratedTemplate: { hydratedContentText: 'oi', hydratedButtons: [{ urlButton: { displayText: 'Ver', url: 'https://exemplo.com/b' } }, { quickReplyButton: { displayText: 'Sim', id: 's' } }] } } }
assert.ok(bruto(modelo).includes('https://exemplo.com/b'))
assert.equal(botoesDaMensagem(modelo), 'Ver → link https://exemplo.com/b\nSim → id s')
assert.ok(!bruto({ documentMessage: { url: 'https://mmg/SEGREDO', mimetype: 'application/pdf' } }).includes('SEGREDO'))

// Lista, botões clássicos, enquete e toques.
const lista = { listMessage: { title: 'T', description: 'D', sections: [{ title: 'S', rows: [{ title: 'Um', rowId: '/um' }] }] } }
assert.equal(corpoDaMensagem(lista), 'T\nD')
assert.equal(botoesDaMensagem(lista), 'S · Um → id /um')
assert.equal(botoesDaMensagem({ buttonsMessage: { contentText: 'c', buttons: [{ buttonId: '/m', buttonText: { displayText: 'Menu' } }] } }), 'Menu → id /m')
assert.equal(corpoDaMensagem({ pollCreationMessageV3: { name: 'Qual?', options: [{ optionName: 'A' }] } }), 'Qual?\n- A')
const toque = bruto({ interactiveResponseMessage: { body: { text: 'Baixar' }, nativeFlowResponseMessage: { name: 'quick_reply', paramsJson: '{"id":"/dow y"}' } } })
assert.ok(toque.includes('"id": "/dow y"'), toque)
for (const resposta of [{ buttonsResponseMessage: { selectedButtonId: 'ID1', selectedDisplayText: 'r' } }, { listResponseMessage: { title: 't', singleSelectReply: { selectedRowId: 'ID1' } } }]) {
  assert.ok(bruto(resposta).includes('ID1'))
}
assert.equal(botoesDaMensagem({ conversation: 'oi' }), undefined)
assert.deepEqual(midiaDaMensagem({ conversation: 'oi' }, 'S1'), {})

// De ponta a ponta: o evento do motor leva os campos novos, sem segredo.
const evento = construirEventoDeMensagem({
  key: { remoteJid: '5511999999999@s.whatsapp.net', id: 'M1', fromMe: false },
  message: { extendedTextMessage: { text: '/get', contextInfo: { stanzaId: 'S9', quotedMessage: carrossel } } }
}, { instanceId: 'i', connectionId: 'c' })
const ref = evento.message.quotedRef
assert.equal(ref.id, 'S9')
assert.equal(ref.text, 'Escolha\nrodapé')
assert.ok(ref.buttons.includes('Baixar → id /dow x') && ref.media.includes('id: S9'))
assert.ok(!/SEGREDO/.test(JSON.stringify(ref)))

// O `/get` do catálogo: resume a mídia, lista os botões, mostra o bruto; e
// "/get salvar" manda guardar a mídia marcada.
function instalar (documento) {
  const db = abrirBanco(':memory:')
  const agora = new Date().toISOString()
  db.prepare('INSERT INTO pools (id, label, created_at, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'Pool', agora, agora)
  Object.assign(documento, { id: 'get', revision: 1, enabled: true, scope: { include: [{ kind: 'everywhere' }], exclude: [] }, responder: { strategy: 'weighted_rendezvous', poolId: 'p1' } })
  db.prepare('INSERT INTO automations (id, schema_version, enabled, deployment_mode, created_at, updated_at) VALUES (?, 1, 1, ?, ?, ?)').run('get', 'live', agora, agora)
  const rev = db.prepare('INSERT INTO automation_revisions (automation_id, revision, status, doc_json, created_at) VALUES (?, 1, ?, ?, ?)').run('get', 'active', JSON.stringify(documento), agora)
  db.prepare('INSERT INTO automation_scopes (automation_revision_id, direction, kind, ref_id) VALUES (?, ?, ?, ?)').run(rev.lastInsertRowid, 'include', 'everywhere', '*')
  db.prepare('UPDATE automations SET active_revision_id = ? WHERE id = ?').run(rev.lastInsertRowid, 'get')
  return db
}
const documento = renderizarTemplate(carregarCatalogo().get('get'), { poolId: 'p1' })
const db = instalar(documento)

let n = 0
function rodar (texto, quotedMessage, banco = db) {
  const ev = construirEventoDeMensagem({
    key: { remoteJid: '120363000000000012@g.us', participant: '5511999999999@s.whatsapp.net', id: `G${++n}`, fromMe: true, isGroup: true },
    message: quotedMessage ? { extendedTextMessage: { text: texto, contextInfo: { stanzaId: 'S9', quotedMessage } } } : { conversation: texto }
  }, { accountId: 'conta' })
  ev.sender.authoredBySelf = true
  return avaliarEvento(banco, ev).results.filter((r) => r.status === 'matched_live').flatMap((r) => r.commands || [])
}
const ditos = rodar('/get', carrossel).map((c) => c.payload.text)
assert.equal(ditos.length, 3, JSON.stringify(ditos))
assert.ok(ditos[0].startsWith('Mídia:\ntipo: image') && ditos[0].includes('id: S9'), ditos[0])
assert.ok(ditos[1].includes('Site → link https://exemplo.com/a'), ditos[1])
assert.ok(ditos[2].includes('"display_text": "Site"') && !ditos[2].includes('{{'), ditos[2])
assert.equal(rodar('/get', { conversation: 'oi' }).length, 1)
assert.ok(rodar('/get')[0].payload.text.includes('Marque'))
const salvar = rodar('/get salvar', { imageMessage: arquivo })
assert.deepEqual(salvar.map((c) => c.commandType), ['acervo.save'])
assert.equal(salvar[0].payload.pasta, 'get')
assert.ok(salvar[0].payload.okText.includes('{{id}}'))

// Consultar uma mensagem num grupo desligado não liga o bot ali.
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM entity_attributes WHERE key = 'grupo_ativo'").get().n, 0)
// Controle: sem a opção, o mesmo comando liga o bot no grupo.
const semOpcao = structuredClone(documento)
delete semOpcao.flow.nodes[0].config.activatesGroup
const outro = instalar(semOpcao)
rodar('/get', undefined, outro)
assert.equal(outro.prepare("SELECT COUNT(*) AS n FROM entity_attributes WHERE key = 'grupo_ativo'").get().n, 1)
const texto = descompilar(documento)
assert.ok(texto.includes('ativa o grupo: não'))
assert.equal(compilar(texto).flow.nodes.length, documento.flow.nodes.length)
assert.equal(compilar(texto).flow.nodes[0].config.activatesGroup, false)

console.log('mensagem marcada: ok')
