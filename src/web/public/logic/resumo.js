// TEXTO DO RESUMO ANTES DE INSTALAR.
//
// O resumo repete o que a pessoa vai instalar, e o valor de um parâmetro pode
// carregar variáveis do próprio motor — `{{quoted.channelName}}` num texto de
// resposta, por exemplo. Mostrar isso cru parece erro de quem montou o comando;
// a variável é um recurso: no WhatsApp ela vira o nome do canal. Aqui ela vira
// uma descrição curta, e o texto longo é cortado para o resumo continuar sendo
// uma linha que dá para ler.

const NOMES = {
  'quoted.channelName': 'nome do canal',
  'quoted.channelId': 'id do canal',
  'quoted.text': 'texto citado',
  'quoted.sender': 'quem foi citado',
  'sender.name': 'nome de quem mandou',
  'sender.id': 'número de quem mandou',
  'message.text': 'texto da mensagem',
  'message.args': 'o que veio depois do comando',
  'chat.name': 'nome da conversa'
}

// Sem nome conhecido, o último pedaço da variável, em palavras: params.confirmText -> "confirm text".
function nomeDaVariavel (caminho) {
  const limpo = String(caminho).trim()
  if (NOMES[limpo]) return NOMES[limpo]
  const ultimo = limpo.split('.').pop() || limpo
  return ultimo.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase()
}

export function textoLegivelDoResumo (valor, limite = 90) {
  const texto = String(valor ?? '')
    .replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, caminho) => `‹${nomeDaVariavel(caminho)}›`)
    .replace(/\s*\n+\s*/g, ' ⏎ ')
    .trim()
  return texto.length > limite ? `${texto.slice(0, limite - 1).trimEnd()}…` : texto
}
