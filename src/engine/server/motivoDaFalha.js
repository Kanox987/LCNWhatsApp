// O motivo guardado para a aba Execuções.
//
// É um diagnóstico para o dono, mas erro de conexão pode carregar endereço com
// credencial na query ou um token solto: isso não entra no banco.
const LIMITE = 300

export function limparMotivo (valor) {
  if (typeof valor !== 'string') return null
  const limpo = valor
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, '$1')
    .replace(/(\bhttps?:\/\/[^\s?#)]+)[?#][^\s)]*/gi, '$1?…')
    .replace(/\b(bearer|token|apikey|api_key|key|senha|password)(\s*[:=]\s*|\s+(?=[A-Za-z0-9._~+/-]{12,}))[^\s,;)]+/gi, '$1 …')
    .replace(/\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{32,}\b/g, '…')
    .replace(/\s+/g, ' ')
    .trim()
  if (!limpo) return null
  return limpo.length > LIMITE ? `${limpo.slice(0, LIMITE - 1)}…` : limpo
}
