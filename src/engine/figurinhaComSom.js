// FIGURINHA COM SOM
//
// O WhatsApp tem figurinha animada que toca um áudio ao ser aberta. No fio ela
// não é uma mensagem nova de mídia: é `Message.audioStickerMessage`, um
// embrulho (como o de visualização única) em volta de uma `stickerMessage`
// comum, que carrega dentro dela uma `audioMessage`. Figurinha e áudio são
// DOIS uploads separados.
//
// O formato é o que a comunidade levantou observando o aplicativo; não é
// documentação oficial. Por isso o envio que usa isto tem queda: se o servidor
// recusar, a figurinha sai sem som e quem pediu é avisado (ver gatewayExecutor).

// Lê largura e altura de um WebP (VP8X, VP8 ou VP8L). Sem isso o aplicativo
// recebe 0x0 e pode desenhar a figurinha errada. Devolve 512x512 se não souber.
export function dimensoesDeWebp (buffer) {
  const padrao = { width: 512, height: 512 }
  try {
    if (!buffer || buffer.length < 30 || buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') return padrao
    const tipo = buffer.toString('ascii', 12, 16)
    if (tipo === 'VP8X') {
      return { width: 1 + buffer.readUIntLE(24, 3), height: 1 + buffer.readUIntLE(27, 3) }
    }
    if (tipo === 'VP8L') {
      const b = buffer.readUInt32LE(21)
      return { width: 1 + (b & 0x3fff), height: 1 + ((b >> 14) & 0x3fff) }
    }
    if (tipo === 'VP8 ') {
      return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff }
    }
  } catch { /* cai no padrão */ }
  return padrao
}

function camposDoUpload (upload, mimeFallback) {
  return {
    url: upload.url,
    directPath: upload.directPath,
    mediaKey: upload.mediaKey,
    fileSha256: upload.fileSha256,
    fileEncSha256: upload.fileEncSha256,
    fileLength: upload.fileLength,
    mediaKeyTimestamp: upload.mediaKeyTimestamp,
    mimetype: upload.mimetype || mimeFallback
  }
}

// `figurinha` e `audio` são os resultados de `client.message.upload`.
export function montarFigurinhaComSom ({ figurinha, audio, webp, mimeDoAudio, segundos, onda }) {
  const { width, height } = dimensoesDeWebp(webp)
  const campoAudio = {
    ...camposDoUpload(audio, mimeDoAudio || 'audio/ogg; codecs=opus'),
    seconds: Math.max(1, Math.round(segundos || 1)),
    ptt: false
  }
  if (onda?.length) campoAudio.waveform = onda
  return {
    audioStickerMessage: {
      message: {
        stickerMessage: {
          ...camposDoUpload(figurinha, 'image/webp'),
          isAnimated: true,
          width,
          height,
          audioMessage: campoAudio
        }
      }
    }
  }
}
