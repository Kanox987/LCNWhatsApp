// Mapeamento de campo REAL do Zapo pro evento canônico (verificado contra
// node_modules/zapo-js/dist/client/types.d.ts, não é suposição). Só isto
// importa zapo-adjacent concepts (formato de event.key/event.message) — o
// resto do motor nunca vê essas estruturas cruas.
import { desembrulhar, acharVisuUnica } from '../visu.js'
import { calcularEventId, calcularEventIdDeGrupo, classificarMensagem } from './canonicalEvent.js'
import * as mediaRefCache from './mediaRefCache.js'
import * as lidMap from '../lidMap.js'
import { nomeDe, registrarContato } from '../directory.js'
import * as enviadas from '../enviadas.js'
import * as midiaDosBotoes from './midiaDosBotoes.js'

// participantAlt/remoteJidAlt têm prioridade sobre o LID cru — mesma
// normalização já usada inline em connection.js, reaproveitada
// aqui (não reinventada) por consistência.
//
// EM GRUPO O REMETENTE NUNCA CAI NO remoteJid, e isto é o conserto de um
// defeito relatado ao vivo: uma legenda com "wa.me/{{sender}}" saía com
// "wa.me/120363..." — o id do GRUPO apresentado como se fosse o telefone de
// uma pessoa. O grupo é
// o endereço da conversa, nunca o autor dela, e a cadeia de `||` fazia essa
// troca calada toda vez que `participant` não vinha na chave.
//
// Sem participant em grupo, a mensagem fica SEM autor conhecido: `sender.id`
// indefinido faz o escopo de pessoa não resolver e a ação ser ignorada, que é
// o desfecho honesto. Atribuí-la ao grupo seria pior que não saber — contaria
// aviso, gravaria variável e mostraria número no lugar de alguém que não
// existe. `connection.js:162` já decidia assim ao registrar contato; o
// adaptador era o único lugar fora dessa regra.
function resolverSenderId (key) {
  // Sem o par na própria chave, o mapa LID→telefone ainda pode conhecê-lo:
  // quem foi autorizado pelo número não pode ser recusado por chegar como LID.
  const doMapa = (jid) => (jid ? lidMap.paraTelefone(jid) || jid : jid)
  if (key.isGroup) return doMapa(key.participantAlt || key.participant) || undefined
  return doMapa(key.participantAlt || key.remoteJidAlt || key.participant || key.remoteJid)
}

function resolverChatKind (key) {
  if (key.isGroup) return 'group'
  if (key.isNewsletter) return 'channel'
  if (key.isBroadcast) return 'unknown'
  return 'direct'
}

// Numa conversa direta, o chat É o contato — precisa da mesma normalização
// LID→PN que resolverSenderId já aplica, senão scope.include configurado
// com o JID de telefone nunca casa quando o Zapo entrega key.remoteJid como
// LID (achado real testando /ping ao vivo: chat.id ficava com o LID cru
// enquanto sender.id já vinha normalizado, então nunca batiam). Grupo/canal
// mantêm key.remoteJid puro — é a identidade estável do próprio grupo, não
// de quem mandou a mensagem.
function resolverChatId (key, kind) {
  if (kind === 'direct') return key.remoteJidAlt || key.remoteJid
  return key.remoteJid
}

// A admissão usa o mesmo endereço do evento canônico sem construir mídia ou
// aprender contatos de mensagens que serão recusadas na borda.
export function chatIdDoEvento (event) {
  if (!event?.key) return event?.groupJid || event?.chatJid || event?.id
  return resolverChatId(event.key, resolverChatKind(event.key))
}

// O texto que a pessoa escreveu — inclusive quando ela escreveu na LEGENDA de
// uma foto, vídeo ou documento.
//
// Isto não é detalhe: mandar a foto com "/fig" embaixo é a forma mais natural
// de usar um comando de mídia, e era o caso em que o bot ficava mudo. A legenda
// nunca chegava ao evento canônico, então `textoCasaComando` recebia
// `undefined` e recusava antes de qualquer outra checagem — sem erro, sem
// registro, sem nada que ajudasse a entender. O código legado
// antigo já lia `node.caption`; só o motor não lia.
// O que a pessoa DISSE ao tocar num botão.
//
// O id vem primeiro, e o rótulo é a queda. O rótulo é escrito para ser lido
// ("⬇️ Baixar"); o id é o que o bot escreveu ao montar o botão, e é lá que
// cabe o comando inteiro, com argumento ("/play https://..."). Sem isso, o
// botão só conseguiria disparar comando sem argumento nenhum.
function textoDeResposta (msg) {
  const botao = msg?.buttonsResponseMessage
  if (botao) return botao.selectedButtonId || botao.selectedDisplayText || undefined
  const lista = msg?.listResponseMessage
  if (lista) return lista.singleSelectReply?.selectedRowId || lista.title || undefined
  const modelo = msg?.templateButtonReplyMessage
  if (modelo) return modelo.selectedId || modelo.selectedDisplayText || undefined
  const interativa = msg?.interactiveResponseMessage
  if (interativa) {
    // `paramsJson` é escrito pelo cliente do WhatsApp a partir do botão que o
    // bot mandou. Ilegível, cai no texto do corpo — nunca lança.
    try {
      const params = JSON.parse(interativa.nativeFlowResponseMessage?.paramsJson || '{}')
      const id = params?.id ?? params?.button_id ?? params?.selected_id
      if (typeof id === 'string' && id.trim()) return id.trim()
    } catch {}
    if (typeof interativa.body?.text === 'string' && interativa.body.text) return interativa.body.text
  }
  return undefined
}

// O TOQUE NUM BOTÃO, por inteiro — e não só o id.
//
// `textoDeResposta` tira dali o id e descarta o resto, porque para ACIONAR um
// comando o id basta: ele é o texto que o bot escreveu quando montou o botão.
// Mas quem está escrevendo um comando com botões precisa ver o que chegou de
// verdade — qual das quatro formas veio, que rótulo a pessoa leu, que posição
// ela tocou e, no carrossel, qual card. Sem isso, montar um botão é tentativa
// e erro contra uma caixa fechada, que foi exatamente como eu descobri que
// faltava a quarta forma (`templateButtonReplyMessage`) quando o botão do
// carrossel não fazia nada.
//
// Tudo aqui é endereçamento e rótulo: nenhuma chave de mídia, nenhum segredo.
// Por isso pode atravessar para o motor, ao contrário do nó cru.
function construirRespostaDeBotao (msg) {
  if (!msg) return undefined
  const limpar = (alvo) => {
    const saida = {}
    for (const [chave, valor] of Object.entries(alvo)) {
      // Campo ausente não vira string vazia nem null: ausente fica ausente, e
      // o marcador aparece literal na resposta — que é o sinal de erro desta
      // base, e não um buraco silencioso no meio do texto.
      if (valor !== undefined && valor !== null && valor !== '') saida[chave] = valor
    }
    return Object.keys(saida).length ? saida : undefined
  }

  const classico = msg.buttonsResponseMessage
  if (classico) {
    return limpar({ forma: 'botão', id: classico.selectedButtonId, texto: classico.selectedDisplayText })
  }
  const lista = msg.listResponseMessage
  if (lista) {
    return limpar({
      forma: 'lista',
      id: lista.singleSelectReply?.selectedRowId,
      texto: lista.title,
      descricao: lista.description
    })
  }
  const modelo = msg.templateButtonReplyMessage
  if (modelo) {
    return limpar({
      forma: 'modelo',
      id: modelo.selectedId,
      texto: modelo.selectedDisplayText,
      // A posição do botão e, no carrossel, qual card foi tocado. É o que
      // permite "o terceiro card" ser uma informação, e não um palpite.
      indice: modelo.selectedIndex,
      card: modelo.selectedCarouselCardIndex
    })
  }
  const interativa = msg.interactiveResponseMessage
  if (interativa) {
    let id
    try {
      const params = JSON.parse(interativa.nativeFlowResponseMessage?.paramsJson || '{}')
      const achado = params?.id ?? params?.button_id ?? params?.selected_id
      if (typeof achado === 'string' && achado.trim()) id = achado.trim()
    } catch { /* paramsJson ilegível: o id fica ausente, o resto continua */ }
    return limpar({ forma: 'fluxo', id, texto: interativa.body?.text })
  }
  return undefined
}

function extrairTexto (msg) {
  if (!msg) return undefined
  if (typeof msg.extendedTextMessage?.text === 'string') return msg.extendedTextMessage.text
  if (typeof msg.conversation === 'string') return msg.conversation
  // Áudio não tem legenda; os outros três têm.
  for (const campo of ['imageMessage', 'videoMessage', 'documentMessage']) {
    const legenda = msg[campo]?.caption
    if (typeof legenda === 'string' && legenda) return legenda
  }
  return textoDeResposta(msg)
}

// mediaRef só existe pra mensagem com mídia de verdade — o node cru
// (imageMessage/videoMessage/audioMessage) carrega mediaKey/directPath, que
// NUNCA pode virar JSON solto. Vira um token opaco (mediaRefCache) que só
// este mesmo processo consegue resolver de volta.
//
// desembrulhar() só abre ephemeralMessage/deviceSentMessage/
// documentWithCaptionMessage — NÃO abre viewOnceMessage/viewOnceMessageV2/
// viewOnceMessageV2Extension. Pra visu única, quem abre esse envelope é
// acharVisuUnica() (visu.js), usado só para ler tipo e legenda (dadosDaMidia).
function construirMediaRefInline (msg, tipo) {
  const campo = `${tipo}Message`
  const node = msg?.[campo]
  if (!node) return undefined
  return mediaRefCache.criar({ node, tipo, interno: msg })
}

// Visualização única NÃO vira token: a recuperação foi retirada (a Meta mudou
// o tratamento desses arquivos), e um token aqui deixaria figurinha, acervo ou
// conexão servirem de recuperação disfarçada. O `kind` 'view_once' continua,
// porque o gatilho (anti-visualização única) depende dele.
function construirMediaRef (msg, kind) {
  if (kind === 'view_once') return undefined
  if (kind === 'image' || kind === 'video' || kind === 'audio' || kind === 'sticker') {
    return construirMediaRefInline(msg, kind)
  }
  return undefined
}

// O nó de mídia da mensagem, para ler dele o que NÃO é segredo: o tipo real e a
// legenda original. Fica separado do token de propósito — o token continua
// opaco, e `mediaKey`/`directPath` continuam só na memória do gateway.
//
// O tipo importa porque `message.kind` de uma visualização única é literalmente
// 'view_once': não diz se é foto, vídeo ou áudio, e um modelo que fala da mídia
// precisa dizer. A legenda importa porque é o que a pessoa escreveu junto com
// a mídia. Vale também para visu única, que não tem token mas tem tipo e
// legenda.
function dadosDaMidia (msgBruta, msg, kind, marcadaComoViewOnce) {
  if (kind === 'view_once') {
    const achado = acharVisuUnica(msgBruta, marcadaComoViewOnce)
    return achado ? { mediaKind: achado.tipo, caption: achado.node?.caption } : null
  }
  if (kind === 'image' || kind === 'video' || kind === 'audio') {
    const node = msg?.[`${kind}Message`]
    return node ? { mediaKind: kind, caption: node.caption } : null
  }
  return null
}

// Varre os campos da mensagem procurando contextInfo.quotedMessage — mesma
// ideia de acharCitacaoGenerica, mas devolvendo só
// endereçamento (nunca o conteúdo da mídia citada, que não precisa vazar
// pro motor).
// De qual CANAL uma mensagem foi encaminhada. O WhatsApp põe isso em
// `contextInfo.forwardedNewsletterMessageInfo` do nó de conteúdo; olha todos os
// nós, porque o nome do nó muda com o tipo da mensagem (texto, foto, vídeo...).
export function acharCanalEncaminhado (msg) {
  if (!msg || typeof msg !== 'object') return null
  const internas = [msg, desembrulhar(msg)].filter(Boolean)
  for (const interna of internas) {
    for (const [chave, node] of Object.entries(interna)) {
      if (chave === 'messageContextInfo') continue
      const info = node?.contextInfo?.forwardedNewsletterMessageInfo
      if (info?.newsletterJid) {
        return {
          jid: String(info.newsletterJid),
          name: typeof info.newsletterName === 'string' ? info.newsletterName : '',
          ...(info.serverMessageId != null ? { serverMessageId: Number(info.serverMessageId) } : {})
        }
      }
    }
  }
  return null
}

// O WhatsApp costuma tirar o contextInfo da mensagem CITADA, e com ele some o
// canal de origem. Por isso o canal é guardado quando a mensagem encaminhada
// CHEGA (id da mensagem → canal) e consultado quando alguém responde a ela.
const canalPorMensagem = new Map()
const LIMITE_CANAIS = 500
function guardarCanalDaMensagem (id, canal) {
  if (!id || !canal) return
  canalPorMensagem.delete(id)
  canalPorMensagem.set(id, canal)
  while (canalPorMensagem.size > LIMITE_CANAIS) canalPorMensagem.delete(canalPorMensagem.keys().next().value)
}
export function _canalGuardado (id) { return canalPorMensagem.get(id) }
export function _guardarCanalParaTeste (id, canal) { guardarCanalDaMensagem(id, canal) }

// O conteúdo BRUTO de uma mensagem, para o comando que mostra tudo o que ela
// trouxe (texto e metadados). Campos que dão acesso à mídia (chaves, caminhos,
// hashes, miniatura) NÃO saem daqui: o motor nunca recebe o segredo da mídia.
const CAMPOS_SECRETOS = new Set(['mediaKey', 'directPath', 'url', 'fileEncSha256', 'fileSha256', 'jpegThumbnail', 'thumbnailDirectPath', 'thumbnailSha256', 'thumbnailEncSha256', 'streamingSidecar', 'mediaKeyTimestamp', 'staticUrl', 'handle'])
function limparParaMostrar (valor, fundo = 0) {
  if (valor == null || typeof valor === 'boolean' || typeof valor === 'number') return valor
  if (typeof valor === 'bigint') return String(valor)
  if (typeof valor === 'string') return valor.length > 3000 ? `${valor.slice(0, 3000)}… (cortado, ${valor.length} caracteres)` : valor
  if (valor instanceof Uint8Array) return `<${valor.length} bytes>`
  if (fundo > 8) return '<fundo demais>'
  if (Array.isArray(valor)) return valor.slice(0, 50).map((v) => limparParaMostrar(v, fundo + 1))
  if (typeof valor === 'object') {
    // Número de 64 bits do protobuf ({ low, high, unsigned }).
    if (typeof valor.low === 'number' && typeof valor.high === 'number') {
      try { return String(typeof valor.toString === 'function' && valor.toString !== Object.prototype.toString ? valor.toString() : valor.low) } catch { return valor.low }
    }
    const saida = {}
    for (const [k, v] of Object.entries(valor)) {
      if (CAMPOS_SECRETOS.has(k)) continue
      saida[k] = limparParaMostrar(v, fundo + 1)
    }
    return saida
  }
  return String(valor)
}
const LIMITE_BRUTO = 12000
export function brutoDaCitacao (contextInfo, canalGuardado) {
  try {
    const { quotedMessage, ...infoDaResposta } = contextInfo || {}
    const objeto = {
      mensagemMarcada: limparParaMostrar(quotedMessage),
      metadadosDaMarcacao: limparParaMostrar(infoDaResposta),
      ...(canalGuardado ? { canalGuardadoQuandoChegou: canalGuardado } : {})
    }
    const texto = JSON.stringify(objeto, null, 2)
    return texto.length > LIMITE_BRUTO ? `${texto.slice(0, LIMITE_BRUTO)}\n… (cortado, ${texto.length} caracteres)` : texto
  } catch {
    return undefined
  }
}

function construirQuotedRef (msg) {
  if (!msg) return undefined
  for (const [chave, node] of Object.entries(msg)) {
    if (chave === 'messageContextInfo') continue
    const contextInfo = node?.contextInfo
    if (contextInfo?.quotedMessage) {
      // O TEXTO da citação entra; a MÍDIA dela continua fora (só o token opaco,
      // em quotedMediaRef). São coisas diferentes: texto de uma mensagem que o
      // bot já recebeu não é segredo, e sem ele um comando como "/dow" marcando
      // uma mensagem com link não tem de onde tirar o link.
      const textoCitado = extrairTexto(desembrulhar(contextInfo.quotedMessage) || contextInfo.quotedMessage)
      return {
        provider: 'zapo',
        remoteJid: undefined,
        id: contextInfo.stanzaId,
        // Mesmo problema do mentionedJid: o autor da citação pode vir como LID.
        participant: lidMap.paraTelefone(contextInfo.participant) || contextInfo.participant,
        ...(typeof textoCitado === 'string' && textoCitado ? { text: textoCitado } : {}),
        // Se a mensagem marcada veio de um canal, o id do canal vai junto: é o
        // que o comando de "id do canal" devolve. `forms` diz o que chegou,
        // para o aviso de "não achei canal" poder ser específico.
        ...(() => {
          const canal = acharCanalEncaminhado(contextInfo.quotedMessage) || canalPorMensagem.get(contextInfo.stanzaId)
          return canal ? { channel: canal } : {}
        })(),
        raw: brutoDaCitacao(contextInfo, canalPorMensagem.get(contextInfo.stanzaId)),
        forms: Object.keys(desembrulhar(contextInfo.quotedMessage) || contextInfo.quotedMessage || {}).slice(0, 6)
      }
    }
  }
  return undefined
}

// A mídia dentro da mensagem CITADA (figurinha, foto, vídeo, áudio).
//
// O motor recebe apenas um TOKEN opaco (mesma proteção do mediaRef da
// mensagem atual): quem consegue trocar o token pela mídia é só o processo
// que o criou, e o segredo (mediaKey, directPath) nunca sai daqui.
//
// Visualização única citada NÃO ganha token: a recuperação foi retirada (a
// Meta mudou o tratamento desses arquivos), e responder uma visu única com
// /converter ou /roubar seria recuperação disfarçada. Sai só o rótulo, o tipo
// e a legenda, sem `token`, e toda ação que exige mídia lê `token`.
function construirQuotedMediaRef (msg) {
  if (!msg) return undefined
  for (const [chave, node] of Object.entries(msg)) {
    if (chave === 'messageContextInfo') continue
    const citada = node?.contextInfo?.quotedMessage
    if (!citada) continue
    // Duas perguntas diferentes, feitas em ordem:
    //   1. a mídia citada é visualização única DE VERDADE? (sem forçar a flag)
    //   2. se não é, ainda assim existe mídia ali?
    // Antes só existia a segunda, com o resultado rotulado `view_once` sempre —
    // então uma foto comum citada viajava mentindo o tipo. O rótulo agora diz a
    // verdade.
    const visu = acharVisuUnica(citada, false)
    if (visu) {
      return {
        kind: 'view_once',
        mediaKind: visu.tipo,
        ...(typeof visu.node?.caption === 'string' && visu.node.caption ? { caption: visu.node.caption } : {})
      }
    }
    // A figurinha citada entra por um caminho PRÓPRIO, e não pela busca de
    // visualização única. `acharVisuUnica` fala de visu única: carregar
    // figurinha para dentro dela misturaria dois assuntos, e um dia alguém
    // teria uma figurinha tratada como mídia que some depois de aberta.
    //
    // Isto é o que faz "/converter png" e "/roubar" existirem: os dois
    // trabalham em cima de uma figurinha RESPONDIDA, e até agora não havia
    // token nenhum para ela.
    const figurinha = desembrulhar(citada)?.stickerMessage
    if (figurinha) {
      return {
        token: mediaRefCache.criar({ node: figurinha, tipo: 'sticker', interno: desembrulhar(citada) }),
        kind: 'media',
        mediaKind: 'sticker'
      }
    }
    const achado = acharVisuUnica(citada, true)
    if (achado) {
      return {
        token: mediaRefCache.criar({ node: achado.node, tipo: achado.tipo, interno: achado.interno }),
        kind: 'media',
        mediaKind: achado.tipo,
        ...(typeof achado.node?.caption === 'string' && achado.node.caption ? { caption: achado.node.caption } : {})
      }
    }
  }
  return undefined
}

// Quem a mensagem menciona (@fulano). É o que torna possível um comando agir
// sobre um TERCEIRO — "/adv @fulano", "/promover @fulano" — em vez de só sobre
// quem escreveu. Sem isso, a família inteira de comandos de moderação dos bots
// de referência não tem como existir no motor.
// Vem em contextInfo.mentionedJid do nó de texto estendido, e é traduzido de
// LID para telefone quando o par já foi visto antes (ver src/lidMap.js): o
// WhatsApp entrega a menção num formato só, às vezes o identificador interno,
// e sem traduzir ela não casaria com o id gravado nas variáveis. Um LID nunca
// visto volta como veio — nunca se inventa um número.
function construirMencoes (msg) {
  if (!msg) return undefined
  for (const [chave, node] of Object.entries(msg)) {
    if (chave === 'messageContextInfo') continue
    const mencionados = node?.contextInfo?.mentionedJid
    if (Array.isArray(mencionados) && mencionados.length) {
      const ids = mencionados
        .filter((jid) => typeof jid === 'string' && jid)
        .map((jid) => lidMap.paraTelefone(jid))
        .filter(Boolean)
      if (ids.length) return ids
    }
  }
  return undefined
}

function construirProviderRef (key) {
  return {
    provider: 'zapo',
    remoteJid: key.remoteJid,
    id: key.id,
    participant: key.participant,
    participantAlt: key.participantAlt,
    remoteJidAlt: key.remoteJidAlt,
    senderDevice: key.senderDevice,
    fromMe: key.fromMe
  }
}

// O nome de exibição vem do atributo `notify` da stanza: é texto escolhido por
// quem enviou, então chega livre. Corta caractere de controle (que bagunçaria a
// mensagem de saída) e limita o tamanho. Nada aqui vira caminho, comando nem
// decisão de permissão — só entra em saudação.
//
// A limpeza compara codepoint em vez de usar classe de caractere. O padrão
// equivalente escrito com os bytes crus (como em mediaLibrary.js) grava um NUL
// dentro do arquivo-fonte: o arquivo passa a contar como binário para o git e
// basta uma ferramenta normalizar aquilo para o saneador virar outra coisa em
// silêncio. Aconteceu escrevendo justamente esta função.
function semControle (texto) {
  let saida = ''
  for (const caractere of texto) {
    const codigo = caractere.codePointAt(0)
    if (codigo > 31 && codigo !== 127) saida += caractere
  }
  return saida
}

function nomeExibido (event) {
  const bruto = event?.pushName
  if (typeof bruto !== 'string') return null
  const limpo = semControle(bruto).trim()
  return limpo ? limpo.slice(0, 60) : null
}

// O nome de quem enviou, resolvido de forma CONFIÁVEL.
//
// O WhatsApp não manda `pushName` em toda mensagem — mas o nome de exibição
// quase não muda, então lembrar o último que passou resolve o resto. É o que
// tira {{sender.name}} da categoria "às vezes funciona": depois da primeira
// mensagem de alguém, o nome vale sempre, inclusive em grupo.
//
// A mensagem atual sempre ganha do lembrado: se a pessoa trocou de nome, é
// este o momento em que se descobre.
function resolverNome (event, senderId) {
  const agora = nomeExibido(event)
  if (agora) {
    // Guardar aqui (e não só no caminho de conversa direta, como antes) é o
    // que faz o nome de quem fala em GRUPO ser lembrado.
    try { registrarContato(senderId, agora) } catch {}
    return agora
  }
  try { return nomeDe(senderId) } catch { return null }
}

export function construirEventoDeMensagem (event, { accountId, recebidoEmMs, botId }) {
  const key = event.key || {}
  // Toda mensagem que passa ensina um par LID<->telefone. É de graça: os dois
  // formatos já vêm na chave, e é o que faz a menção funcionar depois.
  try { lidMap.aprenderDaChave(key) } catch {}
  const chatKind = resolverChatKind(key)
  const chatId = chatIdDoEvento(event)
  const senderId = resolverSenderId(key)
  const msgBruta = event.message
  const msg = desembrulhar(msgBruta) || msgBruta
  const kind = classificarMensagem(msgBruta, { marcadaComoViewOnce: key.isViewOnce === true })
  const nomeDeQuemEnviou = resolverNome(event, senderId)
  // `fromMe` do WhatsApp mistura duas coisas: mensagem que o BOT produziu e
  // mensagem que uma PESSOA digitou no celular do bot. Só este processo sabe a
  // diferença — ele recebeu o id de volta ao enviar. Sem isso, impedir o laço
  // (necessário) e ignorar o dono (indesejado) viram a mesma regra.
  const authoredByBot = enviadas.foiEnviadaPorNos(key.id)

  const mensagem = { kind }
  // Sem amarrar a `kind === 'text'`: uma foto com legenda É uma mensagem com
  // texto, e é assim que se usa comando de mídia. O campo só não aparece quando
  // não há texto nenhum — nunca vira string vazia, que casaria com `prefix`.
  const texto = extrairTexto(msg)
  if (typeof texto === 'string' && texto) mensagem.text = texto
  const mediaRef = construirMediaRef(msg, kind)
  if (mediaRef) mensagem.mediaRef = mediaRef
  // Fora do `if (mediaRef)`: visu única não tem token, mas tipo e legenda
  // continuam valendo para a classificação e os modelos.
  if (mediaRef || kind === 'view_once') {
    const dados = dadosDaMidia(msgBruta, msg, kind, key.isViewOnce === true)
    if (dados?.mediaKind) mensagem.mediaKind = dados.mediaKind
    if (typeof dados?.caption === 'string' && dados.caption) mensagem.mediaCaption = dados.caption
  }
  try { guardarCanalDaMensagem(key.id, acharCanalEncaminhado(msg)) } catch {}
  const quotedRef = construirQuotedRef(msg)
  if (quotedRef) mensagem.quotedRef = quotedRef
  // O toque no botão, por inteiro. Fica em campo próprio porque o TEXTO da
  // mensagem já é o id do botão (é o que a aciona), e misturar os dois
  // esconderia a diferença entre o que a pessoa leu e o que o bot recebeu.
  const respostaDeBotao = construirRespostaDeBotao(msg)
  if (respostaDeBotao) mensagem.buttonReply = respostaDeBotao
  const mencoes = construirMencoes(msg)
  if (mencoes) mensagem.mentions = mencoes
  let quotedMediaRef = construirQuotedMediaRef(msg)
  // Toque num botão não carrega a mídia a que a escolha se referia: devolve a
  // que estava marcada quando os botões foram mandados.
  if (!quotedMediaRef && respostaDeBotao) quotedMediaRef = midiaDosBotoes.buscar(chatId)
  if (quotedMediaRef) mensagem.quotedMediaRef = quotedMediaRef

  return {
    provider: 'zapo',
    accountId,
    eventId: calcularEventId({ accountId, chatId, senderId, providerMessageId: key.id }),
    occurredAt: new Date((event.timestampSeconds ?? (recebidoEmMs ?? Date.now()) / 1000) * 1000).toISOString(),
    replay: event.offline === true,
    receivedAtMs: recebidoEmMs ?? Date.now(),
    chat: { id: chatId, kind: chatKind },
    // `pushName` é o nome que a própria pessoa escolheu exibir. NEM SEMPRE
    // chega, por isso entra só quando existe: sem o campo, {{sender.name}}
    // fica literal no texto em vez de mandar saudação com um buraco no meio.
    sender: nomeDeQuemEnviou
      ? { id: senderId, authoredBySelf: key.fromMe === true, authoredByBot, name: nomeDeQuemEnviou }
      : { id: senderId, authoredBySelf: key.fromMe === true, authoredByBot },
    // `bot` é o número da PRÓPRIA conta, que só este lado conhece — accountId
    // é o id da instância (um UUID), não serve para se apresentar a ninguém.
    // Ausente quando a sessão ainda não expôs as credenciais: {{bot.id}} fica
    // literal, em vez de mandar um UUID no lugar de um telefone.
    ...(botId ? { bot: { id: botId } } : {}),
    message: mensagem,
    providerRef: construirProviderRef(key)
  }
}

// message_unavailable NUNCA carrega event.message (confirmado no tipo real,
// WaIncomingUnavailableMessageEvent não tem esse campo) — por isso não tem
// texto nem mediaRef possível, só o fato de que algo chegou e não pôde ser
// processado.
export function construirEventoDeIndisponivel (event, { accountId, recebidoEmMs, botId }) {
  const key = event.key || {}
  const chatKind = resolverChatKind(key)
  const chatId = chatIdDoEvento(event)
  const senderId = resolverSenderId(key)

  return {
    provider: 'zapo',
    accountId,
    eventId: calcularEventId({ accountId, chatId, senderId, providerMessageId: key.id }),
    occurredAt: new Date((event.timestampSeconds ?? (recebidoEmMs ?? Date.now()) / 1000) * 1000).toISOString(),
    replay: event.offline === true,
    receivedAtMs: recebidoEmMs ?? Date.now(),
    chat: { id: chatId, kind: chatKind },
    sender: { id: senderId, authoredBySelf: key.fromMe === true, authoredByBot: enviadas.foiEnviadaPorNos(key.id) },
    ...(botId ? { bot: { id: botId } } : {}),
    message: { kind: 'unavailable' },
    providerRef: construirProviderRef(key)
  }
}

// EVENTO DE GRUPO (porteiro):
// Tradução do WaGroupEvent da biblioteca Zapo para o modelo canônico.
//
// O evento não é uma mensagem: não possui texto digitado, anexo nem comando.
// Ele descreve ações estruturais ocorridas na porta do grupo: entradas (add),
// saídas (remove), promoções (promote), rebaixamentos (demote) e alteração
// do nome do grupo (subject).
//
// Quem provocou o evento é `authorJid` (o sender); os afetados pela ação
// estão em `participants` (os alvos de moderação).
export function construirEventoDeGrupo (event, { accountId, recebidoEmMs, botId }) {
  const groupJid = chatIdDoEvento(event)
  const authorJid = event.authorJid || event.author

  if (event.authorJidAlt) {
    try { lidMap.registrarPar(authorJid, event.authorJidAlt) } catch {}
  }

  // A ARMADILHA DO PARTICIPANTE:
  // Conforme levantado no PASSO-ZERO, o campo `jid` de WaGroupEventParticipant
  // é "LID or PN" — ambíguo por definição da biblioteca. Se um participante
  // entrar identificado pelo seu LID interno e a lista branca da automação
  // contiver o número de telefone (ou o oposto), a comparação falharia calada.
  //
  // Para evitar que o porteiro expulse quem está na lista ou ignore quem não está,
  // aprendemos qualquer par imediato (lidJid + phoneJid) e normalizamos
  // o identificador pelo lidMap persistido.
  const participantesBrutos = Array.isArray(event.participants) ? event.participants : []
  const participants = participantesBrutos.map((p) => {
    if (typeof p === 'string') {
      const tel = p.endsWith('@s.whatsapp.net') ? p : lidMap.paraTelefone(p)
      const phoneJid = (tel && tel.endsWith('@s.whatsapp.net')) ? tel : undefined
      const lidJid = p.endsWith('@lid') ? p : undefined
      return { id: phoneJid || p, rawJid: p, phoneJid, lidJid, role: undefined, isAdmin: false }
    }
    const rawJid = p.jid || p.id
    const candidatoLid = [p.lidJid, p.lid, rawJid].find((x) => typeof x === 'string' && x.endsWith('@lid')) || null
    const candidatoPhone = [p.phoneJid, p.phone, rawJid].find((x) => typeof x === 'string' && x.endsWith('@s.whatsapp.net')) || null

    if (candidatoLid && candidatoPhone && candidatoLid !== candidatoPhone) {
      try { lidMap.registrarPar(candidatoLid, candidatoPhone) } catch {}
    }

    const phoneJid = candidatoPhone || (candidatoLid ? lidMap.paraTelefone(candidatoLid) : (rawJid ? lidMap.paraTelefone(rawJid) : null))
    const lidJid = candidatoLid || (rawJid && rawJid.endsWith('@lid') ? rawJid : null)
    const id = (phoneJid && phoneJid.endsWith('@s.whatsapp.net') ? phoneJid : null) || phoneJid || rawJid

    const role = p.role
    const isAdmin = role === 'admin' || role === 'superadmin'

    return {
      id,
      rawJid,
      phoneJid: phoneJid || undefined,
      lidJid: lidJid || undefined,
      role,
      isAdmin,
      ...(p.displayName ? { displayName: p.displayName } : {}),
      ...(p.expirationSeconds !== undefined ? { expirationSeconds: p.expirationSeconds } : {})
    }
  })

  const senderId = lidMap.paraTelefone(authorJid) || authorJid
  const authoredBySelf = botId ? (senderId === botId || authorJid === botId) : false
  const nomeDeQuemEnviou = resolverNome(event, senderId)

  const action = event.action
  // Sem horário do provedor, a espera na admissão não pode mudar a identidade
  // do evento: o instante de recebimento foi capturado antes de enfileirar.
  const timestampSeconds = event.timestampSeconds ?? event.timestamp ?? Math.floor((recebidoEmMs ?? Date.now()) / 1000)

  // Deduplicação determinística:
  // Como não há providerMessageId (key.id), a chave é calculada a partir
  // da conta, do grupo, da ação, dos alvos e do timestamp.
  const eventId = calcularEventIdDeGrupo({
    accountId,
    groupJid,
    action,
    participants,
    timestampSeconds,
    subject: event.subject || ''
  })

  return {
    provider: 'zapo',
    accountId,
    eventId,
    occurredAt: new Date(timestampSeconds * 1000).toISOString(),
    replay: event.offline === true,
    receivedAtMs: recebidoEmMs ?? Date.now(),
    chat: {
      id: groupJid,
      kind: 'group'
    },
    sender: nomeDeQuemEnviou
      ? { id: senderId, authoredBySelf, authoredByBot: false, name: nomeDeQuemEnviou }
      : { id: senderId, authoredBySelf, authoredByBot: false },
    ...(botId ? { bot: { id: botId } } : {}),
    group: {
      action,
      author: senderId,
      participants,
      ...(typeof event.subject === 'string' && event.subject ? { subject: event.subject } : {}),
      ...(typeof event.description === 'string' && event.description ? { description: event.description } : {})
    },
    providerRef: {
      provider: 'zapo',
      groupJid,
      authorJid: event.authorJid,
      action
    }
  }
}
