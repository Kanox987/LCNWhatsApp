// A CONFIGURAÇÃO DO MENU COMO SÉRIE DE COMANDOS.
//
// Em vez de um comando só, cada coisa do menu tem o seu: nome do bot, selo de
// canal, descobrir o ID de um canal, famílias, tipo (automático/estático), texto
// estático, filtro por pessoa e foto. Cada um é medido no caminho inteiro:
// template instalado → mensagem no WhatsApp → o /menu (ou a resposta) mudou.
import { abrirBanco } from '../src/engine/server/db.js'
import { avaliarEvento } from '../src/engine/server/evaluator.js'
import { criarApi } from '../src/engine/server/api.js'
import { definirDono } from '../src/engine/server/owners.js'
import { ehIdDeCanal, lerCanal, lerModo, limparConfigDeMenu as limpar, valorDoComando } from '../src/engine/server/menuConfig.js'
import { acharCanalEncaminhado, brutoDaCitacao, construirEventoDeMensagem } from '../src/engine/zapoAdapter.js'
import { executarComandos } from '../src/engine/gatewayExecutor.js'
import { carregarCatalogo } from '../src/engine/templates/catalog.js'

let falhas = 0
const check = (nome, ok, extra) => { if (!ok) falhas++; console.log(`${ok ? '✅' : '❌'} ${nome}${extra ? ` (${extra})` : ''}`) }

const db = abrirBanco(':memory:')
const api = criarApi(db)
const ctx = (body = null) => ({ body, query: new URLSearchParams(''), req: { headers: {} } })
const agora = new Date().toISOString()
db.prepare('INSERT INTO pools (id, label, created_at, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'Pool', agora, agora)

const NOVOS = ['menu-nome-bot', 'menu-canal-link', 'menu-id-canal', 'menu-familias', 'menu-modo', 'menu-texto-fixo', 'menu-so-disponivel', 'menu-foto', 'menu-rodape', 'menu-vazio', 'menu-botao', 'menu-padrao', 'menu-formato', 'get']
const todos = [...carregarCatalogo().keys()]
check('o catálogo traz os 14 comandos novos', NOVOS.every((id) => todos.includes(id)), todos.join(','))

const parametros = { menu: { poolId: 'p1' }, 'config-menu': { poolId: 'p1' } }
for (const id of NOVOS) parametros[id] = { poolId: 'p1' }
const instal = await api.resolver('POST', '/templates/menu/install', ctx({ scope: { include: [{ kind: 'everywhere' }] }, parameters: { menu: { poolId: 'p1' }, 'config-menu': { poolId: 'p1' } } }))
check('o menu instala', !!instal)
for (const id of NOVOS) {
  try {
    await api.resolver('POST', `/templates/${id}/install`, ctx({ scope: { include: [{ kind: 'everywhere' }] }, parameters: { [id]: { poolId: 'p1' } } }))
    check(`${id}: instala`, true)
  } catch (e) { check(`${id}: instala`, false, e.message) }
}

const GRUPO = '120000000000000011@g.us'
const DONO = '5511977770000@s.whatsapp.net'
const MEMBRO = '5511900000021@s.whatsapp.net'
db.prepare('INSERT OR REPLACE INTO entity_attributes (scope_kind, scope_id, key, value_json, updated_at) VALUES (?,?,?,?,?)')
  .run('group', GRUPO, 'grupo_ativo', '"sim"', agora)
definirDono(db, DONO, true)

let n = 0
const evento = (quem, texto, extra = {}) => {
  n++
  return {
    provider: 'zapo', accountId: 'acc-1', eventId: `acc-1:${GRUPO}:${quem}:e${n}`,
    occurredAt: agora, replay: false,
    chat: { id: GRUPO, kind: 'group' },
    sender: { id: quem, authoredBySelf: false, ...(extra.sender || {}) },
    message: { kind: 'text', text: texto },
    providerRef: { provider: 'zapo', remoteJid: GRUPO, id: `e${n}` },
    ...(extra.top || {})
  }
}
const rodar = (quem, texto, extra) => avaliarEvento(db, evento(quem, texto, extra)).results
const texto1 = (res, id) => {
  const r = res.find((x) => x.automationId === id)
  const c = r?.commands?.find((k) => k.commandType === 'whatsapp.reply') || r?.commands?.[0]
  return c?.payload?.text
}
const menuPara = (quem, sender) => texto1(rodar(quem, '/menu', { sender }), 'menu')

// --- rodapé, vazio, botão e volta ao padrão ---------------------------------
check('o dono muda o rodapé', texto1(rodar(DONO, '/menurodape Das 8h às 18h'), 'menu-rodape') === 'Rodapé do menu atualizado.')
check('o menu mostra o rodapé novo', (menuPara(MEMBRO) || '').includes('Das 8h às 18h'), menuPara(MEMBRO))
check('o dono muda o título do botão', texto1(rodar(DONO, '/menubotao Ver comandos'), 'menu-botao') === 'Título do botão atualizado.')
check('o dono muda o texto de vazio', texto1(rodar(DONO, '/menuvazio Nada por aqui'), 'menu-vazio') === 'Texto de menu vazio atualizado.')
check('membro não muda o rodapé', texto1(rodar(MEMBRO, '/menurodape Invasor'), 'menu-rodape') === undefined)
check('/menupadrao volta ao padrão', texto1(rodar(DONO, '/menupadrao'), 'menu-padrao') === 'Menu de volta ao padrão.')
check('depois do /menupadrao o rodapé some', !(menuPara(MEMBRO) || '').includes('Das 8h às 18h'), menuPara(MEMBRO))

// --- nome do bot -----------------------------------------------------------
check('o dono muda o nome do bot', texto1(rodar(DONO, '/nomebot Loja da Ana'), 'menu-nome-bot') === 'Nome do bot atualizado.')
check('o menu abre com o nome novo', (menuPara(MEMBRO) || '').startsWith('*LOJA DA ANA*') || (menuPara(MEMBRO) || '').includes('LOJA DA ANA'), menuPara(MEMBRO))
check('quem não é dono não muda o nome', texto1(rodar(MEMBRO, '/nomebot Invasor'), 'menu-nome-bot') === undefined)

// --- filtro por pessoa -----------------------------------------------------
const doMembro = menuPara(MEMBRO) || ''
const doDono = menuPara(DONO) || ''
check('padrão: o membro não vê comandos de dono', !doMembro.includes('/nomebot') && !doMembro.includes('/menufoto'), doMembro)
check('o dono vê os comandos de dono', doDono.includes('/nomebot') && doDono.includes('/canallink'), doDono)
check('o menu continua listando o /menu para o membro', doMembro.includes('/menu'))
check('o dono desliga o filtro', texto1(rodar(DONO, '/menudisponivel 0'), 'menu-so-disponivel') === 'Filtro do menu atualizado.')
check('desligado: o membro vê tudo de novo', (menuPara(MEMBRO) || '').includes('/nomebot'))
rodar(DONO, '/menudisponivel 1')
check('religado: o membro volta a não ver', !(menuPara(MEMBRO) || '').includes('/nomebot'))

// --- menu estático ---------------------------------------------------------
rodar(DONO, '/menutexto Oi! Digite /ping para testar.')
check('com texto definido e modo automático, o menu continua automático', (menuPara(MEMBRO) || '').includes('/menu') && !(menuPara(MEMBRO) || '').startsWith('Oi!'))
check('o dono troca para estático', texto1(rodar(DONO, '/menutipo estático'), 'menu-modo') === 'Tipo de menu atualizado.')
check('o menu sai com o texto escrito à mão', menuPara(MEMBRO) === 'Oi! Digite /ping para testar.', menuPara(MEMBRO))
rodar(DONO, '/menutipo automático')
check('voltando a automático, o menu é montado de novo', (menuPara(MEMBRO) || '').includes('/menu') && !(menuPara(MEMBRO) || '').startsWith('Oi!'))

// --- comando sozinho pergunta com botões --------------------------------------
const perg = (texto) => rodar(DONO, texto).find((r) => r.automationId === texto.slice(1).replace('menutipo', 'menu-modo').replace('menudisponivel', 'menu-so-disponivel'))?.commands?.[0]
const pTipo = perg('/menutipo')
check('/menutipo sozinho devolve uma pergunta com botões', pTipo?.commandType === 'whatsapp.buttons' && pTipo.payload.buttons.length === 2, JSON.stringify(pTipo?.payload?.buttons))
check('os botões voltam como o mesmo comando com o valor', pTipo?.payload?.buttons?.[1]?.id === '/menutipo estático')
const pDisp = perg('/menudisponivel')
check('/menudisponivel sozinho pergunta Ligar (1) / Desligar (0)', pDisp?.payload?.buttons?.map((b) => b.id).join() === '/menudisponivel 1,/menudisponivel 0')
check('a pergunta mostra o estado de agora', /Agora: ligado/.test(pDisp?.payload?.text || ''), pDisp?.payload?.text)
check('texto sem escolha (/nomebot) continua só explicando', rodar(DONO, '/nomebot').find((r) => r.automationId === 'menu-nome-bot')?.commands?.[0]?.commandType === 'whatsapp.reply')

// --- canal -----------------------------------------------------------------
const CANAL = '120363000000000001@newsletter'
check('lerCanal aceita "ID nome" e acrescenta @newsletter', lerCanal('120363000000000001 Meu Canal')?.jid === CANAL && lerCanal(`${CANAL} Meu Canal`)?.name === 'Meu Canal')
check('lerCanal: desligar liga o "sem canal"', lerCanal('0')?.desligar === true && lerCanal('desligar')?.desligar === true && lerCanal('nenhum')?.desligar === true)
check('ehIdDeCanal reconhece só ID de canal', ehIdDeCanal(CANAL) && !ehIdDeCanal(GRUPO))
check('lerModo entende as palavras', lerModo('estático') === 'static' && lerModo('automático') === 'auto' && lerModo('talvez') === null)
check('limpar descarta canal inválido e mantém o desligado', limpar({ channel: { jid: 'x@g.us' } }).channel === undefined && limpar({ channel: '' }).channel === '')
check('valorDoComando: foto só aceita "desligar" como texto', typeof valorDoComando('photo', 'oi').erro === 'string')

check('o dono liga o selo de canal', texto1(rodar(DONO, `/canallink ${CANAL} Meu Canal`), 'menu-canal-link') === 'Selo de canal atualizado.')
const respostas = rodar(MEMBRO, '/menu')
const cmdMenu = respostas.find((r) => r.automationId === 'menu')?.commands?.[0]
check('a resposta do bot sai com o canal carimbado', cmdMenu?.payload?.channel?.jid === CANAL, JSON.stringify(cmdMenu?.payload?.channel))
rodar(DONO, '/canallink 0')
check('desligado: sem carimbo', !rodar(MEMBRO, '/menu').find((r) => r.automationId === 'menu')?.commands?.[0]?.payload?.channel)

// --- ID do canal -----------------------------------------------------------
const comCanal = evento(DONO, '/idcanal')
comCanal.message.quotedRef = { provider: 'zapo', id: 'q1', channel: { jid: CANAL, name: 'Meu Canal' } }
const respId = texto1(avaliarEvento(db, comCanal).results, 'menu-id-canal') || ''
check('com mensagem de canal na citação, devolve o ID e o nome', respId.includes(CANAL) && respId.includes('Meu Canal'), respId)
check('e sugere o comando do selo já preenchido', respId.includes(`/canallink ${CANAL}`), respId)
const semCanal = texto1(rodar(DONO, '/idcanal'), 'menu-id-canal') || ''
check('sem canal na citação, o comando explica', semCanal.includes('não marcou') && !semCanal.includes('{{'), semCanal)
const linkGrupo = evento(DONO, '/idcanal'); linkGrupo.message.quotedRef = { provider: 'zapo', id: 'q2', text: 'https://chat.whatsapp.com/AbC', forms: ['extendedTextMessage'] }
const respLink = texto1(avaliarEvento(db, linkGrupo).results, 'menu-id-canal') || ''
check('citando um link de grupo, diz o que chegou e aponta o /get', respLink.includes('extendedTextMessage') && respLink.includes('/get'), respLink)

// --- famílias por enquete -------------------------------------------------------
const rf = rodar(DONO, '/menufamilias')
const cmds = rf.flatMap((r) => r.commands || [])
const enq = cmds.find((c) => c.commandType === 'whatsapp.poll')
const btn = cmds.find((c) => c.commandType === 'whatsapp.buttons')
check('/menufamilias sozinho manda uma enquete com as famílias', !!enq && enq.payload.opcoes.length >= 2 && enq.payload.quantasMarcar === enq.payload.opcoes.length, JSON.stringify(enq?.payload))
check('e um botão Aplicar', !!btn && btn.payload.buttons.some((b) => b.id === '/menufamilias aplicar'), JSON.stringify(btn?.payload?.buttons))
const semVoto = texto1(rodar(DONO, '/menufamilias aplicar'), 'menu-familias') || ''
check('aplicar sem voto explica', semVoto.includes('Não achei seu voto'), semVoto)
const { hashDaOpcao, criarServicoDeEnquetes } = await import('../src/engine/server/enquetesService.js')
const servico = criarServicoDeEnquetes(db)
servico.anotarEnquete({ pollId: 'POLL-F', chatId: GRUPO, opcoes: enq.payload.opcoes, agora: new Date(Date.now() + 5000).toISOString() })
servico.anotarVoto({ pollId: 'POLL-F', eleitor: DONO, hashes: [hashDaOpcao(enq.payload.opcoes[0])] })
const aplicou = texto1(rodar(DONO, '/menufamilias aplicar'), 'menu-familias') || ''
check('aplicar com voto grava a família marcada', aplicou.includes(enq.payload.opcoes[0]), aplicou)

// --- achar o canal na mensagem encaminhada -----------------------------------
const msg = { extendedTextMessage: { text: 'oi', contextInfo: { forwardedNewsletterMessageInfo: { newsletterJid: CANAL, newsletterName: 'Meu Canal', serverMessageId: 7 } } } }
const achado = acharCanalEncaminhado(msg)
check('acharCanalEncaminhado lê o canal do contextInfo', achado?.jid === CANAL && achado?.name === 'Meu Canal', JSON.stringify(achado))
check('mensagem comum não tem canal', !acharCanalEncaminhado({ conversation: 'oi' }))

// Caminho real: o canal está na mensagem encaminhada, e a citação chega sem contextInfo.
const ctxEv = { accountId: 'a', recebidoEmMs: 1, botId: 'bot@s.whatsapp.net' }
construirEventoDeMensagem({ key: { id: 'ENC1', remoteJid: '5522981197896@s.whatsapp.net', fromMe: false }, message: msg }, ctxEv)
const resposta = construirEventoDeMensagem({ key: { id: 'R1', remoteJid: '5522981197896@s.whatsapp.net', fromMe: false }, message: { extendedTextMessage: { text: '/idcanal', contextInfo: { stanzaId: 'ENC1', participant: '5522981197896@s.whatsapp.net', quotedMessage: { conversation: 'oi' } } } } }, ctxEv)
check('resposta a mensagem encaminhada recupera o canal pelo id', resposta.message.quotedRef?.channel?.jid === CANAL, JSON.stringify(resposta.message.quotedRef))

// --- gateway: selo e nova tentativa sem selo -----------------------------------
const envios = []
let recusar = true
const client = { message: { send: async (...a) => { envios.push(a); if (recusar && a[2]?.contextInfo) throw new Error('recusado') } } }
const clienteEngine = { execucoes: { confirmar: async () => {} } }
await executarComandos(client, [{ id: 'c1', commandType: 'whatsapp.reply', payload: { chatId: MEMBRO, text: 'oi', channel: { jid: CANAL, name: 'Meu Canal' } } }], clienteEngine)
check('o primeiro envio leva o selo de canal', envios[0]?.[2]?.contextInfo?.raw?.forwardedNewsletterMessageInfo?.newsletterJid === CANAL)
check('recusado, tenta de novo sem o selo', envios.length === 2 && !envios[1]?.[2]?.contextInfo, String(envios.length))
envios.length = 0
recusar = false
await executarComandos(client, [{ id: 'c2', commandType: 'whatsapp.reply', payload: { chatId: MEMBRO, text: 'oi' } }], clienteEngine)
check('sem canal no payload, nada de contextInfo', envios.length === 1 && !envios[0]?.[2]?.contextInfo)

// --- foto --------------------------------------------------------------------
const semMidia = rodar(DONO, '/menufoto')
const perguntaFoto = semMidia.flatMap((r) => r.commands || []).find((c) => c.commandType === 'whatsapp.buttons')
check('/menufoto sem foto pergunta com o botão de tirar (0)', /foto/i.test(perguntaFoto?.payload?.text || '') && perguntaFoto?.payload?.buttons?.some((b) => b.id === '/menufoto 0'), JSON.stringify(perguntaFoto?.payload))
check('/menufoto 0 tira a foto', texto1(rodar(DONO, '/menufoto 0'), 'menu-foto') === 'Foto do menu atualizada.')
check('/menufoto desligar continua aceito', typeof texto1(rodar(DONO, '/menufoto desligar'), 'menu-foto') === 'string')
check('valorDoComando: foto aceita 0', valorDoComando('photo', '0').valor === '')

// --- formato do menu (onde o botão do menu aparece) --------------------------------
const perguntaFormato = rodar(DONO, '/menuformato').flatMap((r) => r.commands || []).find((c) => c.commandType === 'whatsapp.buttons')
check('/menuformato sozinho pergunta texto ou com botões', perguntaFormato?.payload?.buttons?.length === 2, JSON.stringify(perguntaFormato?.payload))
check('/menuformato com botões grava', texto1(rodar(DONO, '/menuformato com botões'), 'menu-formato') === 'Formato do menu atualizado.')

// --- /get: conteúdo bruto da mensagem marcada -----------------------------------------------
const comRaw = evento(DONO, '/get')
comRaw.message.quotedRef = { provider: 'zapo', id: 'q9', raw: '{\n  "mensagemMarcada": { "conversation": "oi" }\n}' }
const respGet = texto1(avaliarEvento(db, comRaw).results, 'get') || ''
check('/get marcando mensagem devolve o bruto', respGet.includes('"conversation": "oi"') && !respGet.includes('{{'), respGet)
const semGet = texto1(rodar(DONO, '/get'), 'get') || ''
check('/get sem marcar explica', semGet.includes('Marque'), semGet)
const membroGet = evento(MEMBRO, '/get')
membroGet.message.quotedRef = { provider: 'zapo', id: 'q9', raw: 'x' }
check('membro não usa /get', texto1(avaliarEvento(db, membroGet).results, 'get') === undefined)
check('/get não aparece no menu', !(menuPara(DONO) || '').includes('/get'))

// --- texto bruto montado pelo adaptador: nada de segredo de mídia --------------------------
const bruto = brutoDaCitacao({
  stanzaId: 'S1', participant: 'x@s.whatsapp.net',
  quotedMessage: { imageMessage: { caption: 'legenda', mediaKey: 'SEGREDO', directPath: '/v/t62/SEGREDO2', url: 'https://mmg/SEGREDO3', jpegThumbnail: new Uint8Array(40), contextInfo: { forwardedNewsletterMessageInfo: { newsletterJid: '1@newsletter', newsletterName: 'C' } } } }
}, null) || ''
check('bruto mostra legenda e o canal de origem', bruto.includes('legenda') && bruto.includes('1@newsletter'), bruto)
check('bruto NÃO mostra chave, caminho, endereço nem miniatura', !/SEGREDO|jpegThumbnail|mediaKey|directPath/.test(bruto), bruto)

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTODOS OS CASOS PASSARAM')
process.exit(falhas ? 1 : 0)
