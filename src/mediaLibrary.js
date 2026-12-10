// Acervo de arquivos: imagens, áudios, vídeos, documentos e textos que o dono
// sobe uma vez e usa em qualquer comando — foto de produto, áudio de
// boas-vindas, PDF de cardápio.
//
// Fica em ~/.local/share/lcnwhatsapp/acervo, COMPARTILHADO entre instâncias,
// mesmo lugar e mesmo motivo de `modelos/` (Whisper): quem tem três números
// não deveria subir a mesma foto três vezes.
//
// FRONTEIRA: o motor nunca vê bytes daqui. Um documento de automação guarda
// só o id (`arquivo: 'a1b2c3'`); quem troca id por bytes é o gateway, na hora
// de enviar. É a mesma regra do token de mídia de conversa, por outro caminho.
//
// A única exceção é `textoDeConfig`: textos curtos da pasta `config/`, que são
// configuração do bot que a pessoa edita (o prefixo dos comandos, por exemplo).
//
// SEGURANÇA — o que este módulo garante, e por quê:
//   - O id é gerado aqui (hex aleatório), NUNCA derivado do nome que a pessoa
//     mandou. É o que fecha travessia de caminho: um arquivo chamado
//     "../../config.json" vira o id "9f2a..." e o nome original fica só como
//     rótulo na tela.
//   - O caminho final é conferido contra a pasta do acervo antes de qualquer
//     leitura ou escrita — cinto e suspensório sobre o id gerado.
//   - Só tipos conhecidos entram, e a extensão é derivada do tipo declarado,
//     nunca do nome original.
//   - Gravado 0600 e sem bit de execução. Nada aqui é executado em lugar
//     nenhum: os arquivos só são lidos para virar mensagem de WhatsApp.
//   - Tamanho por arquivo e cota total são verificados ANTES de gravar.
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { PASTA_LCN } from './instances/paths.js'
import { lerRuntime } from './runtime.js'

export const PASTA_ACERVO = path.join(PASTA_LCN, 'acervo')

// Sobrescrito só por teste, para nunca tocar o acervo real do usuário.
let pastaSobrescrita = null
const pastaBase = () => pastaSobrescrita || PASTA_ACERVO
const pastaArquivos = () => path.join(pastaBase(), 'arquivos')
const arqIndice = () => path.join(pastaBase(), 'index.json')

// Só o que o WhatsApp sabe enviar, mais texto (usado como resposta pronta).
// A extensão vem daqui, não do nome que veio junto com o arquivo.
export const TIPOS_ACEITOS = Object.freeze({
  'image/jpeg': { kind: 'image', ext: '.jpg' },
  'image/png': { kind: 'image', ext: '.png' },
  'image/webp': { kind: 'image', ext: '.webp' },
  'image/gif': { kind: 'image', ext: '.gif' },
  'video/mp4': { kind: 'video', ext: '.mp4' },
  'audio/mpeg': { kind: 'audio', ext: '.mp3' },
  'audio/ogg': { kind: 'audio', ext: '.ogg' },
  'audio/mp4': { kind: 'audio', ext: '.m4a' },
  'application/pdf': { kind: 'document', ext: '.pdf' },
  'text/plain': { kind: 'text', ext: '.txt' },
  // HTML entra como DOCUMENTO, e não como texto — a diferença não é detalhe.
  //
  // `kind: 'text'` manda o CONTEÚDO como mensagem na conversa (ver
  // gatewayExecutor: text vira `{type:'text'}`, o resto vira anexo). Com
  // `text`, mandar uma página despejaria as tags na conversa. O que se quer é
  // o ARQUIVO: quem recebe salva, abre no navegador, e o que ele faz dali em
  // diante — inclusive falar com alguma API — é com quem escreveu a página,
  // não com o bot.
  'text/html': { kind: 'document', ext: '.html' },
  // JSON entra como DOCUMENTO, pela mesma razão do HTML: o que se envia é o
  // arquivo, não o conteúdo despejado na conversa. Só entra JSON que PARSEIA
  // (ver `validarConteudo`), para que quem lê depois não tenha de tratar
  // arquivo quebrado.
  'application/json': { kind: 'document', ext: '.json' }
})

export const LIMITE_POR_ARQUIVO_BYTES = 32 * 1024 * 1024

// JSON é lido e reescrito INTEIRO, então tem um limite próprio, bem abaixo do
// de mídia. É padrão e não teto do sistema: quem precisa de mais sobe pela
// variável de ambiente.
export const LIMITE_JSON_PADRAO_BYTES = 1024 * 1024
export function limiteDeJson () {
  const bruto = Number(process.env.LCN_ACERVO_JSON_MAX_BYTES)
  return Number.isSafeInteger(bruto) && bruto > 0 ? bruto : LIMITE_JSON_PADRAO_BYTES
}

// LER O CONTEÚDO PARA DENTRO DO FLUXO (`acervo.read` com `content`). O texto
// atravessa para o motor e fica no histórico da execução, então o teto é bem
// menor que o do arquivo. Padrão, não teto do sistema: sobe pela variável.
export const LIMITE_LEITURA_PADRAO_BYTES = 64 * 1024
export const TIPOS_LEGIVEIS_NO_FLUXO = Object.freeze(['text/plain', 'application/json'])
export function limiteDeLeitura () {
  const bruto = Number(process.env.LCN_ACERVO_LER_MAX_BYTES)
  return Number.isSafeInteger(bruto) && bruto > 0 ? bruto : LIMITE_LEITURA_PADRAO_BYTES
}

// O que cada tipo precisa cumprir além de ser aceito. Hoje só o JSON: tem de
// caber no limite dele e parsear. A mensagem diz o motivo, porque quem manda
// pelo WhatsApp não vê o arquivo.
function validarConteudo (mimetype, buffer) {
  if (String(mimetype || '').toLowerCase() !== 'application/json') return
  const limite = limiteDeJson()
  if (buffer.length > limite) {
    throw new ErroDeAcervo(`JSON grande demais: o limite é ${limite} bytes.`)
  }
  try {
    // Estrito, como em `acervo.read`: `toString('utf8')` troca byte inválido por
    // U+FFFD e deixaria passar um arquivo que a leitura depois recusa.
    JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer))
  } catch (erro) {
    throw new ErroDeAcervo(`JSON inválido: ${erro.message}`)
  }
}
export const COTA_PADRAO_BYTES = 512 * 1024 * 1024

// A COTA NÃO É EDITÁVEL PELO PAINEL, de propósito.
//
// Ela existe para limitar quem usa o sistema. Um limite que o próprio limitado
// pode aumentar num campo de texto não limita nada — e é exatamente este número
// que precisa valer na versão hospedada, onde quem paga a conta do disco é quem
// hospeda, não quem usa.
//
// Por isso ela vem de fora, na mesma ordem de precedência do resto da
// configuração de recursos: variável de ambiente (o jeito natural no Docker),
// depois `container.disk` do runtime.json (gravado pelo instalador, do lado de
// memory e cpus), e só então o padrão.
//
// A CONTABILIDADE continua no aplicativo, e isso não muda: limitar disco no
// nível do container (`--storage-opt size=`) depende do driver de armazenamento
// e não existe no modo simples. O que mudou é quem define o número, não quem o
// aplica.
const SUFIXOS = { b: 1, k: 1024, m: 1024 * 1024, g: 1024 * 1024 * 1024 }

export function interpretarTamanho (bruto) {
  if (bruto === null) return null
  if (Number.isSafeInteger(bruto) && bruto > 0) return bruto
  const texto = String(bruto ?? '').trim().toLowerCase()
  if (!texto) return undefined
  const casou = /^(\d+(?:\.\d+)?)\s*([bkmg])?b?$/.exec(texto)
  if (!casou) return undefined
  const valor = Number(casou[1]) * (SUFIXOS[casou[2] || 'b'] || 1)
  return valor > 0 ? Math.floor(valor) : undefined
}

// Lido a cada chamada, nunca memorizado: mudar o limite no ambiente e
// reiniciar precisa bastar, sem passo extra escondido.
function cotaConfigurada () {
  const doAmbiente = interpretarTamanho(process.env.LCN_ACERVO_LIMITE)
  if (doAmbiente !== undefined) return doAmbiente

  try {
    const rt = lerRuntime()
    if ('disk' in (rt?.container || {})) {
      const doArquivo = interpretarTamanho(rt.container.disk)
      if (doArquivo !== undefined) return doArquivo
    }
  } catch {
    // runtime.json ausente ou ilegível é normal (modo simples recém-clonado):
    // cai no padrão em vez de deixar o acervo sem teto.
  }
  return COTA_PADRAO_BYTES
}

export class ErroDeAcervo extends Error {
  constructor (mensagem, status = 400) {
    super(mensagem)
    this.status = status
  }
}

const ID_VALIDO = /^[0-9a-f]{24}$/

function garantirPastas () {
  fs.mkdirSync(pastaArquivos(), { recursive: true })
}

// Nunca monta caminho a partir de texto que veio de fora sem conferir onde ele
// caiu. Mesmo com id gerado aqui, a checagem fica — é barata e é o que impede
// que uma mudança futura reintroduza travessia sem ninguém notar.
function caminhoDoArquivo (id, ext) {
  if (!ID_VALIDO.test(id)) throw new ErroDeAcervo('Identificador de arquivo inválido.', 400)
  const alvo = path.join(pastaArquivos(), `${id}${ext || ''}`)
  const dentro = path.resolve(alvo)
  if (dentro !== alvo || !dentro.startsWith(path.resolve(pastaArquivos()) + path.sep)) {
    throw new ErroDeAcervo('Caminho de arquivo recusado.', 400)
  }
  return dentro
}

// TRAVA ENTRE PROCESSOS. O painel (agent) e o gateway são processos diferentes
// e os dois fazem ler-índice → mudar → gravar-índice. Sem trava, o último a
// gravar apaga a mudança do outro (dois "adicionar item" viram um só). Um
// diretório criado de forma exclusiva é a trava mais simples que vale entre
// processos; a espera é curta e síncrona porque as funções daqui são síncronas.
// Reentrante: quem já a segura (`reescrever` chamada por `modificarConteudo`)
// passa direto.
let segurandoTrava = 0
// Quem segura a trava fica milissegundos (as funções daqui são síncronas); só um
// dono que morreu a faz esperar, e a espera trava o laço de eventos de quem espera.
const ESPERA_MAXIMA_DA_TRAVA_MS = 2000
const TRAVA_ABANDONADA_MS = 15000

// Dois processos podem ver a MESMA trava velha ao mesmo tempo; se os dois a
// apagassem, o segundo apagaria a trava nova que o primeiro acabou de criar.
// `rename` é atômico, então só um leva a trava velha; e como o que foi levado é
// conferido DEPOIS, quem pegou por engano uma trava viva a devolve.
function retomarTravaAbandonada (trava) {
  const levada = `${trava}.velha.${process.pid}.${crypto.randomBytes(3).toString('hex')}`
  try {
    if (Date.now() - fs.statSync(trava).mtimeMs <= TRAVA_ABANDONADA_MS) return false
    fs.renameSync(trava, levada)
  } catch { return false }
  try {
    if (Date.now() - fs.statSync(levada).mtimeMs <= TRAVA_ABANDONADA_MS) {
      try { fs.renameSync(levada, trava) } catch {}
      return false
    }
    fs.rmSync(levada, { recursive: true, force: true })
  } catch {}
  return true
}

// Só solta a trava que ainda é sua: se ela foi retomada como abandonada enquanto
// este processo trabalhava, quem a tem agora é outro e apagá-la quebraria a
// exclusão dele.
function liberarTrava (trava, dono) {
  try {
    if (fs.readFileSync(path.join(trava, 'dono'), 'utf8') !== dono) return
    fs.rmSync(trava, { recursive: true, force: true })
  } catch {}
}

function comTrava (fn) {
  if (segurandoTrava > 0) return fn()
  garantirPastas()
  const trava = path.join(pastaBase(), '.lock')
  const limite = Date.now() + ESPERA_MAXIMA_DA_TRAVA_MS
  const dono = `${process.pid}.${crypto.randomBytes(6).toString('hex')}`
  for (;;) {
    try {
      fs.mkdirSync(trava)
      try { fs.writeFileSync(path.join(trava, 'dono'), dono) } catch {}
      break
    } catch (erro) {
      if (erro.code !== 'EEXIST') throw erro
      // Dono que morreu com a trava na mão não pode travar o acervo para sempre.
      if (retomarTravaAbandonada(trava)) continue
      if (Date.now() > limite) throw new ErroDeAcervo('O acervo está ocupado; tente de novo em instantes.', 503)
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15)
    }
  }
  segurandoTrava++
  try {
    return fn()
  } finally {
    segurandoTrava--
    liberarTrava(trava, dono)
  }
}

function lerIndice () {
  try {
    const bruto = JSON.parse(fs.readFileSync(arqIndice(), 'utf8'))
    return Array.isArray(bruto?.arquivos) ? bruto.arquivos : []
  } catch {
    return []
  }
}

function gravarIndice (arquivos) {
  garantirPastas()
  const temp = path.join(pastaBase(), `.index.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`)
  // Sem cota aqui: o índice é inventário do que existe, não configuração. O
  // teto vindo de um arquivo que o aplicativo escreve seria editável por dentro.
  const conteudo = { versao: 1, arquivos }
  fs.writeFileSync(temp, JSON.stringify(conteudo, null, 2) + '\n', { mode: 0o600 })
  fs.renameSync(temp, arqIndice())
}

// `null` significa sem teto — escolha explícita de quem instala, igual a
// memory/cpus nulos em argsRecursos().
export function lerCota () {
  return cotaConfigurada()
}

function exporArquivo (registro) {
  return {
    id: registro.id,
    name: registro.name,
    folder: registro.folder || null,
    // O caminho pronto: é por ele que um comando acha o arquivo, e é o que a
    // pessoa escreve. Montar na tela e no motor separadamente daria duas
    // versões da mesma verdade.
    path: caminhoLogico(registro),
    kind: registro.kind,
    mimetype: registro.mimetype,
    sizeBytes: registro.sizeBytes,
    description: registro.description || null,
    createdAt: registro.createdAt,
    // Quando o conteúdo foi reescrito pela última vez. Só existe em arquivo
    // que foi editado — num arquivo subido e nunca mexido não há o que datar,
    // e inventar `updatedAt = createdAt` faria todo arquivo parecer editado.
    ...(registro.updatedAt ? { updatedAt: registro.updatedAt } : {})
  }
}

export function listar () {
  return lerIndice().map(exporArquivo)
}

export function uso () {
  const arquivos = lerIndice()
  const usedBytes = arquivos.reduce((soma, a) => soma + (a.sizeBytes || 0), 0)
  const quotaBytes = lerCota()
  return {
    files: arquivos.length,
    usedBytes,
    quotaBytes,
    freeBytes: quotaBytes === null ? null : Math.max(0, quotaBytes - usedBytes)
  }
}

export function obter (id) {
  return lerIndice().find((a) => a.id === id) || null
}

// Devolve o caminho real do arquivo para quem vai ENVIAR (o gateway). Só aqui
// um id vira caminho, e sempre passando pela checagem de pasta.
export function caminhoPara (id) {
  const registro = obter(id)
  if (!registro) return null
  const caminho = caminhoDoArquivo(registro.id, registro.ext)
  return fs.existsSync(caminho) ? caminho : null
}

export function lerConteudo (id) {
  const caminho = caminhoPara(id)
  if (!caminho) throw new ErroDeAcervo('Arquivo não encontrado no acervo.', 404)
  return fs.readFileSync(caminho)
}

export async function lerConteudoAsync (id, limiteBytes = LIMITE_POR_ARQUIVO_BYTES) {
  const caminho = caminhoPara(id)
  if (!caminho) throw new ErroDeAcervo('Arquivo não encontrado no acervo.', 404)
  const arquivo = await fs.promises.open(caminho, 'r')
  try {
    const { size } = await arquivo.stat()
    if (!Number.isSafeInteger(limiteBytes) || limiteBytes <= 0 || size > limiteBytes) {
      throw new ErroDeAcervo('Arquivo grande demais: o conteúdo atual não cabe na reserva de mídia.')
    }
    // O índice pode envelhecer enquanto o painel reescreve o arquivo. Ler em
    // um buffer de tamanho já conferido impede crescimento durante a leitura
    // de ultrapassar a reserva; a operação assíncrona não bloqueia o socket.
    const buffer = Buffer.alloc(size)
    let lidos = 0
    while (lidos < size) {
      const { bytesRead } = await arquivo.read(buffer, lidos, size - lidos, lidos)
      if (!bytesRead) throw new ErroDeAcervo('O arquivo mudou durante a leitura; tente enviar novamente.')
      lidos += bytesRead
    }
    if ((await arquivo.stat()).size !== size) throw new ErroDeAcervo('O arquivo mudou durante a leitura; tente enviar novamente.')
    return buffer
  } finally {
    await arquivo.close()
  }
}

// Grava um arquivo novo. `nomeOriginal` é só rótulo — nunca vira caminho.
export function guardar (buffer, { mimetype, name, description, folder } = {}) {
  return comTrava(() => {
    if (!Buffer.isBuffer(buffer) || !buffer.length) {
      throw new ErroDeAcervo('Arquivo vazio.')
    }
    const tipo = TIPOS_ACEITOS[String(mimetype || '').toLowerCase()]
    if (!tipo) {
      throw new ErroDeAcervo(`Tipo de arquivo não aceito: ${mimetype || '(não informado)'}. Aceitos: ${Object.keys(TIPOS_ACEITOS).join(', ')}.`)
    }
    if (buffer.length > LIMITE_POR_ARQUIVO_BYTES) {
      throw new ErroDeAcervo(`Arquivo grande demais: o limite por arquivo é ${Math.round(LIMITE_POR_ARQUIVO_BYTES / 1024 / 1024)} MB.`)
    }
    validarConteudo(mimetype, buffer)

    const atual = uso()
    if (atual.quotaBytes !== null && atual.usedBytes + buffer.length > atual.quotaBytes) {
      throw new ErroDeAcervo(
        `Não cabe no acervo: falta espaço. Em uso ${atual.usedBytes} de ${atual.quotaBytes} bytes. Apague algo ou aumente o limite.`,
        507
      )
    }

    garantirPastas()
    const id = crypto.randomBytes(12).toString('hex')
    const caminho = caminhoDoArquivo(id, tipo.ext)
    // 0600 e sem bit de execução: nada do acervo é executado em lugar nenhum,
    // estes arquivos só são lidos para virar mensagem.
    fs.writeFileSync(caminho, buffer, { mode: 0o600 })

    const registro = {
      id,
      name: rotuloSeguro(name) || `arquivo${tipo.ext}`,
      folder: normalizarPasta(folder),
      kind: tipo.kind,
      mimetype: String(mimetype).toLowerCase(),
      ext: tipo.ext,
      sizeBytes: buffer.length,
      description: typeof description === 'string' && description.trim() ? description.trim() : null,
      createdAt: new Date().toISOString()
    }
    const arquivos = lerIndice()
    arquivos.push(registro)
    gravarIndice(arquivos)
    return exporArquivo(registro)
  })
}

// PASTA É RÓTULO, NÃO DIRETÓRIO — e isso é decisão de segurança, não preguiça.
//
// O acervo gera o id aleatório e NUNCA deriva caminho do nome que veio de fora:
// é o que fecha travessia ("../../config.json" vira "9f2a..."). Criar diretório
// de verdade a partir de texto que chega pelo WhatsApp reabriria exatamente
// esse buraco, e com a pior origem possível.
//
// Então a pasta vive no índice. O arquivo continua gravado por id, plano, 0600.
// Quem organiza vê pastas; o disco continua sem nenhuma.
export function normalizarPasta (bruto) {
  if (typeof bruto !== 'string') return null
  const partes = bruto
    .split('/')
    .map((parte) => parte.replace(/[\u0000-\u001f\u007f]/g, '').trim())
    // "." e ".." não significam nada num rótulo, e deixá-los passar convidaria
    // alguém a tratar isto como caminho depois.
    .filter((parte) => parte && parte !== '.' && parte !== '..')
    .map((parte) => parte.slice(0, 60))
  if (!partes.length) return null
  // Três níveis bastam para organizar e param a criação de árvore infinita por
  // mensagem de WhatsApp.
  return partes.slice(0, 3).join('/')
}

// O caminho que a pessoa escreve para achar o arquivo: "produtos/fotos/capa.jpg".
export function caminhoLogico (registro) {
  return registro.folder ? `${registro.folder}/${registro.name}` : registro.name
}

// Busca por caminho ou por nome. Comparação sem diferenciar maiúscula: quem
// digita no WhatsApp não vai acertar a caixa, e recusar por isso seria implicar
// com a pessoa em vez de ajudá-la.
export function porCaminho (caminho) {
  const alvo = String(caminho ?? '').trim().replace(/^\/+|\/+$/g, '').toLowerCase()
  if (!alvo) return null
  const arquivos = lerIndice()
  const achado = arquivos.find((r) => caminhoLogico(r).toLowerCase() === alvo) ||
    // Sem pasta no pedido, o nome sozinho resolve — desde que não seja
    // ambíguo. Devolver "um dos dois" calado faria a pessoa mandar o arquivo
    // errado sem nunca entender por quê.
    (() => {
      const porNome = arquivos.filter((r) => r.name.toLowerCase() === alvo)
      return porNome.length === 1 ? porNome[0] : null
    })()
  return achado ? exporArquivo(achado) : null
}

// Os nomes de pasta que existem hoje, para a tela e para o menu de ajuda.
// CONFIGURAÇÃO EM ARQUIVO. A pasta `config/` do acervo guarda ajustes que a
// pessoa vê e edita como qualquer arquivo. O motor precisa deles ANTES de
// saber que automação vai rodar (é o prefixo que decide), por isso lê aqui,
// de forma síncrona. Só texto, só nesta pasta, só arquivo pequeno, e só pelo
// caminho EXATO — sem a busca por nome solto de `porCaminho`, que faria um
// "prefixo.txt" perdido em outra pasta mudar o bot inteiro.
//
// Com dois arquivos no mesmo caminho vale o escrito por último. O cache vale
// enquanto o índice não muda, e toda escrita passa por `gravarIndice`.
export const PASTA_DE_CONFIG = 'config'
export const LIMITE_TEXTO_DE_CONFIG_BYTES = 4096
let cacheDeConfig = { chave: null, textos: new Map() }

export function textoDeConfig (caminho) {
  let estado
  try { estado = fs.statSync(arqIndice()) } catch { return null }
  const chave = `${arqIndice()}:${estado.ino}:${estado.mtimeMs}:${estado.size}`
  if (cacheDeConfig.chave !== chave) {
    const escolhidos = new Map()
    for (const registro of lerIndice()) {
      const logico = caminhoLogico(registro).toLowerCase()
      if (!logico.startsWith(`${PASTA_DE_CONFIG}/`) || registro.kind !== 'text') continue
      const quando = registro.updatedAt || registro.createdAt || ''
      const atual = escolhidos.get(logico)
      if (!atual || quando >= atual.quando) escolhidos.set(logico, { registro, quando })
    }
    const textos = new Map()
    for (const [logico, { registro }] of escolhidos) {
      if (registro.sizeBytes > LIMITE_TEXTO_DE_CONFIG_BYTES) continue
      try { textos.set(logico, fs.readFileSync(caminhoDoArquivo(registro.id, registro.ext), 'utf8')) } catch {}
    }
    cacheDeConfig = { chave, textos }
  }
  return cacheDeConfig.textos.get(String(caminho).toLowerCase()) ?? null
}

export function listarPastas () {
  const pastas = new Set()
  for (const r of lerIndice()) if (r.folder) pastas.add(r.folder)
  return [...pastas].sort()
}

// Tudo que está numa pasta, em ordem de nome.
//
// É o que permite um comando mandar um CONJUNTO em vez de um arquivo: a pasta
// vira a unidade. Ordem por nome e não por data de upload porque quem monta um
// conjunto nomeia os arquivos para ler na ordem ("01.jpg", "02.jpg") — e a
// ordem de upload é acidente, não intenção.
//
// Comparação sem diferenciar maiúscula, igual a `porCaminho`: quem digita no
// WhatsApp não vai acertar a caixa.
export function listarDaPasta (pasta) {
  const alvo = normalizarPasta(pasta)
  if (!alvo) return []
  const chave = alvo.toLowerCase()
  return lerIndice()
    .filter((r) => (r.folder || '').toLowerCase() === chave)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }))
    .map(exporArquivo)
}

// Quantos arquivos têm o mesmo caminho — usado para avisar antes de gravar.
export function quantosEm (pasta, nome) {
  const alvo = `${pasta ? pasta + '/' : ''}${nome}`.toLowerCase()
  return lerIndice().filter((r) => caminhoLogico(r).toLowerCase() === alvo).length
}

// O nome original só existe para a pessoa reconhecer o arquivo na tela. Tira
// caminho, caractere de controle e corta o tamanho — nunca é usado para
// montar caminho, mas também não vai poluir a interface nem virar payload
// estranho em log.
function rotuloSeguro (nome) {
  if (typeof nome !== 'string') return null
  const limpo = path.basename(nome).replace(/[\u0000-\u001f\u007f]/g, '').trim()
  return limpo ? limpo.slice(0, 120) : null
}

export function remover (id) {
  return comTrava(() => {
    const arquivos = lerIndice()
    const indice = arquivos.findIndex((a) => a.id === id)
    if (indice === -1) return false
    const [registro] = arquivos.splice(indice, 1)
    try { fs.rmSync(caminhoDoArquivo(registro.id, registro.ext), { force: true }) } catch {}
    gravarIndice(arquivos)
    return true
  })
}

export function atualizarDescricao (id, description) {
  return comTrava(() => {
    const arquivos = lerIndice()
    const registro = arquivos.find((a) => a.id === id)
    if (!registro) return null
    registro.description = typeof description === 'string' && description.trim() ? description.trim() : null
    gravarIndice(arquivos)
    return exporArquivo(registro)
  })
}

// REESCREVER O CONTEÚDO, MANTENDO O ID.
//
// Não existia em camada nenhuma: a biblioteca tinha `guardar`, `remover`,
// `atualizarDescricao` e `moverPara`, e nada que trocasse os bytes. Então
// "editar um arquivo" era apagar e subir de novo — com ID NOVO, o que quebra
// toda automação que o referencia por `fileId`, em silêncio e só na próxima
// vez que o comando rodar.
//
// O ID É O PONTO. É por ele que um comando aponta para o arquivo, e é ele que
// precisa sobreviver à edição. O tipo também: trocar o conteúdo de um .html
// por um .png mudaria como o arquivo é ENVIADO (documento contra foto) sem
// ninguém pedir, então a extensão e o mime continuam os do registro.
export function reescrever (id, buffer) {
  return comTrava(() => {
    if (!Buffer.isBuffer(buffer) || !buffer.length) {
      throw new ErroDeAcervo('Arquivo vazio.')
    }
    const arquivos = lerIndice()
    const registro = arquivos.find((a) => a.id === id)
    if (!registro) throw new ErroDeAcervo('Arquivo não encontrado no acervo.', 404)

    if (buffer.length > LIMITE_POR_ARQUIVO_BYTES) {
      throw new ErroDeAcervo(`Arquivo grande demais: o limite por arquivo é ${Math.round(LIMITE_POR_ARQUIVO_BYTES / 1024 / 1024)} MB.`)
    }
    validarConteudo(registro.mimetype, buffer)
    // A cota conta o que o arquivo VAI ocupar, descontando o que ele já ocupa —
    // senão reescrever um arquivo grande com um menor seria recusado por falta
    // de espaço que ele mesmo está devolvendo.
    const atual = uso()
    const depois = atual.usedBytes - (registro.sizeBytes || 0) + buffer.length
    if (atual.quotaBytes !== null && depois > atual.quotaBytes) {
      throw new ErroDeAcervo(
        `Não cabe no acervo: falta espaço. Ficaria com ${depois} de ${atual.quotaBytes} bytes. Apague algo antes.`,
        507
      )
    }

    garantirPastas()
    // Atômica: grava ao lado e renomeia. Um corte no meio da escrita deixava o
    // arquivo pela metade, e para JSON isso é arquivo quebrado para sempre.
    const destino = caminhoDoArquivo(registro.id, registro.ext)
    const provisorio = `${destino}.${crypto.randomBytes(4).toString('hex')}.tmp`
    fs.writeFileSync(provisorio, buffer, { mode: 0o600 })
    fs.renameSync(provisorio, destino)
    registro.sizeBytes = buffer.length
    registro.updatedAt = new Date().toISOString()
    gravarIndice(arquivos)
    return exporArquivo(registro)
  })
}

// LER → MUDAR → GRAVAR como uma operação só. `mudar` recebe o conteúdo atual
// (Buffer) e devolve o novo; a trava vale para o conjunto, então dois "adicionar
// item" em sequência (ou vindos de processos diferentes) somam em vez de um
// apagar o outro. Se `mudar` devolver `null`, nada é gravado.
export function modificarConteudo (id, mudar) {
  return comTrava(() => {
    const atual = lerConteudo(id)
    const novo = mudar(atual)
    if (novo === null || novo === undefined) return exporArquivo(obter(id))
    return reescrever(id, novo)
  })
}

// Mover é só trocar o rótulo: nenhum byte sai do lugar, porque não há lugar
// para sair — o arquivo sempre esteve plano, gravado por id.
export function moverPara (id, folder) {
  return comTrava(() => {
    const arquivos = lerIndice()
    const registro = arquivos.find((a) => a.id === id)
    if (!registro) return null
    registro.folder = normalizarPasta(folder)
    gravarIndice(arquivos)
    return exporArquivo(registro)
  })
}

// GRAVAR NUM CAMINHO, exista o arquivo ou não: troca o conteúdo (mantendo o id)
// ou cria. A busca é pelo caminho EXATO — a folga de `porCaminho`, que aceita só
// o nome, faria "config/prefixo/55.txt" sobrescrever um "55.txt" de outra pasta.
// Tudo sob a mesma trava: dois comandos juntos não criam dois arquivos.
export function gravarNoCaminho (caminho, buffer) {
  const partes = String(caminho || '').split('/').map((p) => p.trim()).filter(Boolean)
  let nome = partes.pop()
  if (!nome) throw new ErroDeAcervo('Falta o nome do arquivo.')
  if (!nome.includes('.')) nome = `${nome}.txt`
  const pasta = partes.join('/')
  return comTrava(() => {
    const alvo = [...partes, nome].join('/').toLowerCase()
    const [existente] = lerIndice()
      .filter((r) => caminhoLogico(r).toLowerCase() === alvo)
      .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')))
    if (existente) return reescrever(existente.id, buffer)
    return guardar(buffer, { mimetype: 'text/plain', name: nome, folder: pasta || null })
  })
}

export function _usarPastaParaTeste (pasta) {
  pastaSobrescrita = pasta || null
}
