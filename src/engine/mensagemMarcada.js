// Leitura da MENSAGEM MARCADA (a que um comando responde): o que ela mostra,
// o que dá para tocar nela e que mídia traz. Serve para `{{quoted.*}}`.
//
// Regra de segurança, valendo para tudo aqui: nada que dê acesso à mídia sai
// deste módulo (chave, caminho, hash, miniatura e o endereço do arquivo). O
// link de um BOTÃO é outra coisa — é o que a pessoa toca — e sai.
import { desembrulhar } from '../visu.js'

const SEMPRE_SECRETOS = new Set(['mediaKey', 'directPath', 'fileEncSha256', 'fileSha256', 'jpegThumbnail', 'thumbnailDirectPath', 'thumbnailSha256', 'thumbnailEncSha256', 'streamingSidecar', 'mediaKeyTimestamp', 'staticUrl', 'handle'])

// `url` só é segredo quando o objeto é um ARQUIVO.
const MARCAS_DE_ARQUIVO = ['mediaKey', 'directPath', 'fileSha256', 'fileEncSha256', 'mimetype']
const ehArquivo = (objeto) => MARCAS_DE_ARQUIVO.some((marca) => Object.hasOwn(objeto, marca) && objeto[marca] != null)

// Campos que chegam como JSON dentro de uma string (os botões interativos).
const CAMPOS_JSON = new Set(['buttonParamsJson', 'paramsJson', 'messageParamsJson'])
const LIMITE_JSON = 20000
const LIMITE_STRING = 3000
// Só uma proteção contra recursão sem fim: um carrossel é fundo por natureza,
// e quem limita o tamanho é LIMITE_BRUTO.
const FUNDO_MAXIMO = 40
export const LIMITE_BRUTO = 60000

function lerJson (texto) {
  if (typeof texto !== 'string' || !texto || texto.length > LIMITE_JSON) return null
  try {
    const valor = JSON.parse(texto)
    return valor && typeof valor === 'object' ? valor : null
  } catch {
    return null
  }
}

// Número de 64 bits do protobuf ({ low, high }) ou número comum.
function numero (valor) {
  if (typeof valor === 'number') return valor
  if (typeof valor === 'bigint') return Number(valor)
  if (valor && typeof valor.low === 'number' && typeof valor.high === 'number') {
    return valor.high * 4294967296 + (valor.low >>> 0)
  }
  const n = Number(valor)
  return Number.isFinite(n) ? n : undefined
}

export function limparParaMostrar (valor, fundo = 0) {
  if (valor == null || typeof valor === 'boolean' || typeof valor === 'number') return valor
  if (typeof valor === 'bigint') return String(valor)
  if (typeof valor === 'string') return valor.length > LIMITE_STRING ? `${valor.slice(0, LIMITE_STRING)}… (cortado, ${valor.length} caracteres)` : valor
  if (valor instanceof Uint8Array) return `<${valor.length} bytes>`
  if (fundo > FUNDO_MAXIMO) return '<fundo demais>'
  if (Array.isArray(valor)) return valor.slice(0, 50).map((v) => limparParaMostrar(v, fundo + 1))
  if (typeof valor === 'object') {
    if (typeof valor.low === 'number' && typeof valor.high === 'number') return String(numero(valor))
    const arquivo = ehArquivo(valor)
    const saida = {}
    for (const [k, v] of Object.entries(valor)) {
      if (SEMPRE_SECRETOS.has(k) || (arquivo && k === 'url')) continue
      const json = CAMPOS_JSON.has(k) ? lerJson(v) : null
      saida[k] = limparParaMostrar(json ?? v, fundo + 1)
    }
    return saida
  }
  return String(valor)
}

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

// O conteúdo por dentro dos envelopes. Mensagem com botão costuma viajar
// embrulhada em visualização única, que `desembrulhar` não abre.
function conteudo (msg) {
  let atual = msg
  let visualizacaoUnica = false
  for (let i = 0; i < 5 && atual; i++) {
    const aberto = desembrulhar(atual) || atual
    const envelope = aberto.viewOnceMessage || aberto.viewOnceMessageV2 || aberto.viewOnceMessageV2Extension
    if (!envelope?.message) return { msg: aberto, visualizacaoUnica }
    visualizacaoUnica = true
    atual = envelope.message
  }
  return { msg: atual || {}, visualizacaoUnica }
}

const modeloDe = (msg) => msg?.templateMessage?.hydratedTemplate || msg?.templateMessage?.hydratedFourRowTemplate
const interativaDe = (msg) => msg?.interactiveMessage || msg?.templateMessage?.interactiveMessageTemplate
const enqueteDe = (msg) => msg?.pollCreationMessage || msg?.pollCreationMessageV2 || msg?.pollCreationMessageV3
const juntar = (partes) => partes.filter((p) => typeof p === 'string' && p.trim()).join('\n') || undefined

// O texto que a mensagem MOSTRA, quando ela não é texto nem legenda.
export function corpoDaMensagem (mensagem) {
  const { msg } = conteudo(mensagem)
  const interativa = interativaDe(msg)
  if (interativa) return juntar([interativa.header?.title, interativa.header?.subtitle, interativa.body?.text, interativa.footer?.text])
  const botoes = msg.buttonsMessage
  if (botoes) return juntar([botoes.text, botoes.contentText, botoes.footerText])
  const lista = msg.listMessage
  if (lista) return juntar([lista.title, lista.description, lista.footerText])
  const modelo = modeloDe(msg)
  if (modelo) return juntar([modelo.hydratedTitleText, modelo.hydratedContentText, modelo.hydratedFooterText])
  const enquete = enqueteDe(msg)
  if (enquete) return juntar([enquete.name, ...(enquete.options || []).map((o) => `- ${o.optionName}`)])
  return undefined
}

function linha (rotulo, destino, prefixo = '') {
  return `${prefixo}${rotulo || '(sem rótulo)'}${destino ? ` → ${destino}` : ''}`
}

function linhasDasSecoes (secoes, prefixo, chaveDoId) {
  const saida = []
  for (const secao of secoes || []) {
    for (const item of secao?.rows || []) saida.push(linha(item.title, item[chaveDoId], `${prefixo}${secao.title ? `${secao.title} · ` : ''}`))
  }
  return saida
}

function linhasDoFluxo (botoes, prefixo) {
  const saida = []
  for (const botao of botoes || []) {
    const dados = lerJson(botao?.buttonParamsJson ?? botao?.paramsJson) || {}
    if (Array.isArray(dados.sections)) {
      saida.push(linha(dados.title, 'abre lista', prefixo))
      saida.push(...linhasDasSecoes(dados.sections, `${prefixo}  `, 'id'))
      continue
    }
    const destino = dados.url ? `link ${dados.url}`
      : dados.copy_code ? `copia ${dados.copy_code}`
        : dados.phone_number ? `liga ${dados.phone_number}`
          : dados.id ? `id ${dados.id}` : botao?.name
    saida.push(linha(dados.display_text || dados.title, destino, prefixo))
  }
  return saida
}

function linhasDaInterativa (interativa, prefixo) {
  const saida = linhasDoFluxo(interativa.nativeFlowMessage?.buttons, prefixo)
  const cards = interativa.carouselMessage?.cards || []
  cards.forEach((card, i) => saida.push(...linhasDaInterativa(card, `${prefixo}card ${i + 1} · `)))
  return saida
}

// Tudo o que dá para tocar, uma linha por item: "rótulo → o que acontece".
export function botoesDaMensagem (mensagem) {
  const { msg } = conteudo(mensagem)
  const saida = []
  const interativa = interativaDe(msg)
  if (interativa) saida.push(...linhasDaInterativa(interativa, ''))
  for (const botao of msg.buttonsMessage?.buttons || []) {
    if (botao.nativeFlowInfo) saida.push(...linhasDoFluxo([botao.nativeFlowInfo], ''))
    else saida.push(linha(botao.buttonText?.displayText, botao.buttonId ? `id ${botao.buttonId}` : ''))
  }
  const lista = msg.listMessage
  if (lista) {
    saida.push(...linhasDasSecoes(lista.sections, '', 'rowId').map((l) => l.replace(/ → /, ' → id ')))
  }
  for (const botao of modeloDe(msg)?.hydratedButtons || []) {
    const rapido = botao.quickReplyButton
    const link = botao.urlButton
    const ligacao = botao.callButton
    if (rapido) saida.push(linha(rapido.displayText, rapido.id ? `id ${rapido.id}` : ''))
    else if (link) saida.push(linha(link.displayText, link.url ? `link ${link.url}` : ''))
    else if (ligacao) saida.push(linha(ligacao.displayText, ligacao.phoneNumber ? `liga ${ligacao.phoneNumber}` : ''))
  }
  return saida.length ? saida.slice(0, 100).join('\n') : undefined
}

// O primeiro link entre os botões — para `{{quoted.link}}` quando o texto não tem.
export function linkDosBotoes (botoes) {
  return typeof botoes === 'string' ? /→ link (\S+)/.exec(botoes)?.[1] : undefined
}

const TIPOS_DE_MIDIA = [['imageMessage', 'image'], ['videoMessage', 'video'], ['ptvMessage', 'video'], ['audioMessage', 'audio'], ['stickerMessage', 'sticker'], ['documentMessage', 'document']]

function tamanhoLegivel (bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1048576) return `${Math.round(bytes / 102.4) / 10} KB`
  return `${Math.round(bytes / 104857.6) / 10} MB`
}

// A mídia da mensagem em poucos campos: o que é, quanto pesa, quanto dura.
export function midiaDaMensagem (mensagem, id) {
  const { msg, visualizacaoUnica } = conteudo(mensagem)
  const interativa = interativaDe(msg)
  const fontes = [msg, interativa?.header, msg.buttonsMessage, modeloDe(msg), ...(interativa?.carouselMessage?.cards || []).map((c) => c.header)]
  for (const fonte of fontes) {
    for (const [campo, tipo] of TIPOS_DE_MIDIA) {
      const no = fonte?.[campo]
      if (!no) continue
      const bytes = numero(no.fileLength)
      const segundos = numero(no.seconds)
      const unica = visualizacaoUnica || no.viewOnce === true
      const dados = {
        mediaKind: tipo,
        ...(no.mimetype ? { mimetype: String(no.mimetype) } : {}),
        ...(bytes ? { size: tamanhoLegivel(bytes) } : {})
      }
      const linhas = [
        `tipo: ${tipo}${no.mimetype ? ` (${no.mimetype})` : ''}`,
        dados.size ? `tamanho: ${dados.size}` : '',
        segundos ? `duração: ${segundos} s` : '',
        no.width && no.height ? `dimensões: ${no.width}x${no.height}` : '',
        no.fileName ? `arquivo: ${no.fileName}` : '',
        unica ? 'visualização única' : '',
        id ? `id: ${id}` : ''
      ]
      return { ...dados, media: linhas.filter(Boolean).join('\n') }
    }
  }
  return {}
}
