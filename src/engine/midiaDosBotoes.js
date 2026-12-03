// A mídia por trás de uma escolha por botões.
//
// Tocar num botão volta para o bot como texto comum, sem a foto/vídeo/áudio a
// que a escolha se referia. Para "/converter" com botões de formato funcionar
// sobre a mídia marcada, o gateway guarda aqui, por conversa e por poucos
// minutos, o token da mídia de quando os botões foram mandados, e o devolve no
// evento da resposta. Nada visível é acrescentado ao comando do botão.
const TTL_MS = 5 * 60 * 1000
const MAX = 500
const porConversa = new Map() // chatId -> { token, mediaKind, expiraEm }

export function guardar (chatId, midia) {
  if (!chatId || !midia?.token) return
  porConversa.delete(chatId)
  porConversa.set(chatId, { token: midia.token, mediaKind: midia.mediaKind, expiraEm: Date.now() + TTL_MS })
  while (porConversa.size > MAX) porConversa.delete(porConversa.keys().next().value)
}

export function buscar (chatId) {
  const e = porConversa.get(chatId)
  if (!e) return undefined
  if (e.expiraEm <= Date.now()) { porConversa.delete(chatId); return undefined }
  return { token: e.token, kind: 'media', ...(e.mediaKind ? { mediaKind: e.mediaKind } : {}) }
}

export function _reiniciarParaTeste () { porConversa.clear() }
