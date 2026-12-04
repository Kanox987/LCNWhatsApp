// Figurinha com som: o proto cru, a declaração e a leitura da resposta.
import { montarFigurinhaComSom, dimensoesDeWebp } from '../src/engine/figurinhaComSom.js'
import { validarFuncao } from '../src/engine/server/conexoes/declaracao.js'
import { desembrulhar } from '../src/visu.js'
import { classificarMensagem } from '../src/engine/canonicalEvent.js'

let falhas = 0
const check = (nome, ok, extra) => { if (!ok) falhas++; console.log(`${ok ? '✅' : '❌'} ${nome}${extra ? ` (${extra})` : ''}`) }

// WebP VP8X de 320x240: canvas guarda largura-1 e altura-1 em 3 bytes.
const webp = Buffer.alloc(40)
webp.write('RIFF', 0); webp.write('WEBP', 8); webp.write('VP8X', 12)
webp.writeUIntLE(319, 24, 3); webp.writeUIntLE(239, 27, 3)
const d = dimensoesDeWebp(webp)
check('lê largura e altura do WebP', d.width === 320 && d.height === 240, JSON.stringify(d))
check('arquivo que não é WebP cai em 512x512', dimensoesDeWebp(Buffer.from('xx')).width === 512)

const up = (n) => ({ url: `u${n}`, directPath: `d${n}`, mediaKey: Buffer.alloc(32, n), fileSha256: Buffer.alloc(32, n), fileEncSha256: Buffer.alloc(32, n), fileLength: 10 * n, mediaKeyTimestamp: 1 })
const onda = Buffer.alloc(64, 50)
const proto = montarFigurinhaComSom({ figurinha: up(1), audio: up(2), webp, mimeDoAudio: 'audio/ogg; codecs=opus', segundos: 4.2, onda })
const st = proto.audioStickerMessage?.message?.stickerMessage
check('embrulha a figurinha em audioStickerMessage', Boolean(st))
check('a figurinha é animada e leva o tamanho', st.isAnimated === true && st.width === 320 && st.height === 240)
check('o áudio vai dentro da figurinha', st.audioMessage?.url === 'u2')
check('com duração inteira, sem ptt e com a onda', st.audioMessage.seconds === 4 && st.audioMessage.ptt === false && st.audioMessage.waveform.length === 64)
check('o mime do áudio é preservado', st.audioMessage.mimetype === 'audio/ogg; codecs=opus')
check('sem onda, o campo não existe', !('waveform' in montarFigurinhaComSom({ figurinha: up(1), audio: up(2), webp, segundos: 1 }).audioStickerMessage.message.stickerMessage.audioMessage))

// Recebida, a figurinha com som é uma figurinha comum.
check('desembrulhar abre o embrulho', desembrulhar(proto)?.stickerMessage?.audioMessage?.url === 'u2')
check('e a mensagem é classificada como figurinha', classificarMensagem(proto) === 'sticker')

// A declaração aceita os campos do som e não os inventa.
const base = { nome: 'f', metodo: 'POST', caminho: '/figurinha/som', entradas: [{ nome: 'arquivo', tipo: 'mídia' }, { nome: 'audio', tipo: 'mídia' }] }
const comSom = validarFuncao({ ...base, resposta: { forma: 'arquivo', campo: 'arquivo_base64', tipo: 'figurinha', campoDoSom: 'audio_base64', campoDosSegundos: 'segundos', campoDaOnda: 'onda_base64' } })
check('declara o campo do som', comSom.resposta.campoDoSom === 'audio_base64' && comSom.resposta.campoDaOnda === 'onda_base64')
const semSom = validarFuncao({ ...base, resposta: { forma: 'arquivo', campo: 'arquivo_base64', tipo: 'figurinha' } })
check('sem som declarado, a resposta continua sendo um arquivo só', !('campoDoSom' in semSom.resposta))

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nOK')
process.exit(falhas ? 1 : 0)
