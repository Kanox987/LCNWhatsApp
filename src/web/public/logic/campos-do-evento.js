// Acha, no catálogo vindo de /meta/linguagem (`referencia.campos`), o campo que
// um caminho escrito pela pessoa designa. Puro, sem DOM.
//
// `<nome>` no catálogo vale um pedaço só (var.sender.pontos casa com
// var.<escopo>.<nome>); o JSON de uma API é aninhado, então tudo debaixo de
// `resultado.dados.` e de `local.` casa com o campo-mãe.
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function comoRegex (caminho) {
  const partes = caminho.split(/<[^>]+>/).map(escapar)
  return new RegExp(`^${partes.join('[^.\\s}]+')}$`)
}

export function campoDoEvento (campos, caminho) {
  const limpo = String(caminho ?? '').trim()
  if (!limpo || !Array.isArray(campos)) return null
  for (const c of campos) if (comoRegex(c.caminho).test(limpo)) return c
  const mae = limpo.startsWith('resultado.dados.') ? 'resultado.dados.<campo>' : limpo.startsWith('local.') ? 'local.<nome>' : null
  return mae ? campos.find((c) => c.caminho === mae) || null : null
}

/** O texto curto de um campo para a caixa: tipo, exemplo e se pode faltar. */
export function descreverCampo (c) {
  return {
    titulo: c.caminho,
    rotulo: c.tipo,
    texto: c.ajuda,
    exemplo: c.exemplo || null,
    podeFaltar: c.vazio === true
  }
}
